import { DateTime } from 'luxon';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRawFiles } from './files.js';
import type { RawFiles } from './normalize.js';
import { importRawExport, type ImportStore } from './run.js';

const now = DateTime.fromISO('2027-03-14T00:00:00Z', { zone: 'utc' });
let raw: RawFiles;
beforeAll(async () => {
  raw = await readRawFiles();
});

function fakeStore(opts: { failOnTimeOff?: boolean } = {}) {
  const tables = { skills: 0, agents: 0, timeOff: 0, markers: [] as string[] };
  let fail = opts.failOnTimeOff ?? false;
  const store: ImportStore = {
    isImported: (name) => Promise.resolve(tables.markers.includes(name)),
    writeSkills: (rows) => {
      tables.skills += rows.length;
      return Promise.resolve();
    },
    writeAgents: (rows) => {
      tables.agents += rows.length;
      return Promise.resolve();
    },
    writeTimeOff: (rows) => {
      if (fail) {
        fail = false;
        return Promise.reject(new Error('connection lost'));
      }
      tables.timeOff += rows.length;
      return Promise.resolve();
    },
    markImported: (name) => {
      tables.markers.push(name);
      return Promise.resolve();
    },
  };
  return { store, tables };
}

describe('importRawExport', () => {
  it('imports once and skips on the next start', async () => {
    const { store, tables } = fakeStore();
    expect(await importRawExport(store, raw, now)).toBe(true);
    expect(await importRawExport(store, raw, now)).toBe(false);
    expect(tables).toMatchObject({ skills: 8, agents: 10, timeOff: 4, markers: ['raw_export'] });
  });

  it('re-runs after a crash halfway, because the marker is written last', async () => {
    const { store, tables } = fakeStore({ failOnTimeOff: true });
    await expect(importRawExport(store, raw, now)).rejects.toThrow('connection lost');
    expect(tables.markers).toEqual([]);
    expect(await importRawExport(store, raw, now)).toBe(true);
    expect(tables.timeOff).toBe(4);
    expect(tables.markers).toEqual(['raw_export']);
  });
});
