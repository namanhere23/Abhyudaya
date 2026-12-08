import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

test('an assigned coach opens a populated athlete tracker from the profile on a phone', async ({ page }) => {
  await signInAs(page, 'Coach');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/wearables');
  const athlete = page.getByRole('combobox', { name: 'Athlete', exact: true });
  await expect(athlete).toBeVisible();
  await page.goto('/athletes/' + (await athlete.inputValue()));
  await page.getByRole('tab', { name: 'Fitness tracker', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'How does sleep line up with resting heart rate?' }),
  ).toBeVisible();
  await expect(page.getByText('Below your typical sleep', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How did sleep change this week?' })).toBeVisible();
  await expect(athlete).toHaveCount(0);
  await page.getByLabel('Duration (minutes)').first().fill('45');
  await page.getByLabel('Planned effort (RPE)').first().fill('6');
  await expect(page.getByText(/270 AU/)).toBeVisible();
  await page.getByRole('button', { name: 'Flag a coach check-in' }).click();
  await page.getByRole('button', { name: 'Complete check-in' }).click();
  await expect(page.getByRole('button', { name: 'Download my PDF report' })).toHaveCount(0);
});
test('the athlete opens their own report and sharing controls from their portal', async ({ page }) => {
  await signInAs(page, 'Athlete');
  await page.goto('/portal');
  await page.getByText('Fitness tracker', { exact: true }).click();
  await expect(page.getByText('Below your typical sleep', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download my PDF report' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Athlete', exact: true })).toHaveCount(0);
});
