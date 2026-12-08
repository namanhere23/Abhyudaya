/**
 * Visual QA for the mobile redesign (APP_REDESIGN.md §3, phase 6). Drives the Expo **web** build with
 * Playwright through the first launch, SMS sign-in (demo code), PIN and every tab, and saves screenshots
 * per variant. Needs the API (demo mode) on :4000 and `expo start --web` on :8081.
 *
 *   node apps/mobile/scripts/qa-shots.mjs <outDir> [variant ...]
 *
 * Variants: small (360x740), large (412x915), tablet (800x1280), dark, hindi, large-text (200%: QA only,
 * via the EXPO_PUBLIC_QA_FONT_SCALE build of the app), offline.
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(new URL('../../../e2e/package.json', import.meta.url));
const { chromium } = require('@playwright/test');

const BASE = process.env.APP_URL ?? 'http://localhost:8081';
const COACH_PHONE = process.env.QA_PHONE ?? '9000000001';
const PIN = '2580';
const out = process.argv[2] ?? 'qa-shots';
const wanted = process.argv.slice(3);

const VARIANTS = {
  small: { viewport: { width: 360, height: 740 } },
  large: { viewport: { width: 412, height: 915 } },
  tablet: { viewport: { width: 800, height: 1280 } },
  dark: { viewport: { width: 390, height: 844 }, colorScheme: 'dark' },
  'large-text': { viewport: { width: 390, height: 844 } },
  hindi: { viewport: { width: 390, height: 844 }, language: 'hi' },
  offline: { viewport: { width: 390, height: 844 }, offline: true },
};

async function shot(page, dir, name) {
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(dir, `${name}.png`) });
  console.log(`  ${name}`);
}

async function tap(page, name) {
  await page.getByRole('button', { name, exact: true }).first().click();
}

let current = null;
async function run(variant, cfg) {
  const dir = join(out, variant);
  mkdirSync(dir, { recursive: true });
  console.log(variant);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: cfg.viewport,
    deviceScaleFactor: 2,
    colorScheme: cfg.colorScheme ?? 'light',
    hasTouch: true,
    isMobile: cfg.viewport.width < 600,
    locale: cfg.language === 'hi' ? 'hi-IN' : 'en-IN',
  });
  if (cfg.language) {
    await ctx.addInitScript((lang) => {
      if (!localStorage.getItem('kp.prefs'))
        localStorage.setItem('kp.prefs', JSON.stringify({ language: lang, outdoor: false }));
    }, cfg.language);
  }
  const page = await ctx.newPage();
  current = { page, dir };
  page.setDefaultTimeout(15_000);
  const hi = cfg.language === 'hi';
  const L = (en, hiText) => (hi ? hiText : en);

  await page.goto(BASE, { timeout: 180_000 });
  await page.getByRole('button').first().waitFor({ timeout: 180_000 });
  await page.waitForTimeout(900);
  await shot(page, dir, '01-launch-dawn-early');
  await page.waitForTimeout(2600);
  await shot(page, dir, '02-launch-dawn');
  for (let i = 0; i < 3; i++) {
    await tap(page, L('Next', 'आगे'));
    await page.waitForTimeout(700);
    await shot(page, dir, `03-onboarding-${i + 2}`);
  }
  await tap(page, L('Continue to sign in', 'साइन इन पर जाएँ'));
  await page.waitForTimeout(800);
  await shot(page, dir, '04-sign-in');

  await page.getByLabel(L('Mobile number', 'मोबाइल नंबर')).first().fill(COACH_PHONE);
  await tap(page, L('Send OTP', 'ओटीपी भेजें'));
  const demo = page.getByText(/\b\d{6}\b/).first();
  await demo.waitFor({ timeout: 20_000 });
  const code = (await demo.textContent()).match(/\d{6}/)[0];
  await shot(page, dir, '05-sign-in-code');
  await page.getByLabel(L('6-digit code', '6 अंकों का कोड')).first().fill(code);
  await tap(page, L('Verify and sign in', 'पुष्टि करें और साइन इन करें'));

  await page.waitForTimeout(2500);
  await shot(page, dir, '06-pin-create');
  for (const pass of [0, 1]) {
    for (const d of PIN) await page.getByRole('button', { name: d, exact: true }).click();
    if (pass === 0) await shot(page, dir, '06b-pin-filled');
    await page
      .getByRole('button')
      .filter({ hasText: pass ? L('Save PIN', 'पिन सहेजें') : L('Continue', 'आगे बढ़ें') })
      .last()
      .click();
    await page.waitForTimeout(600);
  }
  await page.waitForTimeout(4000);
  if (cfg.offline) await ctx.setOffline(true);
  await shot(page, dir, '07-today');
  await page.waitForTimeout(1500);
  await shot(page, dir, '07b-today-settled');

  const tabs = [
    ['08-alerts', L('Alerts', 'अलर्ट')],
    ['09-athletes', L('Athletes', 'खिलाड़ी')],
    ['10-tests', L('Tests', 'टेस्ट')],
    ['11-more', L('More', 'और')],
  ];
  for (const [name, label] of tabs) {
    await page
      .getByRole('tab', { name: new RegExp(label) })
      .first()
      .click()
      .catch(async () => {
        await page.getByText(label, { exact: true }).last().click();
      });
    await page.waitForTimeout(1200);
    await shot(page, dir, name);
  }

  await page
    .getByRole('tab', { name: new RegExp(L('Athletes', 'खिलाड़ी')) })
    .first()
    .click()
    .catch(() => undefined);
  await page.waitForTimeout(800);
  const firstAthlete = page.locator('[role=button]').filter({ hasText: /UPA-/ }).first();
  if (await firstAthlete.count()) {
    await firstAthlete.click();
    await page.waitForTimeout(1500);
    await shot(page, dir, '12-athlete');
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(600);
    await shot(page, dir, '12b-athlete-scrolled');
    await page.goBack().catch(() => undefined);
  }
  await browser.close();
}

const list = wanted.length ? wanted : Object.keys(VARIANTS);
for (const v of list) {
  try {
    await run(v, VARIANTS[v]);
  } catch (err) {
    await current?.page.screenshot({ path: join(current.dir, 'zz-failure.png') }).catch(() => undefined);
    console.error(`${v} failed: ${err.message.split('\n')[0]}`);
  }
}
