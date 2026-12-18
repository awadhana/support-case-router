import type { FastifyInstance } from 'fastify';
import { validate } from '../http/errors.js';
import type { AnalyticsRepo } from '../repos/analytics.js';
import { rangeQuery, toRange } from './schema.js';

export interface LoadDto {
  from: string;
  to: string;
  totals: { decisions: number; assigned: number; sev12Assigned: number; escalated: number };
  agents: {
    id: string;
    name: string;
    level: string;
    region: string;
    assigned: number;
    sev12Assigned: number;
  }[];
}

export interface ExclusionsDto {
  from: string;
  to: string;
  reasons: { reason: string; exclusions: number; cases: number; agents: number }[];
}

export interface EscalationsDto {
  from: string;
  to: string;
  /** One entry per criticality and UTC hour that had a case. `rate` is escalated / cases. */
  cells: { criticality: number; hour: number; cases: number; escalated: number; rate: number }[];
}

/** #35, #36, #37: manager analytics over the routing records, for a time range (DL-34). */
export function registerAnalyticsRoutes(app: FastifyInstance, deps: { analytics: AnalyticsRepo }) {
  const { analytics } = deps;

  app.get('/api/analytics/load', async (request): Promise<LoadDto> => {
    const range = toRange(validate(rangeQuery, request.query));
    const [agents, totals] = await Promise.all([
      analytics.loadPerAgent(range.from, range.to),
      analytics.loadTotals(range.from, range.to),
    ]);
    return {
      ...range.iso,
      totals: {
        decisions: totals.decisions,
        assigned: totals.assigned,
        sev12Assigned: totals.sev12_assigned,
        escalated: totals.escalated,
      },
      agents: agents.map((a) => ({
        id: a.agent_id,
        name: a.name,
        level: a.level,
        region: a.region,
        assigned: a.assigned,
        sev12Assigned: a.sev12_assigned,
      })),
    };
  });

  app.get('/api/analytics/exclusions', async (request): Promise<ExclusionsDto> => {
    const range = toRange(validate(rangeQuery, request.query));
    return { ...range.iso, reasons: await analytics.exclusionReasons(range.from, range.to) };
  });

  app.get('/api/analytics/escalations', async (request): Promise<EscalationsDto> => {
    const range = toRange(validate(rangeQuery, request.query));
    const cells = await analytics.escalationsByHour(range.from, range.to);
    return { ...range.iso, cells: cells.map((c) => ({ ...c, rate: c.escalated / c.cases })) };
  });
}
