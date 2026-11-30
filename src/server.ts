import mongoose from 'mongoose';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { UserModel } from './modules/users/user.model.js';

const env = loadEnv();
const logger = createLogger(env);

await mongoose.connect(env.MONGODB_URI);
// Guarantees the unique email index exists before accepting requests.
await UserModel.init();

const server = createApp(env, logger).listen(env.PORT, (error?: Error) => {
  if (error) {
    logger.fatal({ err: error }, 'Could not start the server');
    process.exit(1);
  }
  logger.info({ port: env.PORT }, 'Server started');
});

function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down');
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(() => {
    void mongoose.disconnect().finally(() => process.exit(0));
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
