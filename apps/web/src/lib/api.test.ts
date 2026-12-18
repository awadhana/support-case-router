import { describe, expect, it } from 'vitest';
import { ApiError, createApi } from './api.js';

function fake(status: number, body?: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = ((url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
      }),
    );
  }) as typeof fetch;
  return { api: createApi(impl), calls };
}

describe('api client', () => {
  it('returns the JSON body of a 200', async () => {
    const { api, calls } = fake(200, { cases: [] });
    expect(await api.get('/api/cases')).toEqual({ cases: [] });
    expect(calls[0]?.url).toBe('/api/cases');
  });

  it('turns an error answer into an ApiError with its code, message and field details', async () => {
    const details = [{ path: 'title', message: 'Too small' }];
    const { api } = fake(400, {
      error: { code: 'VALIDATION_FAILED', message: 'The request has invalid fields', details },
    });
    const error = await api.post('/api/cases', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'The request has invalid fields',
      details,
    });
  });

  it('sends content-type only when there is a body, and gives nothing back for a 204', async () => {
    const { api, calls } = fake(204);
    await expect(api.del('/api/agents/1?expectedVersion=2')).resolves.toBeUndefined();
    expect(calls[0]?.init.method).toBe('DELETE');
    expect(new Headers(calls[0]?.init.headers).has('content-type')).toBe(false);
    await api.put('/api/agents/1', { name: 'A' }).catch(() => undefined);
    expect(new Headers(calls[1]?.init.headers).get('content-type')).toBe('application/json');
    expect(calls[1]?.init.body).toBe('{"name":"A"}');
  });

  it('gives a readable error when the API cannot be reached or answers without JSON', async () => {
    const down = createApi(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(down.get('/api/cases')).rejects.toMatchObject({
      code: 'NETWORK',
      message: 'The server could not be reached. Check that it is running and try again.',
    });
    const html = createApi(() => Promise.resolve(new Response('<html>', { status: 502 })));
    await expect(html.get('/api/cases')).rejects.toMatchObject({ status: 502, code: 'HTTP_502' });
  });

  it('says the server could not be reached when the proxy answers 502 without a JSON error', async () => {
    const { api } = fake(502);
    const error = await api.get('/api/cases').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502, code: 'HTTP_502' });
    expect((error as ApiError).message).toMatch(/could not be reached/);
  });
});
