import type { z } from 'zod';

export interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export const errorBody = (code: string, message: string, details?: unknown): ErrorBody => ({
  error: details === undefined ? { code, message } : { code, message, details },
});

/** An error the shared handler turns into `{ error: { code, message, details } }` (DL-26). */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const notFound = (what: string) => new HttpError(404, 'NOT_FOUND', `${what} not found`);

export const versionConflict = (currentVersion: number) =>
  new HttpError(409, 'VERSION_CONFLICT', 'This record was changed by someone else; reload it', {
    currentVersion,
  });

/** Parses `input` with zod, or throws 400 VALIDATION_FAILED listing every failing field. */
export function validate<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new HttpError(400, 'VALIDATION_FAILED', 'The request has invalid fields', details);
}
