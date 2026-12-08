import { test, expect } from '@playwright/test';
import { signInAs } from './helpers';

test('an officer compares a preparation closure and saves the revised scenario', async ({ page }) => {
  await signInAs(page, 'Directorate');
  await page.goto('/strategy/scenarios');
  const saved = page.getByLabel('Saved scenario revisions');
  await expect(saved.locator('option')).toHaveCount(2);
  await saved.selectOption({ index: 1 });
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
