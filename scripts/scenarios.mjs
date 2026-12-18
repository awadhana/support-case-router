// Runs the brief's scenarios S1 to S5 through the running API and writes the results (#49).
//
//   npm run scenarios                 against http://localhost:8080, writes docs/scenario-results.md
//   API_URL=http://host:port npm run scenarios
//
// Each scenario is sent to POST /api/cases with its own received time, so it is routed by the
// same code path as a case created in the UI. The seed already holds S1 to S5, routed at the
// first start; the script compares each new case with its seeded twin and fails if they differ.
import { readFile, writeFile } from 'node:fs/promises';

const api = process.env.API_URL ?? 'http://localhost:8080';
const out = new URL('../docs/scenario-results.md', import.meta.url);

const REASONS = {
  WRONG_LEVEL: 'other level',
  NOT_WORKING: 'not working',
  ON_TIME_OFF: 'on time off',
  SEVERITY_NOT_ALLOWED: 'severity not allowed',
  EMEA_L1_SEV2_AFTER_15: 'no Sev-2 for EMEA L1 after 15:00',
};

async function call(method, path, body) {
  const response = await fetch(api + path, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const answer = await response.json();
  if (!response.ok) {
    throw new Error(
      `${method} ${path} answered ${String(response.status)}: ${JSON.stringify(answer)}`,
    );
  }
  return answer;
}

const utc = (iso) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

/** One row per agent: the L3 check when there was one, else the first check (DL-17). */
function agentsOf(decision) {
  const byAgent = new Map();
  for (const c of decision.candidates) {
    if (c.stage === 'L3_FALLBACK' || !byAgent.has(c.agentId)) byAgent.set(c.agentId, c);
  }
  return [...byAgent.values()];
}

function section(scenario, created, twin) {
  const decision = created.decisions[0];
  const rows = agentsOf(decision);
  const eligible = rows.filter((c) => c.eligible).sort((a, b) => a.rank - b.rank);
  const excluded = rows
    .filter((c) => !c.eligible)
    .sort((a, b) => a.agentName.localeCompare(b.agentName));
  const lines = [
    `## ${scenario.case_id}: ${scenario.title}`,
    '',
    `- **Input:** ${created.case.account.name}, criticality ${String(decision.criticality)}, Sev-${String(decision.severity)}, needs ${scenario.required_skills.join(', ')}, received ${utc(created.case.receivedAt)}`,
    `- **Result:** ${decision.outcome === 'ASSIGNED' ? `assigned to **${decision.winner.name}**` : '**escalated**'} (target level ${decision.targetLevel}${decision.stage === 'L3_FALLBACK' ? ', taken by L3 as the fallback' : ''})`,
    `- **The system's explanation:** ${decision.summary}`,
    `- **Notification:** ${
      decision.notifications.length === 0
        ? 'none (Sev-3 assignment)'
        : decision.notifications
            .map(
              (n) =>
                `${n.channel === 'AGENT_WEBHOOK' ? 'webhook to the agent' : 'escalation channel'}${n.urgent ? ', urgent' : ''} (mock)`,
            )
            .join('; ')
    }`,
    `- **Case created by this run:** \`${created.case.id}\`. Same result as the seeded \`${scenario.case_id}\`: ${twin ? 'yes' : '**NO**'}`,
    '',
  ];
  if (eligible.length > 0) {
    lines.push(
      '| Rank | Eligible agent | Skill match | Assigned in the 7 days before | Local time |',
      '|---|---|---|---|---|',
    );
    for (const c of eligible) {
      lines.push(
        `| ${String(c.rank)} | ${c.agentName}${c.won ? ' (winner)' : ''} | ${String(c.scorePercent)}%${c.noSkillMatch ? ', no skill match' : ''} | ${String(c.assignments7d)} | ${c.localTime} |`,
      );
    }
    lines.push('');
  }
  lines.push('| Excluded agent | Why | Local time |', '|---|---|---|');
  for (const c of excluded) {
    lines.push(
      `| ${c.agentName} | ${c.exclusionReasons.map((r) => REASONS[r] ?? r).join(', ')} | ${c.localTime} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

const seed = JSON.parse(await readFile(new URL('../seed/cases.json', import.meta.url), 'utf8'));
// In the order they arrive, so each case sees the assignments made before it.
const scenarios = seed
  .filter((c) => /^S[1-5]$/.test(c.case_id))
  .sort((a, b) => a.received_at.localeCompare(b.received_at));
const { accounts } = await call('GET', '/api/accounts');

const sections = [];
const summary = [];
let mismatches = 0;
for (const scenario of scenarios) {
  const account = accounts.find((a) => a.name === scenario.account);
  if (account === undefined)
    throw new Error(`No account named ${scenario.account}; is the seed loaded?`);
  const posted = await call('POST', '/api/cases', {
    accountId: account.id,
    title: `${scenario.title} (${scenario.case_id} through the API)`,
    severity: scenario.severity,
    requiredSkills: scenario.required_skills,
    receivedAt: scenario.received_at,
  });
  const created = await call('GET', `/api/cases/${posted.case.id}/explanation`);
  const seeded = await call('GET', `/api/cases/${scenario.case_id}/explanation`);
  const mine = created.decisions[0];
  const theirs = seeded.decisions[0];
  const twin = mine.outcome === theirs.outcome && mine.winner?.id === theirs.winner?.id;
  if (!twin) mismatches += 1;
  sections.push({ id: scenario.case_id, text: section(scenario, created, twin) });
  summary.push({
    id: scenario.case_id,
    row: `| ${scenario.case_id} | ${created.case.account.name} (criticality ${String(mine.criticality)}) | Sev-${String(mine.severity)} | ${utc(created.case.receivedAt)} | ${mine.outcome === 'ASSIGNED' ? mine.winner.name : 'Escalated'} | ${mine.summary} |`,
  });
  console.log(
    `${scenario.case_id}: ${mine.summary}${twin ? '' : '  <-- differs from the seeded case'}`,
  );
}

const byId = (a, b) => a.id.localeCompare(b.id);
const doc = [
  '# Scenario results: S1 to S5',
  '',
  'The five scenarios from the brief, sent through `POST /api/cases` of the running stack by `npm run scenarios` and read back from `GET /api/cases/:id/explanation`. Nothing here is written by hand: rerun the script to regenerate this file.',
  '',
  'Times are UTC unless a zone is named. Each scenario is sent with its own received time, in the order the cases arrive, on top of the seeded scenario week.',
  '',
  "| Case | Account | Severity | Received | Owner | The system's explanation |",
  '|---|---|---|---|---|---|',
  ...summary.sort(byId).map((s) => s.row),
  '',
  ...sections.sort(byId).map((s) => s.text),
].join('\n');
await writeFile(out, doc);
console.log(`Wrote docs/scenario-results.md`);
if (mismatches > 0) {
  console.error(`${String(mismatches)} scenario(s) differ from the seeded case.`);
  process.exit(1);
}
