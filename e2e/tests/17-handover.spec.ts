import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

test('a coach saves, shares, reopens and questions a handover from the athlete profile', async ({ page }) => {
  test.setTimeout(150000);
  await signInAs(page, 'Coach');
  await page.goto('/athletes?consent=core');
  const row = page.getByRole('row').nth(1);
  await expect(row).toBeVisible();
  await row.click();
  await page.waitForURL(/\/athletes\/[0-9a-f-]{36}/);
  await page.getByRole('tab', { name: 'Living Handover' }).click();
  await page.getByRole('button', { name: 'Write a handover' }).click();
  const next = 'Check the starting signal before Friday’s session.';
  await page.getByRole('textbox', { name: 'What helped' }).fill('Counting three steps together helped.');
  await page.getByRole('textbox', { name: 'What to check next' }).fill(next);
  await page.getByRole('button', { name: 'Save private draft' }).click();
  await expect(page.getByText('Draft saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Approve and share' }).click();
  await expect(page.getByText('Handover shared', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'What should I check before the next session?' }).click();
  await expect(page.locator('blockquote').filter({ hasText: next })).toBeVisible();
  const source = page.getByRole('link', { name: /Show source.*What to check next/ });
  await source.click();
  await expect(page).toHaveURL(/#source-.*checkNext$/);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
