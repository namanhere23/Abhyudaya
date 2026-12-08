// Record the actual local web console. Accept only the isolated synthetic filming workspace.
import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import example from '../packages/db/seeds/demo/recording-athlete.json' with { type: 'json' };
import en from '../packages/i18n/locales/en.json' with { type: 'json' };

const baseURL = 'http://127.0.0.1:5286';
const output = fileURLToPath(new URL('../.data/recordings/', import.meta.url));
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const viewport = { width: 1440, height: 900 };
const mode = process.argv[2] ?? 'all';
const pause = (page, ms = 1800) => page.waitForTimeout(ms);
async function chapter(name, role, show) {
  const login = await browser.newContext({ baseURL, viewport });
  const signin = await login.newPage();
  signin.setDefaultTimeout(60000);
  await signin.goto('/sign-in');
  const personas = signin.getByRole('region', { name: 'Demo personas' });
  if (role === 'Coach') {
    await personas.getByRole('button', { name: /Show all .* people/ }).click();
    await personas.getByRole('searchbox').fill('Sunita Yadav');
    await personas
      .getByRole('button', { name: /Sunita Yadav.*Coach/ })
      .first()
      .click();
  } else {
    await personas
      .getByRole('button')
      .filter({ has: signin.getByText(role, { exact: true }) })
      .first()
      .click();
  }
  await expect(signin.getByRole('navigation').first()).toBeVisible({ timeout: 45000 });
  const storageState = await login.storageState();
  await login.close();
  const context = await browser.newContext({
    baseURL,
    viewport,
    storageState,
    recordVideo: { dir: output, size: viewport },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  const video = page.video();
  try {
    await show(page);
    await pause(page);
    await context.close();
    await video.saveAs(output + name + '.webm');
    console.log('Recorded ' + name);
  } finally {
    await context.close();
    await video.delete().catch(() => {});
  }
}
async function tour(page, paths) {
  for (const path of paths) {
    console.log('Filming ' + path);
    await page.goto(path);
    await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible({
      timeout: 30000,
    });
    if (new URL(page.url()).pathname !== path) throw new Error('Unexpected redirect while recording ' + path);
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await pause(page, 2200);
    await page.evaluate(() => window.scrollBy(0, 450));
    await pause(page, 1200);
  }
}
try {
  if (mode === 'all' || mode === 'features') {
    await chapter('01-camera-drills', 'Coach', async (page) => {
      await page.goto('/drills');
      await page.getByRole('button', { name: en.drills.sample }).click();
      await page.getByRole('button', { name: en.drills.apply }).click();
      const counted = page.getByRole('button', { name: /Try 2 · Counted/ });
      await counted.click();
      await pause(page);
      const instruction = page.getByRole('textbox', { name: en.drills.instruction });
      await instruction.fill(
        'Keep the same push-up. Change the hold at the bottom to two seconds. Keep the same elbow angles.',
      );
      const draft = page.waitForResponse(
        (r) => r.url().endsWith('/drills/draft') && r.request().method() === 'POST',
      );
      await page.getByRole('button', { name: en.drills.makeRule }).click();
      const proposal = await (await draft).json();
      if (proposal.status !== 'ready')
        throw new Error('The model requested clarification. Rehearse the instruction before recording.');
      await pause(page);
      await page.getByRole('button', { name: en.drills.apply }).click();
      await page.getByRole('button', { name: /Try 2 · Rule missed/ }).click();
      await pause(page);
      await page.getByRole('button', { name: /Try 3 · Counted/ }).click();
    });
    await chapter('02-living-handover', 'Coach', async (page) => {
      await page.goto('/athletes/' + example.id + '?tab=handover');
      await expect(page.getByText(example.worked, { exact: true }).first()).toBeVisible({ timeout: 30000 });
      await pause(page, 2800);
      await page.getByRole('checkbox', { name: en.handover.modelOption }).check();
      await page
        .getByRole('textbox', { name: en.handover.question })
        .fill('When should we remove the chalk marks, and what should I ask the athlete?');
      const answer = page.waitForResponse((r) => r.url().endsWith('/ask') && r.request().method() === 'POST');
      await page.getByRole('button', { name: en.handover.ask }).click();
      if ((await (await answer).json()).mode !== 'model')
        throw new Error(
          'The provider is unavailable. Recording stopped before labelling local matching as AI.',
        );
      const quote = page.locator('blockquote').filter({ hasText: example.checkNext }).first();
      await quote.scrollIntoViewIfNeeded();
      await pause(page, 3000);
      await quote.getByRole('link').click();
    });
  }
  if (mode === 'all' || mode === 'tour') {
    await chapter('03-coach-and-athletes', 'Coach', (p) =>
      tour(p, [
        '/',
        '/athletes',
        '/training',
        '/assessments',
        '/competitions',
        '/alerts',
        '/talent',
        '/coaching/me',
        '/achievements',
        '/strategy',
      ]),
    );
    await chapter('04-directorate', 'Directorate', (p) =>
      tour(p, [
        '/dashboard',
        '/facilities',
        '/data-quality',
        '/talent/selections',
        '/reports',
        '/strategy/scenarios',
      ]),
    );
    await chapter('05-family', 'Guardian', (p) => tour(p, ['/portal', '/notifications']));
  }
} finally {
  await browser.close();
}
