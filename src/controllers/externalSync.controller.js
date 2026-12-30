import {
  syncInspectionToExternal,
  getSyncLogsForInspection,
} from '../services/externalSync.service.js';
import { externalSimulator } from '../services/externalSimulator.js';
import { HttpError } from '../utils/httpError.js';

export async function triggerSync(req, res, next) {
  try {
    const inspectionId = Number(req.params.inspectionId);
    if (!Number.isInteger(inspectionId) || inspectionId <= 0) {
      throw new HttpError(400, 'invalid_id', 'ID-ul inspecției este invalid.');
    }

    const { idempotencyKey } = req.body || {};
    if (idempotencyKey !== undefined && (typeof idempotencyKey !== 'string' || !idempotencyKey.trim())) {
      throw new HttpError(400, 'invalid_input', 'idempotencyKey trebuie să fie un text nevid.');
    }

    const result = await syncInspectionToExternal({
      inspectionId,
      idempotencyKey: idempotencyKey?.trim(),
      user: req.user,
    });

    const statusCode = result.log.status === 'synced' ? (result.reused ? 200 : 201) : 502;

    res.status(statusCode).json({
      data: {
        log: result.log,
        duplicate: result.duplicate,
        reused: result.reused,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function listSyncLogs(req, res, next) {
  try {
    const inspectionId = Number(req.params.inspectionId);
    if (!Number.isInteger(inspectionId) || inspectionId <= 0) {
      throw new HttpError(400, 'invalid_id', 'ID-ul inspecției este invalid.');
    }

    const logs = await getSyncLogsForInspection({
      inspectionId,
      user: req.user,
    });

    res.json({ data: logs });
  } catch (err) {
    next(err);
  }
}

export async function getSimulatorState(req, res) {
  res.json({ data: externalSimulator.getState() });
}

export async function configureSimulator(req, res, next) {
  try {
    const { mode, delayMs, failCount } = req.body || {};
    const state = externalSimulator.configure({ mode, delayMs, failCount });
    res.json({ data: state });
  } catch (err) {
    next(new HttpError(400, 'invalid_simulator_config', err.message));
  }
}

export async function resetSimulator(req, res) {
  const state = externalSimulator.reset();
  res.json({ data: state });
}