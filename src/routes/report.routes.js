import { Router } from 'express';
import * as controller from '../controllers/report.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.get('/inspections', authenticate, authorize('admin'), controller.inspectionsReport);

export default router;
