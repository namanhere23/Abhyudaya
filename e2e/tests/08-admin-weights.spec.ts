import { expect, test, type Page } from '@playwright/test';
import { signInAs } from './helpers';

type Row = { test: string; percentile: number; weight: number };

/** Records a 30 m sprint today for the first athlete of the institution's first squad; returns the name. */
async function sprintToday(page: Page): Promise<string> {
  await signInAs(page, 'Institution head');
  await page.goto('/assessments');
  await page.getByRole('button', { name: 'Plan a test day' }).click();
  const plan = page.getByRole('dialog', { name: 'Plan a test day' });
  await plan.getByLabel('Squad').selectOption({ index: 1 });
  await plan.getByLabel('Battery').selectOption({ label: 'Athletics battery (14+)' });
  await plan.getByRole('button', { name: 'Plan test day' }).click();
  await page.waitForURL(/\/assessments\/events\//);
  await page.getByRole('button', { name: 'Start test day' }).click();
  await page.getByLabel('Test', { exact: true }).selectOption({ label: '30 m sprint' });
  const first = page.getByRole('main').getByRole('listitem').getByRole('button').first();
  const name = ((await first.textContent()) ?? '').split(/UPA-/)[0]!.trim();
  await first.click();
  await page.getByLabel('Attempt 1').fill('4.62');
  await page.getByLabel('Attempt 2').fill('4.70');
  const recheck = page.getByRole('checkbox', { name: 'I re-checked this value and it is correct' });
  if (await recheck.isVisible()) await recheck.check();
  await page.getByRole('button', { name: 'Save and next' }).click();
  await expect(page.getByText(new RegExp(`Saved ${name}: 4\\.62`))).toBeVisible();
  return name;
}

/** The athlete's Speed score on the profile, and the tests and weights behind it. */
async function speed(page: Page, name: string): Promise<{ score: number; rows: Row[] }> {
  await page.goto('/athletes');
  await page.getByRole('row').filter({ hasText: name }).first().click();
  const card = page
    .getByRole('region', { name: 'Four performance metrics' })
    .getByRole('region', { name: 'Speed', exact: true });
  await expect(card).toBeVisible();
  const score = Number((await card.innerText()).match(/\n\s*(\d+(?:\.\d+)?)/)?.[1] ?? NaN);
  await card.getByRole('button', { name: 'How is this calculated?' }).click();
  const dialog = page.getByRole('dialog', { name: 'How is this calculated?' });
  const table = dialog.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Weight' }) });
  await expect(table.getByRole('row').nth(1)).toBeVisible();
  const rows: Row[] = [];
  for (const r of await table.getByRole('row').all()) {
    const cells = await r.getByRole('cell').allTextContents();
    if (cells.length) rows.push({ test: cells[0]!, percentile: Number(cells[2]), weight: Number(cells[3]) });
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  return { score, rows };
}

/** Story 8 (P20-T01): an administrator changes a metric weight; the athlete's score follows, with no code change. */
test('admin changes a metric weight and the athlete metric score changes', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const head = await (await browser.newContext()).newPage();
  const name = await sprintToday(head);
  await head.context().close();

  await signInAs(page, 'Coach');
  const before = await speed(page, name);
  expect(before.rows.some((r) => r.test === '30 m sprint')).toBe(true);

  const admin = await (await browser.newContext()).newPage();
  await signInAs(admin, 'MIS administrator');
  await admin.goto('/admin/master-data');
  const tables = admin.getByRole('combobox', { name: 'Master data' });
  await tables.selectOption({
    label: (await tables.getByRole('option', { name: /^Metric weights/ }).textContent())!,
  });
  await admin
    .getByRole('combobox', { name: 'Metric', exact: true })
    .selectOption({ label: 'speed · All sports' });
  const editor = admin.getByRole('table', { name: 'Metric weights' });
  await expect(editor.getByRole('row').nth(1)).toBeVisible();
  // Keep the 30 m sprint alone, with all the weight.
  for (let i = (await editor.getByRole('row').count()) - 1; i >= 1; i--) {
    const code = await editor.getByRole('row').nth(i).getByRole('textbox').first().inputValue();
    if (!/30/.test(code))
      await editor.getByRole('row').nth(i).getByRole('button', { name: 'Remove' }).click();
  }
  await expect(editor.getByRole('row')).toHaveCount(2);
  await editor.getByRole('row').nth(1).getByRole('textbox').nth(1).fill('1');
  await expect(admin.getByText('Total 1')).toBeVisible();
  await admin
    .getByRole('textbox', { name: 'Reason for the change' })
    .fill('Speed from the 30 m sprint alone (end-to-end test).');
  await admin.getByRole('button', { name: 'Save weights from today' }).click();
  await expect(admin.getByText(/Weights saved; they apply from/)).toBeVisible();

  // A newly accepted background run has its own id, even when older history fills the table.
  await admin.goto('/admin/analytics');
  const history = admin.getByRole('table');
  await expect(history.getByRole('row').nth(1)).toBeVisible();
  await expect(history.getByRole('row', { name: /full Running/ })).toHaveCount(0, { timeout: 180_000 });
  const response = admin.waitForResponse(
    (r) => r.url().endsWith('/admin/analytics/run') && r.request().method() === 'POST',
  );
  await admin.getByRole('button', { name: 'Run now' }).click();
  const accepted = await response;
  expect(accepted.status()).toBe(202);
  const { runId } = await accepted.json();
  expect(typeof runId).toBe('string');
  await expect(history.locator(`[data-run-id="${runId}"]`)).toContainText('Completed', { timeout: 180_000 });
  await admin.context().close();

  const after = await speed(page, name);
  // Today's sprint is scored with the new weights: Speed is now the sprint's percentile alone.
  const weighted = after.rows.filter((r) => r.weight > 0);
  expect(weighted).toEqual([expect.objectContaining({ test: '30 m sprint', weight: 1 })]);
  expect(Math.round(after.score)).toBe(Math.round(weighted[0]!.percentile));
  if (before.rows.filter((r) => r.weight > 0).length > 1) expect(after.score).not.toBe(before.score);
});
