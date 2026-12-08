import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

test('coach phone home prioritizes daily work and keeps scope accessible in Hindi', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signInAs(page, 'Coach');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  const today = page.getByRole('heading', { name: 'Today', exact: true });
  await expect(today).toBeVisible();
  const actionHeading = page.locator('#home-actions');
  await expect(actionHeading).toBeVisible();
  expect((await today.boundingBox())!.y).toBeLessThan((await actionHeading.boundingBox())!.y);
  await page.getByRole('button', { name: /Switch position:/ }).click();
  await expect(page.getByRole('button', { pressed: true, name: /Coach/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'हि', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test('case filters survive reload and browser Back', async ({ page }) => {
  await signInAs(page, 'District sports officer');
  await page.goto('/alerts?state=closed&type=absence&mine=1&context=review');
  const state = page.getByRole('combobox').first();
  await expect(state).toHaveValue('closed');
  await state.selectOption('open');
  await expect(state).toHaveValue('open');
  await expect(page).toHaveURL(/context=review/);
  await page.goBack();
  await expect(state).toHaveValue('closed');
  await page.reload();
  await expect(state).toHaveValue('closed');
  await expect(page.getByRole('checkbox')).toBeChecked();
});

test('report deep links select the requested authorized tab', async ({ page }) => {
  await signInAs(page, 'District sports officer');
  await page.goto('/reports?tab=reports');
  await expect(page.getByRole('tab', { selected: true })).toHaveText('My reports');
  await page.reload();
  await expect(page.getByRole('tab', { selected: true })).toHaveText('My reports');
});

test('unfinished session navigation asks first and restores attendance without private notes', async ({ page }) => {
  await signInAs(page, 'Coach');
  const squadHref = (await page.getByRole('link', { name: /Squad/ }).first().getAttribute('href'))!;
  const squadId = squadHref.split('/').pop()!;
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const formUrl = `/training/sessions/new?squad=${squadId}&date=${date}&start=20:15&minutes=90`;
  await page.goto(formUrl);
  await page.getByRole('button', { name: 'Mark everyone present' }).click();
  await page.locator('textarea').first().fill('Private note must not enter recovery storage');
  await expect(page.getByText('Recovery draft saved in this tab')).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Leave this unfinished form?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(page.locator('textarea').first()).toHaveValue('Private note must not enter recovery storage');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'Leave form', exact: true }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto(formUrl);
  await page.getByRole('button', { name: 'Restore draft', exact: true }).click();
  await expect(page.getByText(/18 present · 0 away · 0 not marked/)).toBeVisible();
  await expect(page.locator('textarea').first()).toHaveValue('');
  const drafts = await page.evaluate(() => Object.entries(sessionStorage).filter(([key]) => key.startsWith('kp.web-draft.')));
  expect(JSON.stringify(drafts)).not.toContain('Private note');
});
