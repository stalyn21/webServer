import mongoose from 'mongoose';
import { loadEnv } from '../config/env.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { UserModel } from '../modules/users/user.model.js';
import { registerSchema } from '../modules/users/user.schemas.js';

const env = loadEnv();
const input = registerSchema.parse({
  firstName: process.env.ADMIN_FIRST_NAME ?? 'Admin',
  lastName: process.env.ADMIN_LAST_NAME ?? 'User',
  email: process.env.ADMIN_EMAIL,
  password: process.env.ADMIN_PASSWORD,
});

await mongoose.connect(env.MONGODB_URI);
try {
  await UserModel.init();
  const admin = await new AuthService(env).createUser(input, 'admin');
  console.log(`Administrator created: ${admin.email}`);
} finally {
  await mongoose.disconnect();
}
