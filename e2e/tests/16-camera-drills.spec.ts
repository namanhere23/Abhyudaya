import { test, expect } from '@playwright/test';
import { signInAs } from './helpers';
test('coach changes a timed drill, inspects the same movement and shares the saved rule', async ({
  page,
}) => {
  await signInAs(page, 'Coach');
  await page.goto('/drills');
  await page.getByRole('button', { name: 'Load sample movement' }).click();
  await page.getByRole('button', { name: 'Apply and score' }).click();
  await expect(page.getByRole('button', { name: /Try 1 · Rule missed/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Try 2 · Counted/ })).toBeVisible();
  await page.getByText('Review and change movements', { exact: true }).click();
  await page.getByLabel('Hold for at least this many seconds', { exact: true }).fill('2');
  await page.getByLabel('Set target in repetitions (optional)', { exact: true }).fill('1');
  await page.getByLabel('Time limit in seconds (optional)', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Apply and score' }).click();
  await expect(page.getByText(/Target reached · 1 of 1 repetitions/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Try 2 · Rule missed/ })).toBeVisible();
  await page.getByRole('button', { name: /Try 3 · Counted/ }).click();
  await expect(page.getByRole('slider')).not.toHaveValue('0');
  await page.getByLabel('Drill name', { exact: true }).fill('Hold for two seconds');
  await page.getByRole('button', { name: 'Save to my drills' }).click();
  await expect(page.getByText('Drill saved to your collection.')).toBeVisible();
  await page.getByText(/My drills and sharing/).click();
  await expect(page.getByRole('button', { name: 'Hold for two seconds', exact: true }).first()).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download drill to share' }).click();
  expect((await download).suggestedFilename()).toBe('camera-drill.json');
});
