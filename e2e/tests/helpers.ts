import { expect, type Page } from '@playwright/test';

/** Role names as the persona list shows them (English UI). */
export type Persona =
  | 'Coach'
  | 'Institution head'
  | 'District sports officer'
  | 'Directorate'
  | 'MIS administrator'
  | 'Athlete'
  | 'Guardian';

/** Signs in as the first demo persona holding the role, through the sign-in page's persona list. */
export async function signInAs(page: Page, role: Persona) {
  await page.goto('/sign-in');
  const list = page.getByRole('region', { name: 'Demo personas' });
  await expect(list).toBeVisible();
  await list
    .getByRole('button')
    .filter({ has: page.getByText(role, { exact: true }) })
    .first()
    .click();
  await expect(page.getByRole('navigation').first()).toBeVisible();
}
