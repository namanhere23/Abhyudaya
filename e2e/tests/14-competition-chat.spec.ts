import { test, expect } from '@playwright/test';
import { signInAs } from './helpers';
test('a coach chats about five and ten medals and downloads the roadmap', async ({ page }) => {
  await signInAs(page, 'Coach');
  await page.goto('/strategy');
  const box = page.getByRole('textbox', { name: 'Message the competition coach' });
  await box.fill('How can my district win 5 medals in District athletics preparation meet?');
  await box.press('Enter');
  await expect(page.getByText(/up to 6 possible medal places/)).toBeVisible();
  await box.fill('Make it 10');
  await box.press('Enter');
  await expect(page.getByText(/4 beyond reach/)).toBeVisible();
  await page.getByRole('button', { name: 'Who should train with whom?' }).click();
  await expect(page.getByRole('heading', { name: 'Competition preparation roadmap' })).toHaveCount(3);
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download roadmap PDF' }).last().click();
  expect((await downloaded).suggestedFilename()).toContain('10.pdf');
});
test('an athlete opens a personal roadmap on a phone', async ({ page }) => {
  await signInAs(page, 'Athlete');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/strategy');
  await page.getByRole('button', { name: 'How can I win my competition?' }).click();
  await page.getByRole('button', { name: /District athletics preparation meet/ }).click();
  await expect(page.getByRole('heading', { name: 'My competition roadmap' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
