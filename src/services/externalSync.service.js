import { ExternalSyncLog, Inspection } from '../models/index.js';
import { externalSimulator } from './externalSimulator.js';
import { HttpError } from '../utils/httpError.js';

const DEFAULT_TIMEOUT_MS = 150;
const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_BACKOFF_MS = 15;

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
 * - deduplicare pe idempotencyKey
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

  const key = idempotencyKey || `insp-${inspection.id}-v${inspection.version || 1}`;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
  const simulator = options.simulator ?? externalSimulator;

  // Căutăm sau creăm log-ul de sincronizare (idempotență la nivel de DB)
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
  });

  // Prevenim folosirea unei chei care aparține altei inspecții
  if (!created && log.inspectionId !== inspection.id) {
    throw new HttpError(
      409,
      'idempotency_conflict',
      'Cheia de idempotență este deja folosită pentru altă inspecție.'
    );
  }

  // Dacă a fost deja sincronizată cu succes, returnăm direct rezultatul (deduplicare)
  if (log.status === 'synced' && log.externalRef) {
    return {
      log,
      duplicate: true,
      reused: true,
    };
  }

  // Dacă log-ul fusese marcat 'failed' anterior, îl trecem înapoi în 'pending' pentru retry manual
  log.status = 'pending';
  await log.save();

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
    log.attempts += 1;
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
      log.lastError = err.message;
      await log.save();

      const canRetry = err.retryable !== false && attempt < maxAttempts;
      if (!canRetry) break;

      const waitMs =
        err.retryAfterMs ?? baseBackoffMs * Math.pow(2, attempt - 1);
      await sleep(waitMs);
    }
  }

  if (result) {
    log.status = 'synced';
    log.externalRef = result.externalRef;
    log.lastError = null;
    await log.save();

    return {
      log,
      duplicate: Boolean(result.duplicate),
      reused: false,
    };
  }

  log.status = 'failed';
  log.lastError = lastErr ? lastErr.message : 'Unknown external sync error';
  await log.save();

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