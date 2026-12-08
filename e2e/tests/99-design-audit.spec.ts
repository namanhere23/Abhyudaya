// TEMPORARY design-audit crawler (not part of the suite): screenshots every nav route per persona at
// 1440 and 375 px and records measurable inconsistencies. Run with AUDIT_OUT=<dir>.
import { test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { signInAs, type Persona } from './helpers';

const OUT = process.env.AUDIT_OUT ?? '';
const PERSONAS: Persona[] = [
  'Coach',
  'Institution head',
  'District sports officer',
  'Directorate',
  'MIS administrator',
  'Athlete',
  'Guardian',
];

test.skip(!OUT, 'audit only');
test.setTimeout(900_000);

for (const persona of PERSONAS.filter((p) => !process.env.AUDIT_ONLY || process.env.AUDIT_ONLY.split(',').includes(p))) {
  test(`audit ${persona}`, async ({ page }) => {
    page.setDefaultNavigationTimeout(30_000);
    mkdirSync(OUT, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAs(page, persona);
    const hrefs = await page.$$eval('nav a[href^="/"]', (as) =>
      [...new Set(as.map((a) => a.getAttribute('href') ?? ''))].filter(Boolean),
    );
    // A couple of detail pages reached from lists, so profile / case screens are covered too.
    const extra: string[] = [];
    for (const list of ['/athletes', '/alerts']) {
      if (!hrefs.includes(list)) continue;
      await page.goto(list);
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
      const first = await page
        .locator(`main a[href^="${list}/"]`)
        .first()
        .getAttribute('href', { timeout: 5000 })
        .catch(() => null);
      if (first) extra.push(first);
    }
    const results: unknown[] = [];
    for (const href of [...hrefs, ...extra]) {
      for (const width of [1440, 375]) {
        await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
        await page.goto(href);
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
        await page.waitForTimeout(400);
        const slug = `${persona}-${href}`.replace(/[^a-z0-9]+/gi, '_');
        await page.screenshot({ path: join(OUT, `${slug}-${width}.png`), fullPage: true });
        const m = await page.evaluate(() => {
          const main = document.querySelector('main') ?? document.body;
          const els = [...main.querySelectorAll<HTMLElement>('*')];
          const fontSizes = new Set<string>();
          for (const el of els) if (el.childNodes.length && el.innerText?.trim()) fontSizes.add(getComputedStyle(el).fontSize);
          const btnSig = new Set<string>();
          let small = 0;
          const smallSamples: string[] = [];
          for (const b of main.querySelectorAll<HTMLElement>('button, a[href], [role="button"], input, select')) {
            const r = b.getBoundingClientRect();
            if (!r.width) continue;
            if (b.tagName === 'BUTTON') {
              const s = getComputedStyle(b);
              btnSig.add(`${Math.round(r.height)}|${s.backgroundColor}|${s.borderRadius}|${s.fontSize}`);
            }
            if (r.height < 44 || r.width < 24) {
              small++;
              if (smallSamples.length < 4) smallSamples.push(`${b.tagName}:${(b.innerText || b.getAttribute('aria-label') || '').slice(0, 30)}@${Math.round(r.height)}`);
            }
          }
          const headings = [...main.querySelectorAll('h1,h2,h3')].map(
            (h) => `${h.tagName}:${getComputedStyle(h).fontSize}/${getComputedStyle(h).fontWeight}`,
          );
          const tables = main.querySelectorAll('table').length;
          return {
            overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
            scrollWidth: document.documentElement.scrollWidth,
            fontSizes: [...fontSizes].sort(),
            buttonStyles: btnSig.size,
            smallTargets: small,
            smallSamples,
            headings: [...new Set(headings)],
            h1: main.querySelectorAll('h1').length,
            tables,
            emptyText: main.innerText.trim().length < 40,
          };
        });
        results.push({ persona, href, width, ...m });
      }
    }
    writeFileSync(join(OUT, `${persona.replace(/\W+/g, '_')}.json`), JSON.stringify(results, null, 1));
  });
}
