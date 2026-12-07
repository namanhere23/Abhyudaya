import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

/** Story 3 (P20-T01): a coach reads an athlete's four metrics, the explanation, and sets a goal. */
test('athlete profile: four metrics, how a metric is calculated, and a new goal', async ({ page }) => {
  await signInAs(page, 'Coach');
  await page.goto('/athletes');
  const firstRow = page.getByRole('row').nth(1);
  await expect(firstRow).toBeVisible();
  await firstRow.click();
  await page.waitForURL(/\/athletes\/[0-9a-f-]{36}/);

  const metrics = page.getByRole('region', { name: 'Four performance metrics' });
  await expect(metrics).toBeVisible();
  for (const name of ['Speed', 'Strength / Power', 'Endurance', 'Agility / Mobility']) {
    await expect(metrics.getByRole('region', { name, exact: true })).toBeVisible();
  }

  await metrics
    .getByRole('region', { name: 'Speed', exact: true })
    .getByRole('button', { name: 'How is this calculated?' })
    .click();
  const why = page.getByRole('dialog', { name: 'How is this calculated?' });
  await expect(why.getByRole('columnheader', { name: 'Weight' })).toBeVisible();
  await expect(why.getByRole('columnheader', { name: 'Percentile' })).toBeVisible();
  await expect(why.getByRole('row')).not.toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(why).toBeHidden();

  await page.getByRole('tab', { name: 'Goals and roadmap' }).click();
  await page.getByRole('button', { name: 'Add goal' }).click();
  const goal = page.getByRole('dialog', { name: 'Add goal' });
  await goal.getByRole('combobox', { name: 'Test', exact: true }).selectOption({ label: '30 m sprint' });
  const text = `Run 30 m in under 4.6 seconds (${Date.now()})`;
  await goal.getByRole('textbox', { name: 'Goal', exact: true }).fill(text);
  await goal.getByRole('textbox', { name: 'Target value' }).fill('4.6');
  const inThreeMonths = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
  await goal.getByRole('textbox', { name: 'Target date' }).fill(inThreeMonths);
  await goal.getByRole('button', { name: 'Save goal' }).click();
  await expect(goal).toBeHidden();
  await expect(page.getByRole('region', { name: 'Goals' }).getByText(text).first()).toBeVisible();
});
