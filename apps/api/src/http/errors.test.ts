import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { HttpError, validate } from './errors.js';

describe('validate (DL-26)', () => {
  const schema = z.object({ name: z.string().min(1), level: z.enum(['L1', 'L2']) });

  it('returns the parsed value', () => {
    expect(validate(schema, { name: 'Ada', level: 'L1' })).toEqual({ name: 'Ada', level: 'L1' });
  });

  it('throws 400 VALIDATION_FAILED listing every failing field', () => {
    let thrown: unknown;
    try {
      validate(schema, { name: '', level: 'L9' });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(HttpError);
    const e = thrown as HttpError;
    expect([e.statusCode, e.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect((e.details as { path: string }[]).map((d) => d.path)).toEqual(['name', 'level']);
  });
});
