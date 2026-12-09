import { test, expect, type Page } from '@playwright/test';
import { signInAs } from './helpers';

async function openTeaching(page: Page) {
  await signInAs(page, 'Coach');
  await page.goto('/drills');
  await page.getByRole('button', { name: 'Teach from a coach video' }).click();
}

test('a coach teaches a movement and can reopen it for a separate athlete recording', async ({ page }) => {
  await openTeaching(page);
  await page.getByRole('button', { name: 'Load sample movement' }).click();
  await page.getByLabel('Exercise name', { exact: true }).fill('Rehearsal movement');
  await page.getByRole('button', { name: 'Save exercise and check an athlete' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Rehearsal movement is saved' })).toBeVisible();
  const exerciseId = await page.getByLabel('Saved exercise', { exact: true }).inputValue();
  await page.reload();
  await page.getByRole('button', { name: 'Check an athlete video' }).click();
  await page.getByLabel('Saved exercise', { exact: true }).selectOption(exerciseId);
  const picker = page.getByRole('combobox', { name: 'Choose an athlete for recording' });
  await expect(picker.locator('option').nth(1)).toBeAttached();
  await picker.selectOption({ index: 1 });
  await expect(page.getByRole('button', { name: 'Choose athlete video' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Athlete’s attempt' }).getByRole('slider')).toHaveCount(0);
});

const coachFile = process.env.DRILL_COACH_VIDEO;
const athleteFile = process.env.DRILL_ATHLETE_VIDEO;
if (coachFile && athleteFile) {
  test('checks two independently uploaded exercise videos with the browser pose model', async ({ page }) => {
    test.setTimeout(480000);
    await openTeaching(page);
    const coach = page.getByRole('region', { name: 'Coach’s example' });
    await coach.locator('input[type=file]').setInputFiles(coachFile);
    await coach.getByRole('button', { name: 'Learn this movement' }).click();
    await expect(page.getByLabel('Exercise name', { exact: true })).toBeVisible({ timeout: 180000 });
    await page.getByLabel('Exercise name', { exact: true }).fill('Shoulder Press');
    const save = page.getByRole('button', { name: 'Save exercise and check an athlete' });
    await expect(save).toBeEnabled();
    console.log(await coach.getByText(/Example from/).innerText());
    await save.click();
    const exercise = page.getByLabel('Saved exercise', { exact: true });
    const saved = await exercise.inputValue();
    await page.reload();
    await page.getByRole('button', { name: 'Check an athlete video' }).click();
    await page.getByLabel('Saved exercise', { exact: true }).selectOption(saved);
    const picker = page.getByRole('combobox', { name: 'Choose an athlete for recording' });
    // Use an authorized demo athlete with active video consent, through the same UI as a coach.
    await expect(picker.locator('option').nth(1)).toBeAttached();
    const options = await picker.locator('option').allTextContents();
    for (let i = 1; i < options.length; i++) {
      await picker.selectOption({ index: i });
      const region = page.getByRole('region', { name: 'Athlete’s attempt' });
      await region.locator('input[type=file]').setInputFiles(athleteFile);
      await expect(
        region.getByRole('button', { name: 'Check this video' }).or(region.getByRole('alert')),
      ).toBeVisible();
      if (await region.getByRole('alert').count()) continue;
      await region.getByRole('button', { name: 'Check this video' }).click();
      await expect(region.getByText(/samples could be checked/)).toBeVisible({ timeout: 240000 });
      console.log(
        await region.getByText(/samples could be checked/).innerText(),
        await region.getByRole('listitem').allInnerTexts(),
      );
      await expect(region.getByRole('listitem').first()).toBeVisible();
      return;
    }
    throw Error('No available demo athlete had video access.');
  });
}
