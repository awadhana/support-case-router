import { describe, expect, it } from 'vitest';
import { waitUntil } from './retry.js';

describe('waitUntil', () => {
  it('retries with doubling delays until the check passes', async () => {
    const delays: number[] = [];
    let calls = 0;
    const ok = await waitUntil(() => Promise.resolve(++calls === 3), {
      attempts: 5,
      initialDelayMs: 100,
      maxDelayMs: 1000,
      sleep: (ms) => {
        delays.push(ms);
        return Promise.resolve();
      },
    });
    expect(ok).toBe(true);
    expect(delays).toEqual([100, 200]);
  });

  it('gives up after the last attempt and caps the delay', async () => {
    const delays: number[] = [];
    const ok = await waitUntil(() => Promise.reject(new Error('down')), {
      attempts: 4,
      initialDelayMs: 300,
      maxDelayMs: 500,
      sleep: (ms) => {
        delays.push(ms);
        return Promise.resolve();
      },
    });
    expect(ok).toBe(false);
    expect(delays).toEqual([300, 500, 500]);
  });
});
