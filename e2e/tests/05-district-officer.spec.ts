import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

/**
 * Story 5 (P20-T01): a coach shares this quarter's review early; the district officer then drills down the
 * dashboard, decides a data-quality issue, reads the talent watchlist and the coach review.
 */
test('district officer: dashboard drill-down, data quality, talent watchlist and coach review', async ({
  page,
  browser,
}) => {
  // The coach's review stays private during the notes window unless the coach shares it.
  const coachContext = await browser.newContext();
  const coachPage = await coachContext.newPage();
  await signInAs(coachPage, 'Coach');
  await coachPage.goto('/coaching/me');
  await expect(coachPage.getByRole('heading', { name: 'My development', level: 1 })).toBeVisible();
  const coachId = (await coachPage
    .getByRole('main')
    .getByText(/UPC-[\d-]+/)
    .first()
    .textContent())!.match(/UPC-[\d-]+/)![0];
  const share = coachPage.getByRole('button', { name: 'Share now' });
  if (await share.isVisible()) {
    await share.click();
    await expect(share).toBeHidden();
  }
  await coachContext.close();

  await signInAs(page, 'District sports officer');
  await page.goto('/dashboard');
  const figures = page.getByRole('list', { name: 'Key figures' });
  await expect(figures.getByText('Active athletes')).toBeVisible();
  const institutions = page.getByRole('table', { name: 'Institutions' });
  const first = institutions.getByRole('link').first();
  const institution = (await first.textContent())!.trim();
  await first.click();
  await expect(page).toHaveURL(/level=institution/);
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText(institution);
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Barabanki');

  // Data-quality workbench: decide an open issue with a note.
  await page.goto('/data-quality');
  const act = page.getByRole('button', { name: 'Act on issue' });
  await expect(
    page.getByText(/^\d+ issues?$/).or(page.getByRole('heading', { name: 'No issues match these filters.' })),
  ).toBeVisible();
  const before = await act.count();
  if (before === 0) {
    // Only when re-running against a database where an earlier run already decided the demo's issue.
    test.info().annotations.push({ type: 'note', description: 'no open data-quality issue left to decide' });
  } else {
    await act.first().click();
    const dialog = page.getByRole('dialog', { name: 'Act on issue' });
    await dialog.getByRole('radio', { name: /Value is genuine/ }).check();
    await dialog
      .getByRole('textbox', { name: 'Note' })
      .fill('Checked the score sheets; the values were read correctly.');
    await dialog.getByRole('button', { name: 'Record' }).click();
    await expect(dialog).toBeHidden();
    await expect(act).toHaveCount(before - 1);
  }
  await page.getByRole('tab', { name: 'Verification' }).click();
  await expect(page.getByText(/Results waiting in your scope: \d+/)).toBeVisible();

  // Talent watchlist: a screening aid with an uncertainty band on every signal.
  await page.goto('/talent');
  await expect(page.getByRole('note')).toContainText('A screening aid, not a selection decision');
  const list = page.getByRole('table', { name: 'Talent watchlist' });
  await expect(list.getByRole('row').nth(1)).toBeVisible();
  await expect(list.getByRole('img', { name: /range \d/ }).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Who is on the list' })).toBeVisible();

  // Coach review: the funnel plot, never a ranked list, includes the coach who shared.
  await page.goto('/coaching');
  await expect(page.getByRole('heading', { name: 'Coach development', level: 1 })).toBeVisible();
  const funnel = page.getByRole('region', { name: 'Coaches against expected progress' });
  await funnel.getByRole('button', { name: 'View as table' }).click();
  await expect(funnel.getByRole('row')).not.toHaveCount(1);
  await page.getByRole('main').getByRole('listitem').getByRole('link').first().click();
  await expect(page).toHaveURL(/\/coaches\/[0-9a-f-]{36}\/development/);
  await expect(page.getByRole('main').getByText(coachId).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Period ending/ }).first()).toBeVisible();
});
