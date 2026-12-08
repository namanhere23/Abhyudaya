import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

test('a coach can review, correct and interpret a simulated tracker on a phone', async ({ page }) => {
  await signInAs(page, 'Coach');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/wearables');
  await page.getByRole('button', { name: 'Load simulated tracker' }).click();
  const hr = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Resting heart rate (bpm)', exact: true }) })
    .last();
  await expect(hr.getByText('61', { exact: true })).toBeVisible();
  await expect(hr.getByText('56', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Replay delayed sleep and correction' }).click();
  await expect(page.getByText('395', { exact: true }).first()).toBeVisible();
  await page.getByLabel('Duration (minutes)').first().fill('45');
  await page.getByLabel('Planned effort (RPE)').first().fill('6');
  await expect(page.getByText(/270 AU/)).toBeVisible();
  await page.getByRole('button', { name: 'Flag a coach check-in' }).click();
  await expect(page.getByRole('button', { name: 'Complete check-in' })).toBeVisible();
  await page.getByRole('button', { name: 'Complete check-in' }).click();
  await expect(page.getByRole('button', { name: 'Flag a coach check-in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download my PDF report' })).toHaveCount(0);
});
