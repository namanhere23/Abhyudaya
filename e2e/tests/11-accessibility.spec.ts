import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signInAs, type Persona } from './helpers';

/**
 * Accessibility (P20-T03): an axe scan against WCAG 2.1 A/AA on the key pages of every role, and keyboard
 * use of the shell (skip link, focus visible, dialogs that trap and return focus, Escape to close).
 */
const PAGES: [Persona, string[]][] = [
  ['Coach', ['/', '/today', '/athletes', '/training', '/assessments', '/achievements']],
  ['District sports officer', ['/dashboard', '/alerts', '/talent', '/data-quality', '/coaching']],
  ['Guardian', ['/portal']],
  ['MIS administrator', ['/admin/master-data', '/admin/audit', '/admin/users']],
];

async function scan(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    // Charts are canvases with a text alternative and a "View as table" switch next to them.
    .exclude('canvas')
    .analyze();
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.length} × ${v.nodes[0]?.target.join(' ')} — ${v.help}`);
}

test('the sign-in page has no serious accessibility problems', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('region', { name: 'Demo personas' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
});

for (const [persona, paths] of PAGES) {
  test(`${persona}: key pages have no serious accessibility problems`, async ({ page }) => {
    test.setTimeout(180_000);
    await signInAs(page, persona);
    const found: string[] = [];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      for (const v of await scan(page)) found.push(`${path} ${v}`);
    }
    expect(found).toEqual([]);
  });
}

test('keyboard: skip link, visible focus, and a dialog that traps focus and closes on Escape', async ({
  page,
}) => {
  await signInAs(page, 'Coach');
  await page.goto('/athletes');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: /skip to (main )?content/i });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  // Focus is always visible: the focused element draws an outline or ring.
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return 'none';
    const s = getComputedStyle(el);
    return s.outlineStyle !== 'none' && s.outlineWidth !== '0px'
      ? 'outline'
      : s.boxShadow !== 'none'
        ? 'ring'
        : 'none';
  });
  expect(ring).not.toBe('none');

  // The athlete's metric explanation: a dialog opened from the keyboard keeps focus inside and returns it.
  await page.getByRole('row').nth(1).click();
  const why = page.getByRole('button', { name: 'How is this calculated?' }).first();
  await why.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'How is this calculated?' });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(why).toBeFocused();
});
