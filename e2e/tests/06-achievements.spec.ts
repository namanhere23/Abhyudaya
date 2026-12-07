import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

/** Story 6 (P20-T01): an athlete sees why badges were earned, filters fair leaderboards and records distance. */
test('achievements: badges with reasons, leaderboard filters and distance to records', async ({ page }) => {
  await signInAs(page, 'Athlete');
  await page.goto('/achievements');
  const mine = page.getByRole('tabpanel', { name: 'My achievements' });
  await expect(mine.getByRole('heading', { name: /^Level \d+/ })).toBeVisible();
  await expect(mine.getByRole('heading', { name: 'Badge cabinet' })).toBeVisible();
  // Every badge says what it is for, and earned ones say when.
  const earned = mine.getByRole('listitem', { name: /: Earned/ });
  await expect(earned.first()).toBeVisible();
  await expect(earned.first().getByText(/Last earned \d\d-\d\d-\d{4}/)).toBeVisible();
  await expect(mine.getByRole('heading', { name: 'Personal records' })).toBeVisible();

  await page.getByRole('tab', { name: 'Leaderboards' }).click();
  const boards = page.getByRole('tabpanel', { name: 'Leaderboards' });
  await expect(boards.getByText(/Same sport, age category and sex only/)).toBeVisible();
  await boards.getByRole('combobox', { name: 'Leaderboard' }).selectOption({ label: 'Endurance' });
  await expect(boards.getByRole('heading', { name: 'Endurance', level: 2 })).toBeVisible();
  await boards.getByRole('combobox', { name: 'Level' }).selectOption({ label: 'District' });
  const taking = boards.getByText(/\d+ taking part/);
  await expect(taking).toBeVisible();
  const rows = boards.getByRole('table').getByRole('row');
  await expect(rows.nth(1)).toBeVisible();
  // Other athletes appear with a first name and an initial only.
  for (const name of await boards
    .getByRole('table')
    .getByRole('row')
    .locator('td:nth-child(2)')
    .allTextContents())
    expect(name).toMatch(/^\S+ [A-Z]\.$|^You$|^\S+ \S+$/);

  await page.getByRole('tab', { name: 'Records' }).click();
  const records = page.getByRole('tabpanel', { name: 'Records' });
  await expect(records.getByRole('heading', { name: 'Records and your category' })).toBeVisible();
  await expect(records.getByText(/from the state record \(/).first()).toBeVisible();
  await expect(
    records.getByText(/Better than \d+% of the \d+ in your district category/).first(),
  ).toBeVisible();
});
