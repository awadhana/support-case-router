/** An error answer from the API, `{ error: { code, message, details } }` (DL-26). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** One failing field of a 400 VALIDATION_FAILED answer. */
export interface FieldIssue {
  path: string;
  message: string;
}

/** The field errors of a validation failure, by field path, for inline form errors. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return {};
  const found: Record<string, string> = {};
  for (const issue of error.details as Partial<FieldIssue>[]) {
    if (typeof issue.path === 'string') found[issue.path] = issue.message ?? 'Invalid';
  }
  return found;
}

interface ErrorAnswer {
  error?: { code?: string; message?: string; details?: unknown };
}

const UNREACHABLE = 'The server could not be reached. Check that it is running and try again.';
/** Give up on a request after this long, so a hanging server shows as an error, not a spinner. */
const TIMEOUT_MS = 8000;

export function createApi(fetchImpl: typeof fetch) {
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetchImpl(path, {
        method,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // The API answers 400 to a JSON content-type with an empty body, so only send it with one.
        ...(body === undefined
          ? {}
          : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      });
    } catch {
      throw new ApiError(0, 'NETWORK', UNREACHABLE);
    }
    if (response.status === 204) return undefined as T;
    const parsed: unknown = await response.json().catch(() => undefined);
    if (response.ok) return parsed as T;
    const answer = (parsed ?? {}) as ErrorAnswer;
    // The proxy answers 502 to 504 by itself when the API is down: no JSON error to show.
    if (response.status >= 502 && response.status <= 504 && answer.error === undefined) {
      throw new ApiError(response.status, `HTTP_${String(response.status)}`, UNREACHABLE);
    }
    throw new ApiError(
      response.status,
      answer.error?.code ?? `HTTP_${String(response.status)}`,
      answer.error?.message ?? `The server answered with status ${String(response.status)}.`,
      answer.error?.details,
    );
  }
  return {
    get: <T>(path: string) => request<T>('GET', path),
    post: <T>(path: string, body: unknown) => request<T>('POST', path, body),
    put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
    del: (path: string) => request<undefined>('DELETE', path),
  };
}

/** The shared client every screen uses. */
export const api = createApi((input, init) => fetch(input, init));
