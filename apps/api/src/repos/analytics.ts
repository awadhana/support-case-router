import type { ClickHouseClient } from '@clickhouse/client';

export interface LoadRow {
  agent_id: string;
  name: string;
  level: string;
  region: string;
  assigned: number;
  sev12_assigned: number;
}

export interface LoadTotals {
  decisions: number;
  assigned: number;
  sev12_assigned: number;
  escalated: number;
}

export interface ExclusionRow {
  reason: string;
  exclusions: number;
  cases: number;
  agents: number;
}

export interface EscalationRow {
  criticality: number;
  hour: number;
  cases: number;
  escalated: number;
}

export interface AnalyticsRepo {
  /** Q1 (DL-35): every live agent with assignments in [from, to), busiest first. */
  loadPerAgent(from: string, to: string): Promise<LoadRow[]>;
  /** DL-35: decisions in [from, to), whoever won them. */
  loadTotals(from: string, to: string): Promise<LoadTotals>;
  /** Q2 (DL-36): own-level exclusions of stored decisions in [from, to), by reason code. */
  exclusionReasons(from: string, to: string): Promise<ExclusionRow[]>;
  /** Q3 (DL-47): cases and escalations by criticality and UTC hour, latest decision per case. */
  escalationsByHour(from: string, to: string): Promise<EscalationRow[]>;
}

/** DL-34: `from` is included and `to` is not. Written once, used by every analytics query. */
const IN_RANGE = `decided_at >= {from:DateTime64(3, 'UTC')} AND decided_at < {to:DateTime64(3, 'UTC')}`;

/** ClickHouse may send a UInt64 as text; every count leaves the repo as a number. */
export function toCounts<T extends Record<string, unknown>, K extends keyof T>(
  row: T,
  keys: readonly K[],
): Omit<T, K> & Record<K, number> {
  const counts = Object.fromEntries(keys.map((k) => [k, Number(row[k])]));
  return { ...row, ...counts };
}

export function analyticsRepo(client: ClickHouseClient): AnalyticsRepo {
  const rows = async <T>(query: string, from: string, to: string) =>
    (
      await client.query({
        query,
        query_params: { from, to },
        format: 'JSONEachRow',
        // Q1 relies on the join default: an agent with no assignment gets 0, not NULL.
        clickhouse_settings: { join_use_nulls: 0 },
      })
    ).json<T>();
  return {
    async loadPerAgent(from, to) {
      const found = await rows<Record<keyof LoadRow, string | number>>(
        `SELECT a.agent_id AS agent_id, a.name AS name, a.level AS level, a.region AS region,
                l.assigned AS assigned, l.sev12_assigned AS sev12_assigned
         FROM agents AS a FINAL
         LEFT JOIN
         (
             SELECT assumeNotNull(winner_agent_id) AS agent_id,
                    count() AS assigned,
                    countIf(severity <= 2) AS sev12_assigned
             FROM routing_decisions
             WHERE outcome = 'ASSIGNED' AND ${IN_RANGE}
             GROUP BY agent_id
         ) AS l ON l.agent_id = a.agent_id
         WHERE a.is_deleted = 0
         ORDER BY assigned DESC, name ASC, a.email ASC, a.agent_id ASC`,
        from,
        to,
      );
      return found.map((r) => toCounts(r, ['assigned', 'sev12_assigned']) as LoadRow);
    },
    async loadTotals(from, to) {
      const found = await rows<Record<keyof LoadTotals, string | number>>(
        `SELECT count() AS decisions,
                countIf(outcome = 'ASSIGNED') AS assigned,
                countIf(outcome = 'ASSIGNED' AND severity <= 2) AS sev12_assigned,
                countIf(outcome = 'ESCALATED') AS escalated
         FROM routing_decisions
         WHERE ${IN_RANGE}`,
        from,
        to,
      );
      const keys = ['decisions', 'assigned', 'sev12_assigned', 'escalated'] as const;
      return toCounts(
        found[0] ?? { decisions: 0, assigned: 0, sev12_assigned: 0, escalated: 0 },
        keys,
      );
    },
    async exclusionReasons(from, to) {
      const found = await rows<Record<keyof ExclusionRow, string | number>>(
        `SELECT arrayJoin(exclusion_reasons) AS reason,
                count() AS exclusions,
                uniqExact(case_id) AS cases,
                uniqExact(agent_id) AS agents
         FROM routing_candidates
         WHERE NOT eligible
           AND NOT has(exclusion_reasons, 'WRONG_LEVEL')
           AND ${IN_RANGE}
           AND decision_id IN (SELECT decision_id FROM routing_decisions WHERE ${IN_RANGE})
         GROUP BY reason
         ORDER BY exclusions DESC, reason ASC`,
        from,
        to,
      );
      return found.map((r) => toCounts(r, ['exclusions', 'cases', 'agents']) as ExclusionRow);
    },
    async escalationsByHour(from, to) {
      const found = await rows<Record<keyof EscalationRow, string | number>>(
        `SELECT criticality, toHour(decided_at) AS hour,
                count() AS cases,
                countIf(outcome = 'ESCALATED') AS escalated
         FROM
         (
             SELECT case_id,
                    max(d.decided_at) AS decided_at,
                    argMax(d.criticality, (d.decided_at, d.recorded_at)) AS criticality,
                    argMax(d.outcome, (d.decided_at, d.recorded_at)) AS outcome
             FROM routing_decisions AS d
             GROUP BY case_id
         )
         WHERE ${IN_RANGE}
         GROUP BY criticality, hour
         ORDER BY criticality ASC, hour ASC`,
        from,
        to,
      );
      return found.map((r): EscalationRow =>
        toCounts(r, ['criticality', 'hour', 'cases', 'escalated']),
      );
    },
  };
}
