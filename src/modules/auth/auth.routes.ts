import { Router, type RequestHandler } from 'express';
import { currentUser, requireAuth } from '../../middleware/auth.js';
import { toPublicUser } from '../users/user.model.js';
import { changePasswordSchema, loginSchema, registerSchema } from '../users/user.schemas.js';
import type { AuthService } from './auth.service.js';

export function authRoutes(auth: AuthService, limiter: RequestHandler) {
  const router = Router();

  router.post('/register', limiter, async (req, res) => {
    const user = await auth.createUser(registerSchema.parse(req.body));
    res.status(201).json({ data: toPublicUser(user) });
  });

  router.post('/login', limiter, async (req, res) => {
    const { user, ...token } = await auth.login(loginSchema.parse(req.body));
    res.set('Cache-Control', 'no-store').json({ data: { ...token, user: toPublicUser(user) } });
  });

  router.get('/me', requireAuth(auth), (_req, res) => {
    res.json({ data: toPublicUser(currentUser(res)) });
  });

  router.put('/password', limiter, requireAuth(auth), async (req, res) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
    await auth.changePassword(currentUser(res).id as string, currentPassword, newPassword);
    res.status(204).end();
  });

  return router;
}
