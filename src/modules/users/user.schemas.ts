import { z } from 'zod';
import { ROLES } from './user.model.js';

const name = z.string().trim().min(1).max(80);
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

// bcrypt ignores everything after 72 bytes, so longer passwords are rejected.
const password = z
  .string()
  .min(12)
  .refine((value) => Buffer.byteLength(value) <= 72, 'must be at most 72 bytes');

export const registerSchema = z.strictObject({
  firstName: name,
  lastName: name,
  email,
  password,
});

export const loginSchema = z.strictObject({ email, password: z.string().min(1).max(1024) });

export const updateUserSchema = z
  .strictObject({ firstName: name, lastName: name, email })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(1024),
  newPassword: password,
});

export const changeRoleSchema = z.strictObject({ role: z.enum(ROLES) });

export const idParamsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'must be a valid id'),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
