import { DateTime } from 'luxon';
import { beforeAll, describe, expect, it } from 'vitest';
import { seedOnce, SEED_IMPORT, type SeedStore } from './run.js';
import { readSeed, type SeedData } from './seed.js';

const now = DateTime.fromISO('2027-03-14T00:00:00Z', { zone: 'utc' });
let seed: SeedData;
beforeAll(async () => {
  seed = await readSeed();
});

function fakeStore(failOnCases = false) {
  const tables = { accounts: 0, cases: 0, tokens: [] as string[], markers: [] as string[] };
  let fail = failOnCases;
  const store: SeedStore = {
    isImported: (name) => Promise.resolve(tables.markers.includes(name)),
    writeAccounts: (rows) => {
      tables.accounts += rows.length;
      return Promise.resolve();
    },
    writeCases: (rows, token) => {
      if (fail) {
        fail = false;
        return Promise.reject(new Error('connection lost'));
      }
      tables.cases += rows.length;
      tables.tokens.push(token);
      return Promise.resolve();
    },
    markImported: (name) => {
      tables.markers.push(name);
      return Promise.resolve();
    },
  };
  return { store, tables };
}

describe('seedOnce (#20)', () => {
  it('writes accounts, then cases with a dedup token, then the marker', async () => {
    const { store, tables } = fakeStore();
    expect(await seedOnce(store, seed, now)).toBe(true);
    expect(tables).toEqual({
      accounts: 9,
      cases: 15,
      tokens: [`${SEED_IMPORT}:cases`],
      markers: [SEED_IMPORT],
    });
    expect(await seedOnce(store, seed, now)).toBe(false);
    expect(tables.cases).toBe(15);
  });

  it('runs again after a crash, because the marker comes last', async () => {
    const { store, tables } = fakeStore(true);
    await expect(seedOnce(store, seed, now)).rejects.toThrow('connection lost');
    expect(tables.markers).toEqual([]);
    expect(await seedOnce(store, seed, now)).toBe(true);
    expect(tables.markers).toEqual([SEED_IMPORT]);
  });
});
