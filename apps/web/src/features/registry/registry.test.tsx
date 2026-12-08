import { beforeEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18n, setLanguage } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const SQUAD = {
  id: '0190a000-0000-7000-8000-0000000000a1',
  name: 'U14 Morning',
  institutionId: '0190a000-0000-7000-8000-0000000000b1',
  institutionName: 'Sports Hostel Lucknow',
  sportId: '0190a000-0000-7000-8000-0000000000c1',
  sportName: 'Athletics',
  sportNameHi: 'एथलेटिक्स',
  ageBand: 'U14',
  active: true,
  athleteCount: 12,
  coachNames: [],
};
const LOOKUPS = {
  sports: [
    { id: SQUAD.sportId, code: 'ATHLETICS', name: 'Athletics', nameHi: 'एथलेटिक्स', category: 'individual' },
  ],
  divisions: [],
  districts: [
    {
      id: '0190a000-0000-7000-8000-0000000000d1',
      name: 'Lucknow',
      nameHi: 'लखनऊ',
      lgdCode: '162',
      divisionId: 'x',
    },
  ],
  blocks: [],
  facilityTypes: [],
  reasonCodes: { duplicate_override: [{ code: 'twins', labelEn: 'Twins', labelHi: 'जुड़वाँ' }] },
  consentNotice: { version: '2026-v1', titleEn: 'Notice', titleHi: 'सूचना', bodyEn: 'Body', bodyHi: 'विवरण' },
  institutionTypes: [],
  employmentTypes: [],
  facilityConditions: [],
  consentPurposes: ['development_monitoring', 'video'],
  consentMethods: [],
};
const ATHLETE = {
  id: '0190a000-0000-7000-8000-0000000000e1',
  humanId: 'UPA-26-000123-4',
  nameEn: 'Pooja Yadav',
  nameHi: 'पूजा यादव',
  dateOfBirth: '2012-05-01',
  sex: 'F',
  status: 'active',
  consentStatus: 'none',
  institutionId: SQUAD.institutionId,
  institutionName: SQUAD.institutionName,
  sportId: SQUAD.sportId,
  sportName: 'Athletics',
  sportNameHi: 'एथलेटिक्स',
  squadName: 'U14 Morning',
};

function server(extra: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({
        status: 200,
        body: meFor('institution_head', {
          'athletes.view': 'inst',
          'athletes.manage': 'inst',
          'consent.manage': 'inst',
        }),
      }),
      'GET /registry/lookups': () => ({ status: 200, body: LOOKUPS }),
      'GET /squads': () => ({ status: 200, body: [SQUAD] }),
      ...extra,
    },
    { signedIn: true },
  );
}

describe('athlete list', () => {
  it('shows athletes and sends URL filters to the API', async () => {
    const seen: URLSearchParams[] = [];
    const api = server({
      'GET /athletes': (_b, url) => {
        seen.push(url.searchParams);
        return { status: 200, body: { items: [ATHLETE], total: 1, nextCursor: null } };
      },
    });
    renderApp(api.client, '/athletes?sex=F&consent=none');
    expect(await screen.findByText('Pooja Yadav')).toBeInTheDocument();
    expect(screen.getByText('UPA-26-000123-4')).toBeInTheDocument();
    expect(seen[0]?.get('sex')).toBe('F');
    expect(seen[0]?.get('consent')).toBe('none');
    expect(screen.getAllByText('No consent yet').length).toBeGreaterThan(0);
  });

  it('shows Hindi names in Hindi', async () => {
    await setLanguage('hi');
    const api = server({
      'GET /athletes': () => ({ status: 200, body: { items: [ATHLETE], total: 1, nextCursor: null } }),
    });
    renderApp(api.client, '/athletes');
    expect(await screen.findByText('पूजा यादव')).toBeInTheDocument();
  });
});

describe('registration wizard', () => {
  it('blocks the first step until required fields are filled, then warns about a possible duplicate', async () => {
    const user = userEvent.setup();
    const api = server({
      'POST /athletes/duplicates': () => ({
        status: 200,
        body: {
          candidates: [
            {
              athleteId: ATHLETE.id,
              humanId: ATHLETE.humanId,
              nameEn: 'Pooja Yadav',
              nameHi: null,
              birthYear: 2012,
              sex: 'F',
              institutionName: 'Sports Hostel Lucknow',
              districtName: 'Lucknow',
              score: 9,
              reasons: ['name', 'date_of_birth'],
              inScope: true,
            },
          ],
        },
      }),
    });
    renderApp(api.client, '/athletes/new');
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findAllByText('Fill this in')).toHaveLength(3);

    await user.type(screen.getByLabelText(/Name \(English\)/), 'Puja Yadav');
    await user.type(screen.getByLabelText(/Date of birth/), '2012-05-01');
    await user.selectOptions(screen.getByLabelText(/^Sex/), 'F');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    await user.selectOptions(await screen.findByLabelText(/^Squad/), SQUAD.id);
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByText('This athlete may already be registered')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pooja Yadav' })).toHaveAttribute(
      'href',
      `/athletes/${ATHLETE.id}`,
    );
    expect(screen.getByText(/similar name, same or close birth date/)).toBeInTheDocument();
    const dup = api.calls.find((c) => c.path === '/athletes/duplicates');
    expect(dup?.body).toMatchObject({
      nameEn: 'Puja Yadav',
      dateOfBirth: '2012-05-01',
      institutionId: SQUAD.institutionId,
    });
  });

  it('requires a guardian for a minor', async () => {
    const user = userEvent.setup();
    const api = server({ 'POST /athletes/duplicates': () => ({ status: 200, body: { candidates: [] } }) });
    renderApp(api.client, '/athletes/new');
    await user.type(await screen.findByLabelText(/Name \(English\)/), 'Kavya Singh');
    await user.type(screen.getByLabelText(/Date of birth/), '2013-02-02');
    await user.selectOptions(screen.getByLabelText(/^Sex/), 'F');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.selectOptions(await screen.findByLabelText(/^Squad/), SQUAD.id);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Add a guardian: the athlete is under 18')).toBeInTheDocument();
  });
});

describe('import', () => {
  it('checks a file, lists problems by row, and imports only after partial import is accepted', async () => {
    const user = userEvent.setup();
    const api = server({
      'POST /registry/import/athletes/dry-run': () => ({
        status: 200,
        body: {
          kind: 'athletes',
          total: 2,
          valid: 1,
          invalidRows: 1,
          missingColumns: [],
          unknownColumns: [],
          errors: [
            {
              row: 3,
              column: 'date_of_birth',
              code: 'invalid_date',
              message: 'Date of birth: not a valid date (use 14-03-2011)',
              messageHi: 'जन्म तिथि: मान्य तिथि नहीं',
            },
          ],
          truncated: false,
        },
      }),
      'POST /registry/import/athletes/commit': (body) => ({
        status: 200,
        body: { kind: 'athletes', created: 1, skipped: 1, records: [], echo: body },
      }),
    });
    renderApp(api.client, '/registry/import');
    const input = await screen.findByLabelText('File');
    await user.upload(input, new File(['name_en\nA'], 'athletes.csv', { type: 'text/csv' }));
    expect(await screen.findByText('Date of birth: not a valid date (use 14-03-2011)')).toBeInTheDocument();
    const importButton = screen.getByRole('button', { name: 'Import 1 row' });
    expect(importButton).toBeDisabled();
    await user.click(screen.getByLabelText(/Import the 1 ready rows/));
    expect(importButton).toBeEnabled();
    await user.click(importButton);
    expect(await screen.findByText('Imported 1 records; skipped 1 rows.')).toBeInTheDocument();
    expect(api.calls.find((c) => c.path === '/registry/import/athletes/commit')?.body).toMatchObject({
      filename: 'athletes.csv',
      acceptPartial: true,
    });
  });
});
