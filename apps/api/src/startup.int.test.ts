import { DateTime } from 'luxon';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readRawFiles } from './import/files.js';
import { importRawExport } from './import/run.js';
import { mockNotifier } from './notifications/notifier.js';
import { agentRepo } from './repos/agents.js';
import { importRepo } from './repos/imports.js';
import { routingStore, type RoutingStore } from './repos/routing.js';
import { seedRepo } from './repos/seed.js';
import { timeOffRepo } from './repos/time-off.js';
import { routingConfig } from './routing/config.js';
import { routingService } from './routing/service.js';
import { seedOnce } from './seed/run.js';
import { readSeed } from './seed/seed.js';
import { runStartupTasks } from './startup.js';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from './test/clickhouse.js';

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  await importRawExport(importRepo(db.client), await readRawFiles(), DateTime.utc());
  await seedOnce(seedRepo(db.client), await readSeed(), DateTime.utc());
});
afterAll(async () => {
  await db.drop();
});

const routeWith = (store: RoutingStore, caseId: string) =>
  routingService({
    agents: agentRepo(db.client),
    timeOff: timeOffRepo(db.client),
    store,
    config: routingConfig(),
    notifier: mockNotifier(),
    clock: () => DateTime.utc(),
  }).routeCase(caseId);

/** Only the lines the two repairs write: what was sent, and the two summaries. */
const repairLines = (logged: string[]) => logged.filter((m) => /^(Mock |Re-sent |Routed )/.test(m));

describe('startup repairs after a crash (#31, #60)', () => {
  it('re-sends the lost notification first, then routes the cases with no decision', async () => {
    // The API stopped while it was routing the third seed case: C05 and S1 are routed, C07 has
    // its decision but not its notification, and the other twelve cases have no decision.
    const real = routingStore(db.client);
    await routeWith(real, 'C05');
    await routeWith(real, 'S1');
    const stopping: RoutingStore = {
      ...real,
      writeNotifications: () => Promise.reject(new Error('stopped before the notification row')),
    };
    await expect(routeWith(stopping, 'C07')).rejects.toThrow('stopped before the notification row');
    expect((await real.decisionsMissingNotifications()).map((d) => d.case_id)).toEqual(['C07']);
    expect(await real.unroutedCaseIds()).toHaveLength(12);

    const logged: string[] = [];
    await runStartupTasks(db.client, (m) => logged.push(m));

    const lines = repairLines(logged);
    // C07's webhook goes out again before any new decision is made (DL-32).
    expect(lines.slice(0, 2)).toEqual([
      'Mock AGENT_WEBHOOK to Carla Mendes for case C07',
      'Re-sent 1 notification(s) that were never stored',
    ]);
    expect(lines.at(-1)).toBe('Routed 12 case(s) that had no decision');
    // The other eight notifications of the seed week belong to the twelve cases routed now.
    expect(lines.filter((m) => m.startsWith('Mock '))).toHaveLength(9);
    expect(await real.decisionsMissingNotifications()).toEqual([]);
    expect(await real.unroutedCaseIds()).toEqual([]);
  });

  it('has nothing to repair on the next start', async () => {
    const logged: string[] = [];
    await runStartupTasks(db.client, (m) => logged.push(m));
    expect(repairLines(logged)).toEqual([]);
  });
});
