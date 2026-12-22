import { Router } from 'express';
import { register, login, me } from '../controllers/auth.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.get('/me', authenticate, me);

router.get('/admin-check', authenticate, authorize('admin'), (req, res) => {
  res.json({ ok: true, message: 'Ai acces de admin.' });
});

export default router;