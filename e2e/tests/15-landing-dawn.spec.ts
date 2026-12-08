import { expect, test } from '@playwright/test';

test('the district chapter link opens the motion-free Uttar Pradesh map', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/welcome#chapter-districts');
  const chapter = page.getByRole('article', { name: '75 districts. One live picture.' });
  await expect(chapter).toBeInViewport({ ratio: 0.85 });
  await expect(chapter.locator('svg use')).toHaveCount(75);
  const map = (await chapter.locator('svg').boundingBox())!;
  const heading = (await chapter.getByRole('heading').boundingBox())!;
  expect(map.y + map.height).toBeLessThan(heading.y);
});

test('the last story chapter blends into dawn on a reduced-motion phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/welcome');
  const dawn = page.locator('.landing-dawn');
  await dawn.evaluate(async (el) => {
    await document.fonts.ready;
    el.scrollIntoView({ block: 'center' });
  });
  await expect(dawn).toBeInViewport();

  // A screenshot catches a discontinuity in any layer, including the poster and the chapter scrim.
  const frame = await page.screenshot({ scale: 'css' });
  const maxColorStep = await dawn.evaluate(async (el, png) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + png;
    await image.decode();
    const strip = document.createElement('canvas');
    strip.width = document.documentElement.clientWidth;
    strip.height = 2;
    const ctx = strip.getContext('2d')!;
    const boundary = Math.round(el.getBoundingClientRect().top);
    ctx.drawImage(image, 0, boundary - 1, strip.width, 2, 0, 0, strip.width, 2);
    const above = ctx.getImageData(0, 0, strip.width, 1).data;
    const below = ctx.getImageData(0, 1, strip.width, 1).data;
    return above.reduce((max, value, i) => Math.max(max, Math.abs(value - below[i]!)), 0);
  }, frame.toString('base64'));

  // Allow small rounding differences across browser renderers without tying the test to a palette.
  expect(maxColorStep).toBeLessThanOrEqual(4);
});
