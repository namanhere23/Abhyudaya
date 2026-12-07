import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

/** Story 2 (P20-T01): an institution head runs a test day from planning to submission. */
test('test day: plan, start, enter results with instant feedback, review and submit', async ({ page }) => {
  await signInAs(page, 'Institution head');
  await page.goto('/assessments');
  await page.getByRole('button', { name: 'Plan a test day' }).click();
  const plan = page.getByRole('dialog', { name: 'Plan a test day' });
  await plan.getByLabel('Squad').selectOption({ index: 1 });
  await plan.getByLabel('Battery').selectOption({ label: 'Athletics battery (14+)' });
  await plan.getByRole('button', { name: 'Plan test day' }).click();
  await page.waitForURL(/\/assessments\/events\//);
  await expect(page.getByRole('main').getByText('Planned', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Start test day' }).click();
  await expect(page.getByText('Test day started')).toBeVisible();
  await page.getByLabel('Test', { exact: true }).selectOption({ label: '30 m sprint' });

  // Find the first athlete by typing part of the ID card number, as a scanner would.
  const first = page.getByRole('main').getByRole('listitem').getByRole('button').first();
  const [name, humanId] = ((await first.textContent()) ?? '').split(/(UPA-[\d-]+)/);
  await page.getByLabel('Find by ID or name').fill(humanId!);
  await page
    .getByRole('main')
    .getByRole('button', { name: new RegExp(humanId!) })
    .click();
  await expect(page.getByRole('heading', { name: name!.trim(), level: 2 })).toBeVisible();

  await page.getByLabel('Attempt 1').fill('4.91');
  await page.getByLabel('Attempt 2').fill('4.85');
  // Lower is better and the best attempt counts: the station says which value will be kept.
  await expect(page.getByText(/Counts: 4\.85 s/)).toBeVisible();
  // Instant feedback: the plausible range and the percentile for age and sex.
  await expect(page.getByText(/Expected 3\.60–8\.50 s/)).toBeVisible();
  await expect(page.getByText(/percentile for age and sex/)).toBeVisible();
  const save = page.getByRole('button', { name: 'Save and next' });
  const recheck = page.getByRole('checkbox', { name: 'I re-checked this value and it is correct' });
  if (await recheck.isVisible()) {
    // A big change since last time must be re-checked before it can be saved.
    await expect(save).toBeDisabled();
    await recheck.check();
  }
  await save.click();
  await expect(page.getByText(new RegExp(`Saved ${name!.trim()}: 4\\.85`))).toBeVisible();
  await expect(page.getByText('1 of 18 done')).toBeVisible();

  // The next athlete is absent today.
  await page.getByLabel('Status').selectOption({ label: 'Absent' });
  await page.getByRole('button', { name: 'Save and next' }).click();
  await expect(page.getByText(/Saved .*: Absent/)).toBeVisible();

  await page.getByRole('tab', { name: 'Review' }).click();
  const row = page.getByRole('row', { name: new RegExp(humanId!) });
  await expect(row.getByRole('cell', { name: /4\.85/ })).toBeVisible();

  let asked = '';
  page.once('dialog', (d) => {
    asked = d.message();
    void d.accept();
  });
  await page.getByRole('button', { name: 'Submit results' }).click();
  await expect(page.getByText('Test day submitted')).toBeVisible();
  expect(asked).toContain('Submit this test day?');
  await expect(page.getByText('Submitted', { exact: true }).first()).toBeVisible();
});
