import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Error as MongooseError } from 'mongoose';
import { ZodError } from 'zod';
import { conflict, HttpError, notFound } from '../lib/http-error.js';

export const notFoundHandler: RequestHandler = () => {
  throw notFound('Route not found');
};

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request is invalid',
        details: error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
      },
    });
    return;
  }

  const known = toHttpError(error);
  if (!known) req.log.error({ err: error }, 'Unhandled error');
  const { status, code, message } =
    known ?? new HttpError(500, 'INTERNAL_ERROR', 'Unexpected server error');
  res.status(status).json({ error: { code, message } });
};

function toHttpError(error: unknown): HttpError | undefined {
  if (error instanceof HttpError) return error;
  if (error instanceof MongooseError.VersionError) {
    return conflict('The resource was modified by another request');
  }
  // Errors raised by the JSON body parser.
  if (error instanceof Error && 'type' in error) {
    if (error.type === 'entity.too.large') {
      return new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
    }
    if (error.type === 'entity.parse.failed') {
      return new HttpError(400, 'INVALID_JSON', 'Request body is not valid JSON');
    }
  }
  return undefined;
}
