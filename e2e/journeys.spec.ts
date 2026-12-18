import { expect, test } from '@playwright/test';

test('each screen loads with data', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/cases$/);
  await expect(page.getByRole('row', { name: /S2.*Granite Payments/ })).toContainText(
    'Carla Mendes',
  );

  await page.getByRole('link', { name: 'Agents' }).click();
  await expect(page.getByRole('row', { name: /Ada Park/ })).toContainText('Query performance');

  await page.getByRole('link', { name: 'Availability' }).click();
  await expect(page.getByRole('heading', { name: /15 Mar 2027 to 21 Mar 2027/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Ada Park\. Working/ })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Time off in this week' })).toContainText(
    'Vacation',
  );

  await page.getByRole('link', { name: 'Manager view' }).click();
  await expect(page.getByText('Showing the scenario week.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Load per agent' })).toBeVisible();
  await expect(page.getByText(/Carla Mendes/)).toBeVisible();
  await expect(page.getByText(/^Not working$/)).toBeVisible();
});

test('creating a case lands on its routing explanation', async ({ page }) => {
  const title = `E2E test case, safe to ignore (${String(Date.now())})`;
  await page.goto('/cases');
  await page.getByRole('link', { name: 'New case' }).click();

  // An empty form says what is missing and sends nothing.
  await page.getByRole('button', { name: 'Create and route' }).click();
  await expect(page.getByText('Choose an account.')).toBeVisible();

  await page.getByLabel('Account').selectOption({ label: 'Granite Payments (Criticality 5)' });
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Severity').selectOption('1');
  await page.getByLabel('Replication').check();
  // No received time: the case arrives now, so the scenario week keeps its numbers.
  await page.getByRole('button', { name: 'Create and route' }).click();

  await expect(page).toHaveURL(/\/cases\/CASE-[A-Z2-9]{6}$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Case CASE-[A-Z2-9]{6}$/);
  await expect(page.getByText(title)).toBeVisible();
  const answer = page.getByRole('region', { name: 'Answer' });
  await expect(answer).toContainText(/^(Assigned|Escalated)/);
  await expect(answer).toContainText('L2');
  await expect(page.getByText('Criticality 4 to 5 goes to L2.')).toBeVisible();
});

test('the S3 escalation shows why every agent was left out', async ({ page }) => {
  await page.goto('/cases?status=ESCALATED');
  await page.getByRole('link', { name: 'S3', exact: true }).click();

  const answer = page.getByRole('region', { name: 'Answer' });
  await expect(answer).toContainText('Escalated as urgent');
  await expect(page.getByText(/So the L3 agents were checked with the same filters/)).toBeVisible();
  await expect(page.getByText('Message to the escalation channel')).toBeVisible();

  // The excluded agents are collapsed until asked for.
  const excluded = page.getByRole('table', { name: 'Excluded agents and why' });
  await expect(excluded).toBeHidden();
  await page.getByRole('button', { name: 'Show excluded agents (10)' }).click();
  await expect(excluded.getByRole('row', { name: /Carla Mendes/ })).toContainText('Not working');
  await expect(excluded.getByRole('row', { name: /Sofia Lindqvist/ })).toContainText(
    'No Sev-2 for EMEA L1 after 15:00',
  );
  await expect(excluded.getByRole('row', { name: /Dev Raman/ })).toContainText('On time off');
});

test('editing an agent, with a clear message when someone else changed it', async ({
  page,
  request,
}) => {
  const stamp = String(Date.now());
  const name = `E2E Agent ${stamp}`;
  const email = `e2e-${stamp}@example.com`;
  interface Agent {
    id: string;
    version: number;
  }
  const stored = async () => {
    const answer = (await (await request.get(`/api/agents?q=${email}`)).json()) as {
      agents: Agent[];
    };
    return answer.agents[0];
  };

  try {
    // Create.
    await page.goto('/agents');
    await page.getByRole('button', { name: 'New agent' }).click();
    const create = page.getByRole('dialog', { name: 'New agent' });
    await create.getByLabel('Name').fill(name);
    await create.getByLabel('Email').fill(email);
    await create.getByLabel('Backups').selectOption('4');
    await create.getByRole('button', { name: 'Create agent' }).click();
    await expect(page.getByText(`${name} saved.`)).toBeVisible();

    // Find it with the search, then edit it.
    await page.getByLabel('Search').fill(stamp);
    const row = page.getByRole('row', { name: new RegExp(name) });
    await expect(row).toContainText('Backups 4/5');
    await row.getByRole('button', { name }).click();
    const edit = page.getByRole('dialog', { name: `Edit ${name}` });
    await edit.getByLabel('Level').selectOption('L2');
    await edit.getByRole('button', { name: 'Save changes' }).click();
    await expect(edit).toBeHidden();
    await expect(row.getByRole('cell', { name: 'L2', exact: true })).toBeVisible();

    // Someone else saves the agent while the panel is open.
    await row.getByRole('button', { name }).click();
    const current = await stored();
    expect(current).toBeDefined();
    const other = await request.put(`/api/agents/${current?.id ?? ''}`, {
      data: {
        name,
        email,
        level: 'L3',
        region: 'EMEA',
        timeZone: 'Europe/Berlin',
        severities: [3],
        skills: { backups: 4 },
        weeklyHours: [{ weekday: 1, start: '09:00', end: '17:00' }],
        expectedVersion: current?.version,
      },
    });
    expect(other.status()).toBe(200);

    await edit.getByLabel('Level').selectOption('L1');
    await edit.getByRole('button', { name: 'Save changes' }).click();
    const conflict = edit.getByRole('alert').filter({ hasText: 'Someone else changed this agent' });
    await expect(conflict).toContainText('Your changes were not saved');
    await expect(edit.getByRole('button', { name: 'Save changes' })).toBeDisabled();

    // Loading the latest version shows the other person's change and allows saving again.
    await conflict.getByRole('button', { name: 'Load the latest version' }).click();
    await expect(conflict).toBeHidden();
    await expect(edit.getByLabel('Level')).toHaveValue('L3');

    // Delete, after a confirm.
    await edit.getByRole('button', { name: 'Delete…' }).click();
    await page
      .getByRole('dialog', { name: `Delete ${name}?` })
      .getByRole('button', { name: 'Delete agent' })
      .click();
    await expect(page.getByText(`${name} deleted.`)).toBeVisible();
    await expect(page.getByText('No agent matches')).toBeVisible();
  } finally {
    // Whatever failed above, the test agent must not stay in the directory.
    const left = await stored();
    if (left !== undefined) {
      await request.delete(`/api/agents/${left.id}?expectedVersion=${String(left.version)}`);
    }
  }
});
