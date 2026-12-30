import { ExternalSyncLog, Inspection } from '../models/index.js';
import { withWriteTransaction } from '../db/transaction.js';
import { externalSimulator } from './externalSimulator.js';
import { HttpError } from '../utils/httpError.js';

const DEFAULT_TIMEOUT_MS = 150;
const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_BACKOFF_MS = 15;
const SYNCABLE_STATUSES = ['submitted', 'reviewed'];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Apelează simulatorul extern cu timeout controlat prin AbortController.
 */
async function callWithTimeout(simulator, { idempotencyKey, payload }, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await simulator.submitInspection(
      { idempotencyKey, payload },
      { signal: controller.signal }
    );
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error(`External request timed out after ${timeoutMs}ms`);
      timeoutErr.code = 'EXT_TIMEOUT';
      timeoutErr.retryable = true;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sincronizează o inspecție către serviciul extern (simulator) în mod rezilient:
 * - permite doar inspecții submitted / reviewed
 * - deduplicare pe idempotencyKey (protejată cu withWriteTransaction)
 * - timeout per apel
 * - retry limitat cu backoff exponențial
 * - persistență în ExternalSyncLog (status, attempts, lastError, externalRef)
 */
export async function syncInspectionToExternal({
  inspectionId,
  idempotencyKey,
  user,
  options = {},
}) {
  const inspection = await Inspection.findByPk(inspectionId);
  if (!inspection) {
    throw new HttpError(404, 'not_found', 'Inspecția nu a fost găsită.');
  }

  // Izolarea între inspectori (adminul vede tot)
  if (user && user.role !== 'admin' && inspection.inspectorId !== user.id) {
    throw new HttpError(404, 'not_found', 'Inspecția nu a fost găsită.');
  }

  // Doar inspecțiile trimise sau verificate pot fi sincronizate extern
  if (!SYNCABLE_STATUSES.includes(inspection.status)) {
    throw new HttpError(
      409,
      'invalid_status',
      `Doar inspecțiile „submitted” sau „reviewed” pot fi sincronizate extern (stare curentă: „${inspection.status}”).`
    );
  }

  const key = idempotencyKey || `insp-${inspection.id}-v${inspection.version || 1}`;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
  const simulator = options.simulator ?? externalSimulator;

  // Punem crearea/citirea și trecerea în pending într-o tranzacție serializată de scriere
  // ca să evităm SQLITE_BUSY la două cereri simultane.
  const prep = await withWriteTransaction(async (transaction) => {
    const [log, created] = await ExternalSyncLog.findOrCreate({
      where: { idempotencyKey: key },
      defaults: {
        inspectionId: inspection.id,
        idempotencyKey: key,
        status: 'pending',
        attempts: 0,
        lastError: null,
        externalRef: null,
      },
      transaction,
    });

    if (!created && log.inspectionId !== inspection.id) {
      throw new HttpError(
        409,
        'idempotency_conflict',
        'Cheia de idempotență este deja folosită pentru altă inspecție.'
      );
    }

    if (log.status === 'synced' && log.externalRef) {
      return { log, alreadySynced: true };
    }

    log.status = 'pending';
    await log.save({ transaction });
    return { log, alreadySynced: false };
  });

  if (prep.alreadySynced) {
    return {
      log: prep.log,
      duplicate: true,
      reused: true,
    };
  }

  const { log } = prep;

  const payload = {
    inspectionId: inspection.id,
    assignmentId: inspection.assignmentId,
    inspectorId: inspection.inspectorId,
    status: inspection.status,
    version: inspection.version,
  };

  let lastErr = null;
  let result = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    await withWriteTransaction(async (transaction) => {
      log.attempts += 1;
      await log.save({ transaction });
    });

    try {
      result = await callWithTimeout(
        simulator,
        { idempotencyKey: key, payload },
        timeoutMs
      );
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      await withWriteTransaction(async (transaction) => {
        log.lastError = err.message;
        await log.save({ transaction });
      });

      const canRetry = err.retryable !== false && attempt < maxAttempts;
      if (!canRetry) break;

      const waitMs =
        err.retryAfterMs ?? baseBackoffMs * Math.pow(2, attempt - 1);
      await sleep(waitMs);
    }
  }

  if (result) {
    await withWriteTransaction(async (transaction) => {
      log.status = 'synced';
      log.externalRef = result.externalRef;
      log.lastError = null;
      await log.save({ transaction });
    });

    return {
      log,
      duplicate: Boolean(result.duplicate),
      reused: false,
    };
  }

  await withWriteTransaction(async (transaction) => {
    log.status = 'failed';
    log.lastError = lastErr ? lastErr.message : 'Unknown external sync error';
    await log.save({ transaction });
  });

  return {
    log,
    duplicate: false,
    reused: false,
  };
}

export async function getSyncLogsForInspection({ inspectionId, user }) {
  const inspection = await Inspection.findByPk(inspectionId);
  if (!inspection) {
    throw new HttpError(404, 'not_found', 'Inspecția nu a fost găsită.');
  }

  if (user && user.role !== 'admin' && inspection.inspectorId !== user.id) {
    throw new HttpError(404, 'not_found', 'Inspecția nu a fost găsită.');
  }

  return ExternalSyncLog.findAll({
    where: { inspectionId: inspection.id },
    order: [['createdAt', 'DESC']],
  });
}