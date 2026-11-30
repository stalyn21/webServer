import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { Env } from '../../config/env.js';
import { conflict, unauthorized } from '../../lib/http-error.js';
import { UserModel, type Role, type UserDocument } from '../users/user.model.js';
import type { loginSchema, registerSchema } from '../users/user.schemas.js';

const ISSUER = 'web-server';
const AUDIENCE = 'web-server-api';

const payloadSchema = z.object({ sub: z.string(), version: z.number().int() });

export class AuthService {
  private readonly dummyHash: string;

  constructor(private readonly env: Env) {
    this.dummyHash = bcrypt.hashSync('placeholder-password', env.BCRYPT_ROUNDS);
  }

  hashPassword(password: string) {
    return bcrypt.hash(password, this.env.BCRYPT_ROUNDS);
  }

  async createUser(input: z.infer<typeof registerSchema>, role: Role = 'user') {
    const { password, ...profile } = input;
    const passwordHash = await this.hashPassword(password);
    try {
      return await UserModel.create({ ...profile, passwordHash, role });
    } catch (error) {
      throw mapDuplicateEmail(error);
    }
  }

  async login({ email, password }: z.infer<typeof loginSchema>) {
    const user = await UserModel.findOne({ email }).select('+passwordHash');
    // Comparing against a dummy hash keeps response times similar for unknown emails.
    const matches = await bcrypt.compare(password, user?.passwordHash ?? this.dummyHash);
    if (!user || !matches) throw unauthorized('Invalid email or password');

    await UserModel.updateOne({ _id: user._id }, { lastLoginAt: new Date() });
    return { user, ...this.issueToken(user) };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await UserModel.findById(userId).select('+passwordHash');
    if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw unauthorized('Current password is incorrect');
    }
    user.passwordHash = await this.hashPassword(newPassword);
    user.tokenVersion += 1;
    await user.save();
  }

  /** Resolves a token to its current user, so role changes and deletions apply immediately. */
  async authenticate(token: string): Promise<UserDocument> {
    let payload: z.infer<typeof payloadSchema>;
    try {
      payload = payloadSchema.parse(
        jwt.verify(token, this.env.JWT_SECRET, {
          algorithms: ['HS256'],
          issuer: ISSUER,
          audience: AUDIENCE,
        }),
      );
    } catch {
      throw unauthorized('Invalid or expired token');
    }
    const user = await UserModel.findById(payload.sub);
    if (!user || user.tokenVersion !== payload.version) {
      throw unauthorized('Invalid or expired token');
    }
    return user;
  }

  private issueToken(user: UserDocument) {
    const expiresIn = this.env.JWT_EXPIRES_IN_SECONDS;
    const accessToken = jwt.sign({ version: user.tokenVersion }, this.env.JWT_SECRET, {
      algorithm: 'HS256',
      subject: user.id as string,
      issuer: ISSUER,
      audience: AUDIENCE,
      expiresIn,
    });
    return { accessToken, tokenType: 'Bearer', expiresIn };
  }
}

export function mapDuplicateEmail(error: unknown) {
  const isDuplicate =
    typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
  return isDuplicate ? conflict('Email is already registered') : error;
}
