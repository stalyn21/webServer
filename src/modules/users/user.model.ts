import { Schema, model, type HydratedDocument } from 'mongoose';

export const ROLES = ['user', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  role: Role;
  /** Incremented to revoke every token issued before the change. */
  tokenVersion: number;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;

const userSchema = new Schema<User>(
  {
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'user', required: true },
    tokenVersion: { type: Number, default: 0, required: true },
    lastLoginAt: Date,
  },
  { timestamps: true, optimisticConcurrency: true },
);

export const UserModel = model<User>('User', userSchema);

/** Explicit allowlist: new model fields are never exposed by accident. */
export function toPublicUser(user: UserDocument) {
  return {
    id: user.id as string,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role: user.role,
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
