import { pino } from 'pino';
import type { Env } from '../config/env.js';

export const createLogger = (env: Env) =>
  pino({
    level: env.LOG_LEVEL,
    redact: ['req.headers.authorization', 'req.headers.cookie'],
  });
