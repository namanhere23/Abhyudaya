import { expect, test } from '@playwright/test';

const API = process.env.E2E_API_URL ?? 'http://localhost:4100/api/v1';

test('selection stress test approves real criteria, reviews evidence and exports a scenario', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const personas = (await (await request.get(`${API}/auth/demo/personas`)).json()) as {
    role: string;
    positionId: string;
  }[];
  const persona = personas.find((p) => p.role === 'directorate')!;
  const login = await request.post(`${API}/auth/demo/login`, { data: { positionId: persona.positionId } });
  expect(login.ok()).toBe(true);
  const tokens = (await login.json()) as { accessToken: string; refreshToken: string };
  const headers = { authorization: `Bearer ${tokens.accessToken}` };
  const lookups = (await (await request.get(`${API}/registry/lookups`, { headers })).json()) as {
    sports: { id: string; code: string }[];
  };
  const sport = lookups.sports.find((s) => s.code === 'ATHLETICS')!;
  const created = await request.post(`${API}/selections`, {
    headers,
    data: {
      name: 'Selection Stress Test demo',
      sportId: sport.id,
      ageMin: 14,
      ageMax: 16,
      intake: 3,
    },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const { id } = (await created.json()) as { id: string };
  const pool = await request.post(`${API}/selections/${id}/pool`, { headers });
  expect(pool.ok(), await pool.text()).toBe(true);
  expect((await pool.json()).candidates).toBeGreaterThan(0);
  const setup = (await (await request.get(`${API}/selections/${id}/stress-test`, { headers })).json()) as {
    catalog: unknown[];
  };
  if (!setup.catalog.length) {
    const admin = personas.find((p) => p.role === 'mis_admin')!;
    const adminLogin = await request.post(`${API}/auth/demo/login`, {
      data: { positionId: admin.positionId },
    });
    const adminTokens = (await adminLogin.json()) as { accessToken: string };
    const analytics = await request.post(`${API}/admin/analytics/run`, {
      headers: { authorization: `Bearer ${adminTokens.accessToken}` },
      data: { wait: true },
      timeout: 120_000,
    });
    expect(analytics.ok(), await analytics.text()).toBe(true);
  }
  // The test uses normal demo authentication; it never puts a token in logs or artifacts.
  await page.addInitScript((value) => localStorage.setItem('kp.session', JSON.stringify(value)), tokens);
  await page.goto(`/talent/selections/${id}`);
  await page.getByRole('button', { name: 'Stress Test', exact: true }).click();
  const review = page.getByRole('region', { name: 'Selection Stress Test', exact: true });
  await expect(review).toBeVisible();
  await review.getByLabel('Add a test to the scoring rules').selectOption('0');
  await review.getByRole('button', { name: 'Add test', exact: true }).click();
  await review.getByLabel('Required percentile (optional)', { exact: true }).fill('99');
  await review
    .getByLabel('Why these criteria and weights?')
    .fill('Synthetic demo: inspect a demanding published minimum');
  await review.getByRole('button', { name: 'Approve scoring rules' }).click();
  await expect(review.getByText('Approved scoring rules · version 1')).toBeVisible();
  await review.getByRole('button', { name: 'Challenge this shortlist', exact: true }).click();
  await expect(review.getByRole('heading', { name: '3. Explore a different weighting' })).toBeVisible({
    timeout: 60_000,
  });
  await review.getByRole('button', { name: 'Compare scenario', exact: true }).click();
  await expect(review.getByRole('columnheader', { name: 'Hypothetical score' })).toBeVisible();
  const download = page.waitForEvent('download');
  await review.getByRole('button', { name: 'Download masked review pack', exact: true }).click();
  const pack = await download;
  expect(pack.suggestedFilename()).toMatch(/selection-review.*\.json$/);
  for (const width of [1440, 768, 375]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  await test
    .info()
    .attach('selection-event-link', { body: Buffer.from(page.url()), contentType: 'text/plain' });
});
