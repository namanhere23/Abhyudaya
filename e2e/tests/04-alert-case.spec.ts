import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

/** Story 4 (P20-T01): an alert becomes a case, gets an intervention with a follow-up, and is resolved. */
test('alert to case: acknowledge, plan an intervention, mark it done and resolve', async ({ page }) => {
  await signInAs(page, 'District sports officer');
  await page.goto('/alerts');
  const open = page
    .getByRole('region', { name: 'Alerts' })
    .getByRole('link', { name: /Assessment overdue New/ });
  const link = open.first();
  const caseId = new URL((await link.getAttribute('href'))!, page.url()).pathname.split('/').at(-1);
  const [detail] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname.endsWith(`/cases/${caseId}`) && r.request().method() === 'GET',
    ),
    link.click(),
  ]);
  const { hasFollowUpResult } = await detail.json();
  expect(typeof hasFollowUpResult).toBe('boolean');
  const article = page.getByRole('article', { name: 'Assessment overdue' });
  await expect(article.getByRole('heading', { name: 'Why this was raised' })).toBeVisible();
  await expect(article.getByText(/the limit is \d+/)).toBeVisible();
  const steps = article.getByRole('group', { name: 'Step' });

  await steps.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(article.getByText('Acknowledged', { exact: true })).toBeVisible();

  await steps.getByRole('button', { name: 'Plan a support step' }).click();
  const plan = page.getByRole('dialog', { name: 'Plan a support step' });
  await plan.getByLabel('What will be done').selectOption({ label: 'Extra coaching' });
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  await plan.getByLabel('Do it by').fill(day(7));
  await plan.getByLabel('Follow-up assessment on').fill(day(21));
  await plan.getByLabel('Notes').fill('Two extra sessions a week, then a re-test.');
  await plan.getByRole('button', { name: 'Save' }).click();
  await expect(plan).toBeHidden();
  const timeline = article.getByRole('list').last();
  await expect(timeline.getByRole('listitem').filter({ hasText: /planned · Extra coaching/ })).toBeVisible();
  await expect(timeline.getByText('Moved to Action planned')).toBeVisible();

  await article.getByRole('button', { name: 'Mark done' }).click();
  const done = page.getByRole('dialog');
  if (await done.isVisible().catch(() => false))
    await done
      .getByRole('button', { name: /Save|Mark done|Confirm/ })
      .last()
      .click();
  await expect(article.getByRole('button', { name: 'Mark done' })).toBeHidden();

  await steps.getByRole('button', { name: 'Resolve' }).click();
  const resolve = page.getByRole('dialog', { name: 'Resolve this case' });
  // Other stories may already have recorded a qualifying assessment for this athlete.
  const recovered = resolve.getByRole('option', { name: 'Recovered' });
  if (hasFollowUpResult) await expect(recovered).toBeEnabled();
  else await expect(recovered).toBeDisabled();
  await resolve.getByLabel('Outcome').selectOption({ label: 'Improved' });
  await resolve.getByRole('button', { name: 'Resolve' }).click();
  await expect(resolve).toBeHidden();
  await expect(article.getByText('Resolved', { exact: true })).toBeVisible();
});
