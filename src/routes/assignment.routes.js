import { Router } from 'express';
import * as controller from '../controllers/assignment.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { requireJson } from '../middleware/requireJson.js';

const router = Router();

router.use(authenticate, requireJson);

router.get('/', controller.list);
router.get('/:id', controller.getOne);
router.post('/', authorize('admin'), controller.create);
router.patch('/:id', authorize('admin'), controller.update);
router.delete('/:id', authorize('admin'), controller.remove);

export default router;
