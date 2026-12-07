import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

test('the demo signs in a coach and shows the home page', async ({ page }) => {
  await signInAs(page, 'Coach');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
