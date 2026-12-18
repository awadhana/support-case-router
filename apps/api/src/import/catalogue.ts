/** The skill catalogue from the brief. */
export const SKILL_CATALOGUE = [
  { skill: 'query-performance', label: 'Query performance' },
  { skill: 'replication', label: 'Replication' },
  { skill: 'ingestion', label: 'Ingestion' },
  { skill: 'kafka-integration', label: 'Kafka integration' },
  { skill: 'billing', label: 'Billing' },
  { skill: 'security-access', label: 'Security and access' },
  { skill: 'backups', label: 'Backups' },
  { skill: 'upgrades', label: 'Upgrades' },
] as const;

export const SKILLS: ReadonlySet<string> = new Set(SKILL_CATALOGUE.map((s) => s.skill));

/** D3: skill names in the export that map to a catalogue skill. */
export const SKILL_ALIASES: Readonly<Record<string, string>> = { kafka: 'kafka-integration' };

/** D5: non-city zones in the export and the IANA city zone with the same rules. */
export const ZONE_ALIASES: Readonly<Record<string, string>> = { CET: 'Europe/Berlin' };
