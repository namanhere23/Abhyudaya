import { expect, test, type Page } from '@playwright/test';
import { signInAs, type Persona } from './helpers';

/**
 * Responsive checks (P20-T02): on a phone, a tablet, a laptop and a desktop every key page fits the width
 * (no sideways scrolling of the page itself) and the navigation changes shape: a bottom bar on the
 * phone, the side rail from the tablet up.
 */
const VIEWPORTS = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'laptop', width: 1280, height: 800 },
  { name: 'desktop', width: 1440, height: 900 },
] as const;

const PAGES: Record<string, { persona: Persona; paths: string[] }> = {
  coach: {
    persona: 'Coach',
    paths: ['/', '/today', '/athletes', '/training', '/assessments', '/achievements', '/facilities'],
  },
  officer: {
    persona: 'District sports officer',
    paths: ['/dashboard', '/alerts', '/talent', '/data-quality', '/coaching'],
  },
  guardian: { persona: 'Guardian', paths: ['/portal'] },
  admin: { persona: 'MIS administrator', paths: ['/admin/master-data', '/admin/audit', '/admin/users'] },
};

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

test('sign-in keeps the sunrise inside its panel and demo personas fit on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/sign-in');
  const personas = page.getByRole('region', { name: 'Demo personas' });
  await expect(personas.getByRole('listitem').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const panel = page.getByRole('complementary');
  const panelBox = (await panel.boundingBox())!;
  const glowBox = (await panel.locator('circle[fill="url(#poster-sun)"]').boundingBox())!;
  expect(glowBox.x).toBeGreaterThan(panelBox.x);
  expect(glowBox.x + glowBox.width).toBeLessThan(panelBox.x + panelBox.width);

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(panel).toBeHidden();
  await expect(personas.getByRole('listitem').first()).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(1);
});

for (const [who, { persona, paths }] of Object.entries(PAGES)) {
  test(`${who}: pages fit every screen and the navigation adapts`, async ({ page }) => {
    test.setTimeout(180_000);
    await signInAs(page, persona);
    const problems: string[] = [];
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const path of paths) {
        await page.goto(path);
        await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        const extra = await overflow(page);
        if (extra > 1) problems.push(`${vp.name} ${path}: ${extra}px wider than the screen`);

        const nav = page.getByRole('navigation', { name: 'Main navigation' }).filter({ visible: true });
        await expect(nav).toHaveCount(1);
        const box = (await nav.boundingBox())!;
        if (vp.width < 768) {
          // Bottom bar across the full width.
          expect(box.y + box.height, `${vp.name} ${path}`).toBeGreaterThan(vp.height - 2);
          expect(box.width).toBeGreaterThan(vp.width - 2);
        } else {
          // Side rail on the left, as tall as the screen.
          expect(box.x, `${vp.name} ${path}`).toBeLessThan(1);
          expect(box.height).toBeGreaterThan(vp.height / 2);
        }
      }
    }
    expect(problems).toEqual([]);
  });
}
