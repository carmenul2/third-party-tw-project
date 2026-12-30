import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { requireJson } from '../middleware/requireJson.js';
import {
  triggerSync,
  listSyncLogs,
  getSimulatorState,
  configureSimulator,
  resetSimulator,
} from '../controllers/externalSync.controller.js';

const router = Router();

// Toate rutele EXT cer autentificare și Content-Type: application/json la metodele cu corp
router.use(authenticate, requireJson);

// Sincronizare externă pentru o inspecție
router.post('/inspections/:inspectionId/sync', triggerSync);
router.get('/inspections/:inspectionId/logs', listSyncLogs);

// Controlul simulatorului extern (doar admin)
router.get('/simulator', authorize('admin'), getSimulatorState);
router.post('/simulator/configure', authorize('admin'), configureSimulator);
router.post('/simulator/reset', authorize('admin'), resetSimulator);

export default router;