import type { RequestHandler, Response } from 'express';
import { forbidden, unauthorized } from '../lib/http-error.js';
import type { AuthService } from '../modules/auth/auth.service.js';
import type { UserDocument } from '../modules/users/user.model.js';

export function requireAuth(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw unauthorized();
    res.locals.user = await auth.authenticate(token);
    next();
  };
}

export const currentUser = (res: Response) => res.locals.user as UserDocument;

export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (currentUser(res).role !== 'admin') throw forbidden();
  next();
};

export const requireSelfOrAdmin: RequestHandler = (req, res, next) => {
  const user = currentUser(res);
  if (user.role !== 'admin' && user.id !== String(req.params.id).toLowerCase()) throw forbidden();
  next();
};
