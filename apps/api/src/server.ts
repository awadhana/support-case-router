import { buildApp } from './app.js';
import { createClickHouse, probeFor } from './clickhouse.js';
import { loadConfig } from './config.js';
import { waitUntil } from './retry.js';
import { runStartupTasks } from './startup.js';

const config = loadConfig();
const client = createClickHouse(config.clickhouse);
const probe = probeFor(client);
const app = buildApp({
  clickhouse: probe,
  db: client,
  allowFutureCases: config.allowFutureCases,
  logger: true,
});

const reachable = await waitUntil(() => probe.ping(), {
  attempts: 10,
  initialDelayMs: 500,
  maxDelayMs: 8000,
  onRetry: (attempt, delayMs) => {
    app.log.warn({ attempt, delayMs }, 'ClickHouse not reachable yet, retrying');
  },
});
if (!reachable) {
  app.log.error('ClickHouse is not reachable, giving up');
  process.exit(1);
}

await runStartupTasks(client, (message) => {
  app.log.info(message);
});
await app.listen({ host: config.host, port: config.port });

const shutdown = async () => {
  await app.close();
  await client.close();
  process.exit(0);
};
process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());
