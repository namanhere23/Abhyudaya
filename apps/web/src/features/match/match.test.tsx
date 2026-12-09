import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  analyseMatch,
  calibrateCourt,
  matchFindings,
  type MatchDetection,
  type MatchSettings,
} from '@khel/core';
import { cameraLookingAt, syntheticMatch } from '@khel/core/match/synthetic';
import { TEST_BADMINTON_COURT, TEST_MATCH_SETTINGS } from '@khel/core/match/testing';
import type { MatchDetail, MatchSetup, MatchSummary } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp, renderWithProviders } from '../../test/render';
import { NewMatchPage } from './index';
import type { DetectInput, MatchDetector } from './detector';

beforeAll(async () => {
  await import('./index');
}, 60_000);
beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const ID = '0190a000-0000-7000-8000-00000000m001';
const ATHLETE = '0190a000-0000-7000-8000-00000000a001';
const W = 1920;
const H = 1080;
const settings: MatchSettings = {
  ...TEST_MATCH_SETTINGS,
  flight: { ...TEST_MATCH_SETTINGS.flight, terminalMs: { shuttle: null, ball: null } },
};
const detection: MatchDetection = {
  personModel: { modelUrl: 'person.tflite', version: 'person-test' },
  personMinScore: 0.2,
  analysisFps: 30,
  personEvery: 3,
  maxPeoplePerFrame: 12,
  poseCropPx: 256,
  cropHeadroomM: 2.5,
  ball: { workWidthPx: 960, diffThreshold: 28, minAreaPx: 2, maxAreaPx: 400, maxCandidates: 8 },
};
const setup: MatchSetup = {
  courts: { BADMINTON_SINGLES: TEST_BADMINTON_COURT },
  detection,
  settings,
  poseModel: { modelUrl: 'pose.task', wasmUrl: 'wasm', version: 'pose-test' },
  retentionDays: 365,
  insights: true,
  pilot: true,
};
const base = (caps: Record<string, string>) => ({
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
  'GET /me': () => ({ status: 200, body: meFor('coach', caps) }),
  'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
  'GET /match/setup': () => ({ status: 200, body: setup }),
});
const COACH = { 'video.capture': 'institution', 'video.view': 'institution' };

/** A real analysis of a synthetic singles match, as the server would return it. */
function detail(over: Partial<MatchDetail> = {}): MatchDetail {
  const camera = cameraLookingAt([3.05, -4, 5], [3.05, 7, 0], 1500, W, H);
  const m = syntheticMatch({
    court: TEST_BADMINTON_COURT,
    camera,
    width: W,
    height: H,
    fps: 30,
    rallies: 2,
    shotsPerRally: 5,
    flightS: 0.9,
    restS: 3,
    overhead: [2],
    backhand: [3],
    noisePx: 1,
    seed: 5,
  });
  const cal = calibrateCourt(TEST_BADMINTON_COURT, m.clicks, { width: W, height: H }, settings);
  const analysis = analyseMatch(m.observations, TEST_BADMINTON_COURT, cal, settings);
  return {
    id: ID,
    title: 'District final, game 1',
    sportCode: 'BADMINTON',
    courtCode: 'BADMINTON_SINGLES',
    recordedOn: '2026-12-01',
    status: 'draft',
    confirmedAt: null,
    createdAt: '2026-12-02T05:00:00Z',
    retentionUntil: '2027-12-02',
    mine: true,
    modelVersion: 'person-test+pose-test',
    width: W,
    height: H,
    court: TEST_BADMINTON_COURT,
    clicks: m.clicks,
    analysis,
    participants: [
      {
        playerKey: 'P1',
        team: 'A',
        handedness: 'right',
        athlete: { id: ATHLETE, name: 'Asha Verma', nameHi: 'आशा वर्मा', humanId: 'UP-25-000017' },
        linked: true,
      },
      { playerKey: 'P2', team: 'B', handedness: 'right', athlete: null, linked: false },
    ],
    findings: matchFindings(analysis, settings.findings),
    ...over,
  };
}

describe('match analysis screens (P25-T07)', () => {
  it('lists analyses with their athletes and offers a new one to those who may capture', async () => {
    const summary: MatchSummary = {
      id: ID,
      title: 'District final, game 1',
      sportCode: 'BADMINTON',
      courtCode: 'BADMINTON_SINGLES',
      recordedOn: '2026-12-01',
      durationS: 245,
      status: 'confirmed',
      confidence: 0.82,
      players: 2,
      athletes: [{ id: ATHLETE, name: 'Asha Verma', nameHi: 'आशा वर्मा', humanId: 'UP-25-000017' }],
      mine: false,
      createdAt: '2026-12-02T05:00:00Z',
    };
    const { client } = fakeApi(
      { ...base(COACH), 'GET /match-analyses': () => ({ status: 200, body: [summary] }) },
      { signedIn: true },
    );
    renderApp(client, '/match-analysis');
    const row = (await screen.findByRole('link', { name: 'District final, game 1' })).closest('tr')!;
    expect(within(row).getByText('Asha Verma')).toBeInTheDocument();
    expect(within(row).getByText('4:05')).toBeInTheDocument();
    // The analysis's confidence is kept for the coaching notes but never shown.
    expect(within(row).queryByText('82%')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Confidence' })).not.toBeInTheDocument();
    expect(within(row).getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Analyse a match' })).toBeInTheDocument();
  });

  it('marks the court, finds the players on this device and sends only the observations', async () => {
    const urls = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:match');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const posted: unknown[] = [];
    const { client } = fakeApi(
      {
        ...base(COACH),
        'POST /match-analyses': (body) => {
          posted.push(body);
          return { status: 201, body: detail() };
        },
      },
      { signedIn: true },
    );
    let seen: DetectInput | null = null;
    const detector: MatchDetector = async (input) => {
      seen = input;
      input.onProgress(input.frames, input.frames);
      const track = (key: string, team: 'A' | 'B', y: number) => ({
        key,
        team,
        hand: 'right' as const,
        start: 0,
        samples: [[960, y, 200] as [number, number, number]],
      });
      return {
        observations: {
          fps: input.fps,
          frameCount: input.frames,
          width: W,
          height: H,
          modelVersion: 'person-test+pose-test',
          players: [track('P1', 'A', 900), track('P2', 'B', 400)],
          ball: [],
        },
        thumbnails: { P1: 'data:image/jpeg;base64,AAAA' },
      };
    };
    renderWithProviders(<NewMatchPage detector={detector} measure={async () => 30} />, { client });

    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: /Court/ }),
      'BADMINTON_SINGLES',
    );
    await userEvent.upload(
      screen.getByLabelText(/Video file/),
      new File(['x'], 'District final.mp4', { type: 'video/mp4' }),
    );
    expect(screen.getByRole('textbox', { name: /Name/ })).toHaveValue('District final');
    expect(urls).toHaveBeenCalled();
    const video = screen.getByLabelText('Match video') as HTMLVideoElement;
    Object.defineProperties(video, {
      videoWidth: { value: W },
      videoHeight: { value: H },
      duration: { value: 60 },
    });
    fireEvent.loadedMetadata(video);
    expect(await screen.findByDisplayValue('30.00')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    // Court: four corners of a trapezoid fit exactly.
    const marker = screen.getByTestId('court-marker');
    marker.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: W,
      height: H,
      right: W,
      bottom: H,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    expect(screen.getByText('Click point 1 of 8: the near left corner.')).toBeInTheDocument();
    for (const [x, y] of [
      [400, 1000],
      [1520, 1000],
      [1240, 300],
      [680, 300],
    ] as const)
      fireEvent.click(marker, { clientX: x, clientY: y });
    expect(screen.getByText(/The court fits your 4 points within 0(\.0)? pixels/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: "Can't see it, skip" }));
    expect(screen.getByText(/Click point 6 of 8/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('img', { name: 'Picture of P1' })).toBeInTheDocument();
    expect(seen!.fps).toBe(30);
    expect(seen!.frames).toBe(1800);
    expect(seen!.calibration.points).toBe(4);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Racket hand of P2' }), 'left');
    await userEvent.click(screen.getByRole('button', { name: 'Save analysis' }));

    await waitFor(() => expect(posted).toHaveLength(1));
    const body = posted[0] as {
      courtCode: string;
      title: string;
      clicks: Record<string, unknown>;
      observations: { players: { key: string; hand: string }[] };
      participants: unknown[];
    };
    expect(body.courtCode).toBe('BADMINTON_SINGLES');
    expect(body.title).toBe('District final');
    expect(Object.keys(body.clicks)).toEqual(['nearLeft', 'nearRight', 'farRight', 'farLeft']);
    expect(body.observations.players.map((p) => p.hand)).toEqual(['right', 'left']);
    expect(body.participants).toEqual([
      { playerKey: 'P1', athleteId: null, handedness: 'right' },
      { playerKey: 'P2', athleteId: null, handedness: 'left' },
    ]);
    // Pictures taken on the device stay there.
    expect(JSON.stringify(body)).not.toContain('data:image');
  });

  it('shows the measured match, writes coaching notes without names and lets the maker confirm', async () => {
    const d = detail();
    const insightCalls: unknown[] = [];
    const { client, calls } = fakeApi(
      {
        ...base(COACH),
        [`GET /match-analyses/${ID}`]: () => ({ status: 200, body: d }),
        [`POST /match-analyses/${ID}/insights`]: (body) => {
          insightCalls.push(body);
          return {
            status: 200,
            body: {
              insights: {
                summary: 'P1 controlled the rallies from the back.',
                players: [
                  {
                    player: 'P1',
                    strengths: 'Deep clears.',
                    focus: 'Backhand recovery.',
                    drill: 'Shadow footwork.',
                  },
                ],
                team: null,
              },
              model: 'muse-spark-1.3',
              generatedAt: '2026-12-02T06:00:00Z',
            },
          };
        },
        [`POST /match-analyses/${ID}/confirm`]: () => ({
          status: 200,
          body: { ...d, status: 'confirmed', confirmedAt: '2026-12-02T07:00:00Z' },
        }),
      },
      { signedIn: true },
    );
    renderApp(client, `/match-analysis/${ID}`);
    expect(await screen.findByRole('heading', { name: 'District final, game 1' })).toBeInTheDocument();
    expect(screen.getByText(/only you can see this analysis/)).toBeInTheDocument();
    // Until the field validation gates pass, results say they are estimates.
    expect(await screen.findByText(/not yet been checked against measured footage/)).toBeInTheDocument();
    const tiles = screen.getByText('Rallies').closest('div')!;
    expect(within(tiles).getByText('2')).toBeInTheDocument();
    expect(screen.queryByText('Confidence')).not.toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Asha Verma')).toBeInTheDocument();
    expect(within(table).getAllByText('P2').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('img', { name: /Court heatmap of/ })).toHaveLength(2);
    const top = d.findings.find((f) => f.code === 'most_distance');
    if (top)
      expect(
        screen.getByText(new RegExp(`${top.player === 'P1' ? 'Asha Verma' : 'P2'} covered the most ground`)),
      ).toBeInTheDocument();
    // The key is repeated under a name only, never under itself.
    const firstCells = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((r) => within(r).getAllByRole('cell')[0]!.textContent);
    expect(firstCells).toEqual(['Asha VermaP1 · Right-handed', 'P2Right-handed']);
    expect(screen.getByText(/will be deleted on 02-12-2027/)).toBeInTheDocument();
    // Rallies are numbered from 1, as the analysis numbers them; the average comes last.
    await userEvent.click(screen.getAllByRole('button', { name: 'View as table' })[0]!);
    const rallyRows = within(screen.getByRole('table', { name: /Rallies averaged/ })).getAllByRole('row');
    expect(rallyRows.slice(1).map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual([
      '1',
      '2',
      'Average 5.0',
    ]);

    await userEvent.click(await screen.findByRole('button', { name: 'Write coaching notes' }));
    expect(await screen.findByText('P1 controlled the rallies from the back.')).toBeInTheDocument();
    // The model wrote about P1; the name is put back here.
    expect(screen.getByRole('heading', { name: 'Asha Verma' })).toBeInTheDocument();
    expect(insightCalls).toEqual([{ lang: 'en' }]);

    await userEvent.click(screen.getByRole('button', { name: 'Confirm analysis' }));
    expect(await screen.findByText('Confirmed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm analysis' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Name players' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === `/match-analyses/${ID}/confirm`)).toBe(true);
  });

  it('lets the maker of a draft set a racket hand, and shows refusals in Hindi', async () => {
    const d = detail();
    const put: unknown[] = [];
    const { client } = fakeApi(
      {
        ...base(COACH),
        [`GET /match-analyses/${ID}`]: () => ({ status: 200, body: d }),
        [`PUT /match-analyses/${ID}/participants`]: (body) => {
          put.push(body);
          return {
            status: 422,
            body: { type: 'x', title: 'Not accepted', status: 422, code: 'consent_required', errorId: 'e' },
          };
        },
      },
      { signedIn: true },
    );
    await i18n.changeLanguage('hi');
    renderApp(client, `/match-analysis/${ID}`);
    const nameButton = await screen.findByRole('button', { name: 'खिलाड़ियों के नाम दें' });
    expect(screen.getByText('दूरी, सभी खिलाड़ी').closest('div')).toHaveTextContent(/\d मी$/);
    await userEvent.click(nameButton);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'P2 का रैकेट वाला हाथ' }), 'left');
    await userEvent.click(screen.getByRole('button', { name: 'सहेजें' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('इस खिलाड़ी के लिए वीडियो की सहमति नहीं है।');
    expect(put).toEqual([
      {
        participants: [
          { playerKey: 'P1', athleteId: ATHLETE, handedness: 'right' },
          { playerKey: 'P2', athleteId: null, handedness: 'left' },
        ],
      },
    ]);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
