import { randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { HttpError, notFound, validate } from '../http/errors.js';
import { toClickHouse, toIso } from '../http/time.js';
import { SKILL_CATALOGUE, SKILLS } from '../import/catalogue.js';
import type { AccountRepo } from '../repos/accounts.js';
import type { CaseRepo, CaseView } from '../repos/cases.js';
import type { RoutingService } from '../routing/service.js';

/** DL-25: how far ahead of the server clock a received time may be. */
export const FUTURE_TOLERANCE_MINUTES = 5;
const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ23456789';

export const caseInput = z.object({
  accountId: z.uuid(),
  title: z.string().trim().min(1).max(300),
  severity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  requiredSkills: z
    .array(z.string().refine((s) => SKILLS.has(s), { error: 'is not in the skill catalogue' }))
    .min(1)
    .refine((s) => new Set(s).size === s.length, { error: 'must not repeat a skill' }),
  receivedAt: z.iso.datetime({ offset: true }).optional(),
});
const caseParams = z.object({ id: z.string().min(1).max(64) });

/** DL-24: CASE- plus 6 characters from A-Z and 2-9. */
export const newCaseId = () =>
  `CASE-${Array.from({ length: 6 }, () => ID_ALPHABET[randomInt(ID_ALPHABET.length)]).join('')}`;

export interface CaseDto {
  id: string;
  title: string;
  severity: number;
  requiredSkills: string[];
  receivedAt: string;
  account: { id: string; name: string | null; criticality: number | null };
  /** NOT_ROUTED when no decision is stored yet, e.g. after a failed write. */
  status: 'ASSIGNED' | 'ESCALATED' | 'NOT_ROUTED';
  owner: { id: string; name: string | null } | null;
  decisionId: string | null;
  summary: string | null;
}

export const toCaseDto = (v: CaseView): CaseDto => ({
  id: v.case_id,
  title: v.title,
  severity: v.severity,
  requiredSkills: v.required_skills,
  receivedAt: toIso(v.received_at),
  account: { id: v.account_id, name: v.account_name, criticality: v.criticality },
  status: v.outcome ?? 'NOT_ROUTED',
  owner: v.owner_agent_id === null ? null : { id: v.owner_agent_id, name: v.owner_name },
  decisionId: v.decision_id,
  summary: v.summary,
});

export interface CaseRouteDeps {
  cases: CaseRepo;
  accounts: AccountRepo;
  routing: RoutingService;
  clock: () => DateTime;
  allowFutureCases: boolean;
}

/** #30: list cases with their current owner, and create a case that is routed once (DL-10). */
export function registerCaseRoutes(app: FastifyInstance, deps: CaseRouteDeps): void {
  const { cases, accounts, routing, clock, allowFutureCases } = deps;

  /** The skill catalogue, for forms that pick skills. */
  app.get('/api/skills', () => ({ skills: SKILL_CATALOGUE }));

  app.get('/api/cases', async () => ({ cases: (await cases.list()).map(toCaseDto) }));

  app.get('/api/cases/:id', async (request) => {
    const { id } = validate(caseParams, request.params);
    const view = await cases.get(id);
    if (view === undefined) throw notFound('Case');
    return toCaseDto(view);
  });

  app.post('/api/cases', async (request, reply) => {
    const input = validate(caseInput, request.body);
    const now = clock();
    const receivedAt =
      input.receivedAt === undefined ? now : DateTime.fromISO(input.receivedAt, { setZone: true });
    if (!allowFutureCases && receivedAt > now.plus({ minutes: FUTURE_TOLERANCE_MINUTES })) {
      throw new HttpError(400, 'VALIDATION_FAILED', 'The request has invalid fields', [
        { path: 'receivedAt', message: 'must not be in the future' },
      ]);
    }
    if ((await accounts.get(input.accountId)) === undefined) throw notFound('Account');

    let caseId = newCaseId();
    for (let tries = 0; await cases.exists(caseId); tries++) {
      if (tries >= 5) throw new Error('Could not find a free case id');
      caseId = newCaseId();
    }
    await cases.insert({
      case_id: caseId,
      account_id: input.accountId,
      title: input.title,
      severity: input.severity,
      required_skills: input.requiredSkills,
      received_at: toClickHouse(receivedAt),
      created_at: toClickHouse(now),
    });
    // Routed once, here (DL-10). If this fails the case stays NOT_ROUTED and visible.
    const { decisionId, decision } = await routing.routeCase(caseId);
    const winner = decision.candidates.find((c) => c.won);
    return reply.code(201).send({
      case: { id: caseId, receivedAt: receivedAt.toUTC().toISO() },
      decision: {
        id: decisionId,
        outcome: decision.outcome,
        stage: decision.stage,
        targetLevel: decision.targetLevel,
        winner: winner === undefined ? null : { id: winner.agentId, name: winner.agentName },
        summary: decision.summary,
        notifications: decision.notifications,
      },
    });
  });
}
