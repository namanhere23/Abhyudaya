import { expect, test } from '@playwright/test';
import { signInAs } from './helpers';

test('coach dictates, corrects and saves a session after reviewing the draft', async ({ page }) => {
  // Only the browser speech service is simulated. The roster, parsing, saving and reload use the API.
  await page.addInitScript(() => {
    class SpeechInput {
      onstart?: () => void;
      onresult?: (event: { results: { transcript: string }[][] }) => void;
      onend?: () => void;
      start() {
        this.onstart?.();
        this.onresult?.({ results: [[{ transcript: '80 minute' }]] });
      }
      stop() {
        this.onresult?.({ results: [[{ transcript: '80 minute technical sab present the' }]] });
        this.onend?.();
      }
      abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: SpeechInput });
  });
  await signInAs(page, 'Coach');
  await page.goto('/today');
  const squadHref = await page.getByRole('link', { name: /Squad/ }).first().getAttribute('href');
  await page.goto(`/training/sessions/new?squad=${squadHref!.split('/').pop()}&start=13:47`);
  const saves: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().includes('/training/sessions/')) saves.push(r.url());
  });
  const transcript = page.getByLabel('What was said');
  await transcript.fill('Aaj');
  await page.getByLabel('Spoken language').selectOption('hi-IN');
  await page.getByRole('button', { name: 'Start speaking' }).click();
  await expect(transcript).toHaveValue('Aaj 80 minute');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(transcript).toHaveValue('Aaj 80 minute technical sab present the');
  await transcript.fill((await transcript.inputValue()) + ' RPE 7');
  await page.getByRole('button', { name: 'Fill the form' }).click();
  await expect(page.getByText('Minutes: 80', { exact: true })).toBeVisible();
  await expect(page.getByLabel(/^Minutes/)).toHaveValue('80');
  await expect(page.getByRole('button', { name: 'Present', exact: true }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Save session' })).toBeDisabled();
  await page.getByRole('button', { name: 'Use 13:47', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Technical', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(saves).toHaveLength(0);
  await page.getByLabel(/^Minutes/).fill('85');
  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(page).toHaveURL(/\/training\/sessions\/[0-9a-f-]+$/);
  expect(saves).toHaveLength(1);
  await page.reload();
  await expect(page.getByLabel(/^Minutes/)).toHaveValue('85');
  await expect(page.getByRole('button', { name: 'Technical', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

/** Story 1 (P20-T01, T06): a coach logs today's session with three absences, then one more offline. */
test('coach logs a session with absences, and a second one offline that syncs on reconnect', async ({
  page,
  context,
}) => {
  await signInAs(page, 'Coach');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Today' })
    .click();
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  // Today lists the coach's squads; the session form opens for the first one.
  const squadHref = (await page.getByRole('link', { name: /Squad/ }).first().getAttribute('href'))!;
  const squadId = squadHref.split('/').pop()!;
  const isoToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const formUrl = `/training/sessions/new?squad=${squadId}&date=${isoToday}&start=06:00&minutes=120`;
  await page.goto(formUrl);
  await expect(page.getByRole('heading', { name: 'Log a session' })).toBeVisible();

  await page.getByRole('button', { name: 'Mark everyone present' }).click();
  const people = page
    .getByRole('main')
    .getByRole('group')
    .filter({ has: page.getByRole('button', { name: 'Absent' }) });
  for (const i of [0, 1, 2]) await people.nth(i).getByRole('button', { name: 'Absent' }).click();
  await expect(page.getByText(/15 present · 3 away · 0 not marked/)).toBeVisible();
  await page.getByRole('group', { name: 'Session type' }).getByRole('button', { name: 'Technical' }).click();
  await page.getByRole('radio', { name: '6 – Hard' }).check();
  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(page.getByText('Session saved')).toBeVisible();

  await page.goto('/training');
  const today = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' })
    .format(new Date())
    .replace(/\//g, '-');
  await expect(
    page.getByRole('row').filter({ hasText: today }).filter({ hasText: '15 / 18' }).first(),
  ).toBeVisible();
  const afternoonLinks = () =>
    page
      .getByRole('row')
      .filter({ hasText: `${today} 16:30` })
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  const earlierSessions = new Set(await afternoonLinks());

  // Offline: an afternoon session for the same squad still saves, on this device, and the banner counts it.
  await page.goto(formUrl.replace(/start=[^&]*/, 'start=16:30'));
  await expect(page.getByRole('heading', { name: 'Log a session' })).toBeVisible();
  await page.getByRole('button', { name: 'Mark everyone present' }).click();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(
    page.getByText('Saved on this device. It will be sent when you are back online.'),
  ).toBeVisible();
  await expect(page.getByText('Offline: 1 changes will sync')).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText('Offline: 1 changes will sync')).toBeHidden({ timeout: 30_000 });
  await page.goto('/training');
  await expect
    .poll(async () => (await afternoonLinks()).filter((href) => href && !earlierSessions.has(href)).length)
    .toBe(1);
});
