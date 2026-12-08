import { test, expect } from '@playwright/test';
import type { StrategyRevision } from '../../packages/api-client/src/strategy';
import { signInAs } from './helpers';

test('an officer compares a preparation closure and saves the revised scenario', async ({ page }) => {
  await signInAs(page, 'Directorate');
  const initialList = page.waitForResponse(
    (r) => r.url().endsWith('/strategy/revisions') && r.request().method() === 'GET',
  );
  await page.goto('/strategy/scenarios');
  const revisions: StrategyRevision[] = await (await initialList).json();
  const seed = revisions.find((r) => r.label === '100 m preparation' && r.revision === 1);
  if (!seed) throw new Error('The preparation example is missing from the demo database.');
  const current = revisions
    .filter((r) => r.planId === seed.planId)
    .sort((a, b) => b.revision - a.revision)[0]!;
  const saved = page.getByLabel('Saved scenario revisions');
  await saved.selectOption(current.id);
  await page.getByLabel('Available preparation slots').fill(String(seed.objective.preparationSlots));
  await page.getByRole('button', { name: 'Analyse scenario' }).click();
  await expect(page.getByRole('heading', { name: 'Preparation report' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Arrange preparation' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Pin as comparison baseline' }).click();
  await page.getByLabel('Available preparation slots').fill('0');
  await page.getByRole('button', { name: 'Analyse scenario' }).click();
  await expect(page.getByText(/Allocated slots, baseline.*→ 0/)).toBeVisible();
  await page.getByLabel('Scenario name').fill('Closure scenario');
  await page.getByRole('button', { name: 'Save revision', exact: true }).click();
  await expect(page.getByText('Scenario revision saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Refresh this revision in background' }).click();
  await page.getByRole('button', { name: 'Open report', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Preparation report' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: 'Competition planning' })).toBeVisible();
});
