import type { NextFunction, Request, Response } from 'express';

/** Structured API error: every failure leaves as { error: { code, message } }. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string) => new ApiError(400, 'validation_error', message);
export const unauthorized = (message = 'Authentication required.') =>
  new ApiError(401, 'unauthorized', message);
export const notFound = (what = 'Resource') => new ApiError(404, 'not_found', `${what} not found.`);
export const conflict = (message: string) => new ApiError(409, 'conflict', message);

/** Wrap an async handler so rejections reach the error middleware. */
export const h =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res).catch(next);
  };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  // Postgres unique-violation that slipped past a friendlier check.
  if ((err as { code?: string })?.code === '23505') {
    res.status(409).json({ error: { code: 'conflict', message: 'Resource already exists.' } });
    return;
  }
  if ((err as { type?: string })?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'validation_error', message: 'Request body is not valid JSON.' } });
    return;
  }
  console.error('[backline] unhandled error', err);
  res.status(500).json({ error: { code: 'internal_error', message: 'Internal server error.' } });
}
