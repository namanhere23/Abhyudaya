import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

for (const kind of ['athletes', 'coaches'] as const) {
  test(
    'a scanned ' + kind + ' card returns to the correct journey after sign-in',
    async ({ page, browser, baseURL }) => {
      await signInAs(page, 'Coach');
      await page.goto('/' + kind);
      await page.getByRole('row').nth(1).click();
      await page.waitForURL(new RegExp('/' + kind + '/[0-9a-f-]{36}$'));
      const idPage = page.url();
      await expect(page.getByRole('tab', { name: 'ID card', exact: true })).toBeVisible();
      const name = await page.getByRole('heading', { level: 1 }).innerText();
      const card = page.waitForResponse((r) => r.url().endsWith('/card.svg') && r.ok());
      await page.getByRole('tab', { name: 'ID card', exact: true }).click();
      const svg = await (await card).text();
      const href = /<a href="([^"]+)">/.exec(svg)?.[1];
      expect(href).toBeTruthy();
      const target = new URL(href!);
      expect(target.origin).toBe(new URL(baseURL!).origin);
      expect(target.pathname).toBe('/');
      expect(target.hash).toMatch(/^#\/journey\/KP1%3A/);
      await expect(page.getByRole('link', { name: /open.*journey/i })).toHaveAttribute('href', href!);
      const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        const scan = await phone.newPage();
        await scan.goto(href!);
        await expect(scan).toHaveURL(/\/sign-in/);
        await scan
          .getByRole('region', { name: 'Demo personas' })
          .getByRole('button')
          .filter({ has: scan.getByText('Coach', { exact: true }) })
          .first()
          .click();
        await expect(scan).toHaveURL(new URL(idPage).origin + new URL(idPage).pathname + '?tab=journey');
        await expect(scan.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
        await expect(scan.getByRole('tab', { name: 'Journey', selected: true })).toBeVisible();
        await scan.getByRole('combobox', { name: 'Milestone type' }).selectOption('registry');
        await expect(
          scan
            .getByText(kind === 'athletes' ? 'Started enrolment' : 'Started squad assignment', {
              exact: true,
            })
            .first(),
        ).toBeVisible();
      } finally {
        await phone.close();
      }
    },
  );
}
