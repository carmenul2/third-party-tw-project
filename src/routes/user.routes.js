import { Router } from 'express';
import * as controller from '../controllers/user.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.get('/', authenticate, authorize('admin'), controller.list);

export default router;
