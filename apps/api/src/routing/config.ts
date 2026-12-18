import { createHash } from 'node:crypto';
import type { RoutingConfig } from '@scr/routing';

/** The live routing rules (DL-30). The EMEA cut-off from #46 is 15:00 local. */
export interface Rules {
  emeaL1Sev2CutoffMinute: number | null;
}
export const RULES: Rules = { emeaL1Sev2CutoffMinute: 15 * 60 };

/** JSON with keys sorted at every level, so the same rules always hash the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function routingConfig(rules: Rules = RULES): {
  config: RoutingConfig;
  json: string;
} {
  const json = canonicalJson(rules);
  const hash = createHash('sha256').update(json).digest('hex');
  return { config: { hash, ...rules }, json };
}
