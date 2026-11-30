import { Router } from 'express';
import { forbidden, notFound } from '../../lib/http-error.js';
import { currentUser, requireAdmin, requireAuth, requireSelfOrAdmin } from '../../middleware/auth.js';
import { mapDuplicateEmail, type AuthService } from '../auth/auth.service.js';
import { toPublicUser, UserModel } from './user.model.js';
import {
  changeRoleSchema,
  idParamsSchema,
  listQuerySchema,
  updateUserSchema,
} from './user.schemas.js';

async function findUser(params: unknown) {
  const user = await UserModel.findById(idParamsSchema.parse(params).id);
  if (!user) throw notFound('User not found');
  return user;
}

export function userRoutes(auth: AuthService) {
  const router = Router();
  router.use(requireAuth(auth));

  router.get('/', requireAdmin, async (req, res) => {
    const { page, limit } = listQuerySchema.parse(req.query);
    const [users, total] = await Promise.all([
      UserModel.find().sort({ _id: 1 }).skip((page - 1) * limit).limit(limit),
      UserModel.countDocuments(),
    ]);
    res.json({ data: users.map(toPublicUser), meta: { page, limit, total } });
  });

  router.get('/:id', requireSelfOrAdmin, async (req, res) => {
    res.json({ data: toPublicUser(await findUser(req.params)) });
  });

  router.patch('/:id', requireSelfOrAdmin, async (req, res) => {
    const changes = updateUserSchema.parse(req.body);
    const user = await findUser(req.params);
    user.set(changes);
    try {
      await user.save();
    } catch (error) {
      throw mapDuplicateEmail(error);
    }
    res.json({ data: toPublicUser(user) });
  });

  router.put('/:id/role', requireAdmin, async (req, res) => {
    const { role } = changeRoleSchema.parse(req.body);
    const user = await findUser(req.params);
    // Prevents an administrator from locking themselves out.
    if (user.id === currentUser(res).id) throw forbidden('You cannot change your own role');
    user.role = role;
    user.tokenVersion += 1;
    await user.save();
    res.json({ data: toPublicUser(user) });
  });

  router.delete('/:id', requireAdmin, async (req, res) => {
    const user = await findUser(req.params);
    if (user.id === currentUser(res).id) throw forbidden('You cannot delete your own account');
    await user.deleteOne();
    res.status(204).end();
  });

  return router;
}
