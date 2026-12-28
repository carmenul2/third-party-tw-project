import { Router } from 'express';
import * as controller from '../controllers/inspection.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { requireJson } from '../middleware/requireJson.js';

const router = Router();
const inspectorOnly = authorize('inspector');
const adminOnly = authorize('admin');

router.use(authenticate, requireJson);

router.get('/', controller.list);
router.post('/', inspectorOnly, controller.create);
router.post('/sync', inspectorOnly, controller.sync);

router.get('/:id', controller.getOne);
router.patch('/:id', inspectorOnly, controller.update);
router.delete('/:id', inspectorOnly, controller.remove);

router.get('/:id/answers', controller.listAnswers);
router.put('/:id/answers/:itemKey', inspectorOnly, controller.saveAnswer);
router.delete('/:id/answers/:itemKey', inspectorOnly, controller.removeAnswer);

router.post('/:id/submit', inspectorOnly, controller.transition('submit'));
router.post('/:id/review', adminOnly, controller.transition('review'));
router.post('/:id/reject', adminOnly, controller.transition('reject'));

export default router;
