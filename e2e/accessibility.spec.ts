import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// #44: an automated scan of every screen (WCAG 2.1 A and AA, plus axe's best practices), on the
// seeded scenario week.
// It finds what a machine can find (contrast, names, labels, roles); it is not a full audit.
async function scan(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  // Short lines, so a failure names the rule and the element.
  return results.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
}

const screens: { name: string; path: string; ready: (page: Page) => Promise<void> }[] = [
  {
    name: 'case queue',
    path: '/cases',
    ready: (page) => expect(page.getByRole('link', { name: /S3/ }).first()).toBeVisible(),
  },
  {
    name: 'new case form',
    path: '/cases/new',
    ready: (page) => expect(page.getByRole('button', { name: 'Create and route' })).toBeVisible(),
  },
  {
    name: 'routing explanation',
    path: '/cases/S3',
    ready: (page) => expect(page.getByText(/Escalated as urgent/).first()).toBeVisible(),
  },
  {
    name: 'agents',
    path: '/agents',
    ready: (page) => expect(page.getByRole('button', { name: 'Ada Park' })).toBeVisible(),
  },
  {
    name: 'availability',
    path: '/availability',
    ready: (page) => expect(page.getByText('Ada Park').first()).toBeVisible(),
  },
  {
    name: 'manager view',
    path: '/manager',
    ready: (page) =>
      expect(page.getByText('Escalation rate by criticality and hour')).toBeVisible(),
  },
];

for (const screen of screens) {
  test(`${screen.name} has no accessibility violations`, async ({ page }) => {
    await page.goto(screen.path);
    await screen.ready(page);
    expect(await scan(page)).toEqual([]);
  });
}

test('the excluded agents on an explanation have no accessibility violations', async ({ page }) => {
  await page.goto('/cases/S3');
  await page.getByRole('button', { name: /Show excluded agents/ }).click();
  await expect(page.getByRole('table', { name: 'Excluded agents and why' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
});

test('the add time off panel has no accessibility violations', async ({ page }) => {
  await page.goto('/availability');
  await page.getByRole('button', { name: 'Add time off' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await scan(page)).toEqual([]);
});

test('the agent edit panel has no accessibility violations', async ({ page }) => {
  await page.goto('/agents');
  await page.getByRole('button', { name: 'Ada Park' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit Ada Park' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
});
