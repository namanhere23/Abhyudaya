import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

test('a guardian can follow a data request from the inbox back to the child’s request history', async ({
  page,
}) => {
  await signInAs(page, 'Guardian');
  await page.goto('/portal/requests');
  const card = page.getByRole('region', { name: 'Data requests' });
  await card.getByLabel('Details').fill('Please provide a copy of the assessment record.');
  const receipt = page.waitForResponse(
    (r) => r.url().endsWith('/privacy/requests') && r.request().method() === 'POST',
  );
  await card.getByRole('button', { name: 'Submit request' }).click();
  const response = await receipt;
  expect(response.status()).toBe(201);
  const { ref, athleteId } = await response.json();
  await page.goto('/notifications');
  await page.getByRole('link', { name: new RegExp(`Request ${ref} received`) }).click();
  await expect(page).toHaveURL(new RegExp(`/portal/requests\\?athlete=${athleteId}$`));
  await expect(card.getByText(ref, { exact: true })).toBeVisible();
});

/** Story 7 (P20-T01): a guardian reads the child's progress in Hindi and withdraws one consent purpose. */
test('guardian portal in Hindi, with a consent withdrawal that asks first', async ({ page }) => {
  await signInAs(page, 'Guardian');
  await page.goto('/portal');
  await expect(page.getByRole('heading', { name: "Your child's progress", level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'हि' }).first().click();
  await expect(page.getByRole('heading', { name: 'आपके बच्चे की प्रगति', level: 1 })).toBeVisible();
  const scores = page.getByRole('region', { name: 'आपके चार स्कोर' });
  await expect(scores).toBeVisible();
  await expect(scores.getByRole('region')).toHaveCount(4);
  // No English left in the status explanation or the score cards.
  await expect(scores).not.toContainText(/Developing|Strong|Excellent|points to/);

  const consent = page.getByRole('region', { name: 'सहमति' });
  const switches = consent.getByRole('switch', { checked: true });
  const before = await switches.count();
  expect(before).toBeGreaterThan(0);
  const target = switches.last();
  const purpose = (await target.getAttribute('aria-label')) ?? (await target.textContent()) ?? '';

  // Cancelling changes nothing.
  await target.click();
  let dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'रद्द करें' }).click();
  await expect(dialog).toBeHidden();
  await expect(switches).toHaveCount(before);

  await target.click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'वापस लें' }).click();
  await expect(dialog).toBeHidden();
  await expect(consent.getByRole('switch', { checked: true })).toHaveCount(before - 1);
  test.info().annotations.push({ type: 'withdrawn', description: purpose });
});
