import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, within, waitFor } from '@testing-library/react';
import { parseVoiceLog } from '@khel/core';
import userEvent from '@testing-library/user-event';
import { i18n, setLanguage } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

// Compile the lazily loaded training pages once, before the timed tests: under the full parallel suite the
// first on-demand compile otherwise eats most of a test's wait.
beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const SQUAD_ID = '0190a000-0000-7000-8000-0000000000a1';
const SESSION_ID = '0190a000-0000-7000-8000-0000000000f1';
const ASHA = '0190a000-0000-7000-8000-0000000000e1';
const RAVI = '0190a000-0000-7000-8000-0000000000e2';
const NEHA = '0190a000-0000-7000-8000-0000000000e3';

const ROSTER = [
  {
    id: ASHA,
    humanId: 'UPA-26-000001-1',
    nameEn: 'Asha Verma',
    nameHi: 'आशा वर्मा',
    onLeave: false,
    canRecord: true,
    mark: { status: 'present', reason: null, rpe: null },
  },
  {
    id: RAVI,
    humanId: 'UPA-26-000002-2',
    nameEn: 'Ravi Kumar',
    nameHi: 'रवि कुमार',
    onLeave: false,
    canRecord: true,
    mark: null,
  },
  {
    id: NEHA,
    humanId: 'UPA-26-000003-3',
    nameEn: 'Neha Singh',
    nameHi: 'नेहा सिंह',
    onLeave: false,
    canRecord: false,
    mark: null,
  },
];
const code = (c: string, en: string, hi: string) => ({ code: c, labelEn: en, labelHi: hi });
const LOOKUPS = {
  sports: [],
  divisions: [],
  districts: [],
  blocks: [],
  facilityTypes: [],
  reasonCodes: {
    absence_reason: [code('sick', 'Sick', 'बीमार'), code('exams', 'Exams', 'परीक्षा')],
    session_type: [code('technical', 'Technical', 'तकनीकी'), code('speed', 'Speed', 'गति')],
  },
  consentNotice: null,
  institutionTypes: [],
  employmentTypes: [],
  facilityConditions: [],
  consentPurposes: [],
  consentMethods: [],
};
const VOCAB = {
  sessionTypes: [['technical', 'Technical', 'तकनीकी']],
  absenceReasons: [['sick', 'Sick', 'बीमार']],
  bodyAreas: [],
  rpeAnchors: [
    [0, 'Rest', 'आराम'],
    [2, 'Easy', 'आसान'],
    [4, 'Moderate', 'मध्यम'],
    [6, 'Hard', 'कठिन'],
    [8, 'Very hard', 'बहुत कठिन'],
    [10, 'Maximal', 'अधिकतम'],
  ],
};
const SQUAD = {
  squadId: SQUAD_ID,
  name: 'U14 Morning',
  sportId: '0190a000-0000-7000-8000-0000000000c1',
  institutionName: 'Sports Hostel Lucknow',
  timetable: [],
  lateEntryDays: 7,
  canEdit: true,
  roster: ROSTER.map((r) => ({ ...r, mark: null })),
};
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const SESSION = {
  id: SESSION_ID,
  squadId: SQUAD_ID,
  squadName: 'U14 Morning',
  sessionDate: today,
  startTime: '06:00',
  plannedMinutes: 120,
  actualMinutes: 90,
  typeTags: ['technical'],
  squadRpe: 6,
  load: 540,
  notes: null,
  source: 'manual',
  approvalStatus: 'not_required',
  version: 3,
  roster: ROSTER,
  late: false,
  canEdit: true,
  canApprove: false,
};

function server(extra: Parameters<typeof fakeApi>[0] = {}, caps: Record<string, string> = {}) {
  return fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({
        status: 200,
        body: meFor('coach', {
          'training.view': 'own',
          'training.record': 'own',
          'athletes.view': 'own',
          ...caps,
        }),
      }),
      'GET /registry/lookups': () => ({ status: 200, body: LOOKUPS }),
      'GET /training/voice/vocabulary': () => ({ status: 200, body: VOCAB }),
      [`GET /training/squads/${SQUAD_ID}/roster`]: () => ({ status: 200, body: SQUAD }),
      [`GET /training/sessions/${SESSION_ID}`]: () => ({ status: 200, body: SESSION }),
      [`GET /training/sessions/${SESSION_ID}/history`]: () => ({ status: 200, body: [] }),
      [`PUT /training/sessions/${SESSION_ID}`]: () => ({
        status: 200,
        body: { id: SESSION_ID, version: 4, approvalStatus: 'not_required', load: 540 },
      }),
      ...extra,
    },
    { signedIn: true },
  );
}

const rowOf = async (name: string) => within(await screen.findByRole('group', { name }));

describe('session attendance', () => {
  it('keeps the selected template visible when its defaults are applied or edited', async () => {
    const templates = [
      {
        id: 'speed-template',
        name: 'Speed drills',
        nameHi: 'गति अभ्यास',
        defaultMinutes: 45,
        defaultRpe: 6,
        typeTags: ['speed'],
      },
      {
        id: 'technical-template',
        name: 'Technical skills',
        nameHi: 'तकनीकी कौशल',
        defaultMinutes: 75,
        defaultRpe: 8,
        typeTags: ['technical'],
      },
    ];
    const api = server({ 'GET /training/templates': () => ({ status: 200, body: templates }) });
    renderApp(api.client, `/training/sessions/new?squad=${SQUAD_ID}`);
    const user = userEvent.setup();
    const select = await screen.findByLabelText('Start from a template');
    await user.selectOptions(select, 'speed-template');
    expect(select).toHaveValue('speed-template');
    expect(screen.getByLabelText(/^Minutes/)).toHaveValue(45);
    await user.selectOptions(select, 'technical-template');
    expect(select).toHaveValue('technical-template');
    expect(screen.getByLabelText(/^Minutes/)).toHaveValue(75);
    await user.click(screen.getByRole('radio', { name: /5 –/ }));
    expect(select).toHaveValue('technical-template');
    await user.selectOptions(select, '');
    expect(select).toHaveValue('');
    expect(screen.getByLabelText(/^Minutes/)).toHaveValue(75);
  });
  it('toggles marks, records a reason from the sheet, and saves only what changed', async () => {
    const api = server();
    renderApp(api.client, `/training/sessions/${SESSION_ID}`);
    const user = userEvent.setup();

    // Asha is already present; Neha has no consent and cannot be marked.
    expect((await rowOf('Asha Verma')).getByRole('button', { name: 'Present' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('group', { name: 'Neha Singh' })).not.toBeInTheDocument();
    expect(screen.getByText('No consent to record')).toBeInTheDocument();

    await user.click((await rowOf('Ravi Kumar')).getByRole('button', { name: 'Other reason' }));
    const sheet = await screen.findByRole('dialog', { name: 'Why was Ravi Kumar not training?' });
    await user.click(within(sheet).getByRole('button', { name: 'Exams' }));
    expect(await screen.findByText(/On leave · Exams/)).toBeInTheDocument();
    expect(screen.getByText('1 present · 1 away · 0 not marked')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save session' }));
    expect(await screen.findByText('Session saved')).toBeInTheDocument();
    const put = api.calls.find((c) => c.method === 'PUT');
    expect(put?.body).toMatchObject({
      squadId: SQUAD_ID,
      version: 3,
      marks: [{ athleteId: RAVI, status: 'leave', reason: 'exams', rpe: null }],
    });
  });

  it('sends each athlete their own effort in pass-around mode (FR-TRN-03)', async () => {
    const api = server();
    renderApp(api.client, `/training/sessions/${SESSION_ID}`);
    const user = userEvent.setup();
    await user.click((await rowOf('Ravi Kumar')).getByRole('button', { name: 'Present' }));
    await user.click(screen.getByRole('switch', { name: /pass-around/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ravi Kumar' }), '8');
    // Asha stays on the squad effort.
    expect(screen.getByRole('combobox', { name: 'Asha Verma' })).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Save session' }));
    expect(await screen.findByText('Session saved')).toBeInTheDocument();
    const put = api.calls.find((c) => c.method === 'PUT');
    expect((put?.body as { marks: unknown[] }).marks).toEqual([
      { athleteId: RAVI, status: 'present', reason: null, rpe: 8 },
    ]);
  });

  it('queues the save on this device when the browser is offline instead of waiting', async () => {
    const api = server({
      [`PUT /training/sessions/${SESSION_ID}`]: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    renderApp(api.client, `/training/sessions/${SESSION_ID}`);
    const user = userEvent.setup();
    await user.click((await rowOf('Ravi Kumar')).getByRole('button', { name: 'Present' }));
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    try {
      await user.click(screen.getByRole('button', { name: 'Save session' }));
      expect(
        await screen.findByText('Saved on this device. It will be sent when you are back online.'),
      ).toBeInTheDocument();
      expect(api.calls.some((c) => c.method === 'PUT')).toBe(true);
    } finally {
      onLine.mockRestore();
      window.dispatchEvent(new Event('online'));
    }
  });

  it('marks everyone not yet marked present, leaving hand-set marks alone', async () => {
    const api = server();
    renderApp(api.client, `/training/sessions/${SESSION_ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Mark everyone present' }));
    expect((await rowOf('Ravi Kumar')).getByRole('button', { name: 'Present' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('2 present · 0 away · 0 not marked')).toBeInTheDocument();
  });

  it('shows the effort scale with Hindi anchor words in Hindi', async () => {
    await setLanguage('hi');
    renderApp(server().client, `/training/sessions/${SESSION_ID}`);
    const scale = await screen.findByRole('radiogroup', { name: 'सत्र की मेहनत (RPE)' });
    expect(await within(scale).findByRole('radio', { name: '6 – कठिन' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(await within(scale).findByText('बहुत कठिन')).toBeInTheDocument();
    expect(within(scale).getByRole('radio', { name: '7 – कठिन' })).toBeInTheDocument();
  });
});

describe('voice entry', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers device dictation after a network failure and preserves the transcript through setup or cancellation', async () => {
    class Disconnected {
      onerror?: (event: { error: string }) => void;
      start() {
        this.onerror?.({ error: 'network' });
      }
    }
    class ModelWorker {
      static latest: ModelWorker;
      constructor() {
        ModelWorker.latest = this;
      }
      postMessage = vi.fn();
      terminate = vi.fn();
      onmessage?: (event: { data: { type: string } }) => void;
    }
    let grantPermission!: (stream: MediaStream) => void;
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((resolve) => {
          grantPermission = resolve;
        }),
    );
    vi.stubGlobal('SpeechRecognition', Disconnected);
    vi.stubGlobal('Worker', ModelWorker);
    vi.stubGlobal('MediaRecorder', class {});
    vi.stubGlobal('OfflineAudioContext', class {});
    const previous = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    try {
      renderApp(server().client, `/training/sessions/${SESSION_ID}`);
      const user = userEvent.setup();
      const transcript = await screen.findByLabelText('What was said');
      await user.type(transcript, 'Aaj');
      await user.click(screen.getByRole('button', { name: 'Start speaking' }));
      const setup = await screen.findByRole('button', { name: 'Set up on-device dictation' });
      await user.click(setup);
      expect(getUserMedia).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(ModelWorker.latest.terminate).toHaveBeenCalledOnce();
      await user.click(screen.getByRole('button', { name: 'Set up on-device dictation' }));
      act(() => ModelWorker.latest.onmessage?.({ data: { type: 'ready' } }));
      expect(await screen.findByRole('button', { name: 'Record on this device' })).toBeEnabled();
      expect(getUserMedia).not.toHaveBeenCalled();
      expect(transcript).toHaveValue('Aaj');
      expect(screen.getByRole('button', { name: 'Fill the form' })).toBeEnabled();
      await user.click(screen.getByRole('button', { name: 'Record on this device' }));
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      const stop = vi.fn();
      await act(async () => grantPermission({ getTracks: () => [{ stop }] } as unknown as MediaStream));
      expect(stop).toHaveBeenCalledOnce();
      expect(transcript).toHaveValue('Aaj');
    } finally {
      if (previous) Object.defineProperty(navigator, 'mediaDevices', previous);
      else Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });

  it('shows revised live words once, preserves a typed prefix, and releases the microphone on exit', async () => {
    class Engine {
      static last: Engine;
      lang = '';
      interimResults = false;
      onstart?: () => void;
      onresult?: (event: { results: { transcript: string }[][] }) => void;
      onend?: () => void;
      abort = vi.fn();
      start() {
        Engine.last = this;
        this.onstart?.();
      }
      stop() {
        this.onend?.();
      }
    }
    vi.stubGlobal('webkitSpeechRecognition', Engine);
    const { unmount } = renderApp(server().client, `/training/sessions/${SESSION_ID}`);
    const user = userEvent.setup();
    const transcript = await screen.findByLabelText('What was said');
    await user.type(transcript, 'Today');
    await user.selectOptions(screen.getByLabelText('Spoken language'), 'hi-IN');
    await user.click(screen.getByRole('button', { name: 'Start speaking' }));
    const first = Engine.last;
    expect(first.lang).toBe('hi-IN');
    expect(first.interimResults).toBe(true);
    expect(screen.getByRole('button', { name: 'Save session' })).toBeDisabled();
    act(() => first.onresult?.({ results: [[{ transcript: 'nine' }]] }));
    expect(transcript).toHaveValue('Today nine');
    act(() =>
      first.onresult?.({ results: [[{ transcript: 'ninety minutes' }], [{ transcript: 'technical' }]] }),
    );
    expect(transcript).toHaveValue('Today ninety minutes technical');
    await user.click(screen.getByRole('button', { name: 'Stop' }));
    await user.click(screen.getByRole('button', { name: 'Start speaking' }));
    act(() => first.onend?.());
    expect(screen.getByRole('button', { name: 'Stop' })).toBeEnabled();
    act(() => Engine.last.onresult?.({ results: [[{ transcript: 'Ravi absent' }]] }));
    expect(transcript).toHaveValue('Today ninety minutes technical Ravi absent');
    unmount();
    expect(Engine.last.abort).toHaveBeenCalledOnce();
  });

  it('keeps typed entry and retry available when microphone permission is denied', async () => {
    class Denied {
      start() {
        throw new DOMException('Microphone denied', 'NotAllowedError');
      }
    }
    vi.stubGlobal('SpeechRecognition', Denied);
    renderApp(server().client, `/training/sessions/${SESSION_ID}`);
    const user = userEvent.setup();
    const transcript = await screen.findByLabelText('What was said');
    await user.type(transcript, '60 minutes');
    await user.click(screen.getByRole('button', { name: 'Start speaking' }));
    expect(await screen.findByText(/Allow microphone access/)).toBeVisible();
    expect(transcript).toHaveValue('60 minutes');
    expect(screen.getByRole('button', { name: 'Fill the form' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Start speaking' })).toBeEnabled();
  });

  it('keeps the transcript after a rejected parse, and uses loaded vocabulary on an offline retry', async () => {
    let offline = false;
    const api = server({
      'GET /training/voice/vocabulary': () => ({ status: 200, body: { ...VOCAB, metaAvailable: true } }),
      'POST /training/voice/parse': () => {
        if (offline) throw new TypeError('Failed to fetch');
        return { status: 403, body: { status: 403, title: 'Forbidden' } };
      },
    });
    renderApp(api.client, `/training/sessions/${SESSION_ID}`);
    const user = userEvent.setup();
    const transcript = await screen.findByLabelText('What was said');
    const log = 'Aaj 75 minute technical sab present the Ravi absent tha';
    await user.type(transcript, log);
    await user.click(screen.getByRole('button', { name: 'Fill the form' }));
    expect(await screen.findByText("You don't have permission to do this.")).toBeVisible();
    expect(screen.getByLabelText(/^Minutes/)).not.toHaveValue(75);
    expect(transcript).toHaveValue(log);
    offline = true;
    await user.click(screen.getByRole('button', { name: 'Fill the form' }));
    expect(await screen.findByText('Minutes: 75')).toBeVisible();
    expect(screen.getByText(/The training rules filled the form/)).toBeVisible();
    expect(screen.getByText('Ravi Kumar · Absent')).toBeVisible();
    expect((await rowOf('Ravi Kumar')).getByRole('button', { name: 'Absent' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(api.calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('fills the form from a spoken log and lists what it filled, without saving', async () => {
    const api = server({
      'GET /training/voice/vocabulary': () => ({ status: 200, body: { ...VOCAB, metaAvailable: true } }),
      'POST /training/voice/parse': () => ({
        status: 200,
        body: {
          minutes: 75,
          rpe: 8,
          typeTags: ['speed'],
          allPresent: true,
          presentCount: null,
          absentCount: null,
          marks: [{ athleteId: ASHA, status: 'sick', reason: null, heard: 'Asha bimar' }],
          injuries: [],
          ambiguous: [],
          filled: [],
          parser: 'meta',
        },
      }),
    });
    renderApp(api.client, `/training/sessions/${SESSION_ID}`);
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText('What was said'),
      'aaj 75 minute speed, sab present, Asha bimar',
    );
    await user.click(screen.getByRole('button', { name: 'Fill the form' }));

    expect(await screen.findByText('Minutes: 75')).toBeInTheDocument();
    expect(screen.getByText('Draft prepared by Meta AI.')).toBeInTheDocument();
    expect(api.calls.find((c) => c.path === '/training/voice/parse')?.body).toMatchObject({ useMeta: true });
    expect(screen.getByLabelText(/^Minutes/)).toHaveValue(75);
    expect(screen.getByRole('button', { name: 'Speed' })).toHaveAttribute('aria-pressed', 'true');
    expect((await rowOf('Asha Verma')).getByRole('button', { name: 'Other reason' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect((await rowOf('Ravi Kumar')).getByRole('button', { name: 'Present' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(api.calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('asks before turning a headcount into roster marks and collects omitted details over multiple replies', async () => {
    const api = server({
      'POST /training/voice/parse': (body) => {
        const { transcript, replyTo } = body as { transcript: string; replyTo?: 'rpe' | 'minutes' };
        return {
          status: 200,
          body: {
            ...parseVoiceLog(
              transcript,
              ROSTER,
              { sessionTypes: [], absenceReasons: [], bodyAreas: [], rpeAnchors: [] },
              replyTo,
            ),
            parser: 'rules',
          },
        };
      },
    });
    renderApp(api.client, `/training/sessions/new?squad=${SQUAD_ID}`);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('What was said'), '45 minutes, 2 present');
    await user.click(screen.getByRole('button', { name: 'Fill the form' }));
    expect(await screen.findByText(/You reported 2 present, which matches/)).toBeVisible();
    expect((await rowOf('Asha Verma')).getByRole('button', { name: 'Present' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const save = screen.getByRole('button', { name: 'Save session' });
    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText('Your reply'), 'yes');
    await user.click(screen.getByRole('button', { name: 'Send reply' }));
    expect(await screen.findByText(/How hard was the session for the squad/)).toBeVisible();
    for (const name of ['Asha Verma', 'Ravi Kumar'])
      expect((await rowOf(name)).getByRole('button', { name: 'Present' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    expect(screen.queryByRole('group', { name: 'Neha Singh' })).toBeNull();
    await user.type(screen.getByLabelText('Your reply'), 'eight');
    await user.click(screen.getByRole('button', { name: 'Send reply' }));
    const questions = await screen.findByRole('group', { name: 'What type of session was it?' });
    await user.click(within(questions).getByRole('button', { name: 'Technical' }));
    await user.type(screen.getByLabelText('Your reply'), '04-12-2026');
    await user.click(screen.getByRole('button', { name: 'Send reply' }));
    await user.click(await screen.findByRole('button', { name: 'Leave start time blank' }));
    await waitFor(() => expect(save).toBeEnabled());
    expect(screen.getByLabelText(/^Minutes/)).toHaveValue(45);
    expect(screen.getByLabelText(/^Date/)).toHaveValue('2026-12-04');
    expect(screen.getByRole('radio', { name: /8 –/ })).toHaveAttribute('aria-checked', 'true');
    expect(api.calls.some((c) => c.method === 'PUT')).toBe(false);
  });
});

describe('Today and approvals', () => {
  it('lists timetabled slots with a link to log the session, and follow-ups waiting', async () => {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const api = server({
      'GET /training/today': () => ({
        status: 200,
        body: {
          date: today,
          squads: [
            {
              id: SQUAD_ID,
              name: 'U14 Morning',
              institutionName: 'Sports Hostel Lucknow',
              athleteCount: 3,
              scheduled: [
                { weekday, start: '06:00', minutes: 90 },
                { weekday, start: '14:00', minutes: 60 },
              ],
              sessions: [
                {
                  id: SESSION_ID,
                  startTime: '14:00',
                  actualMinutes: 55,
                  approvalStatus: 'not_required',
                  present: 2,
                  marked: 3,
                },
              ],
            },
          ],
          tasks: { pendingApprovals: 0, openInjuries: 2, wellnessFlags: 0 },
        },
      }),
    });
    renderApp(api.client, '/today');
    const schedule = within(await screen.findByRole('region', { name: 'Session schedule' }));
    const rows = schedule.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('06:00')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('90 min')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('14:00')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('55 min')).toBeInTheDocument();
    expect(within(rows[1]!).getByRole('link', { name: 'Open session' })).toHaveAttribute(
      'href',
      `/training/sessions/${SESSION_ID}`,
    );
    expect(screen.getByRole('meter', { name: 'Attendance 2 of 3 present' })).toHaveValue(2);
    expect(screen.getByText('Sessions today').nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('Squad enrolments').nextElementSibling).toHaveTextContent('3');
    expect(screen.getByText('Logged minutes').nextElementSibling).toHaveTextContent('55');
    expect(screen.getByRole('link', { name: 'Log session' })).toHaveAttribute(
      'href',
      `/training/sessions/new?squad=${SQUAD_ID}&date=${today}&start=06:00&minutes=90`,
    );
    expect(screen.getByRole('link', { name: '2 athletes with an open injury' })).toHaveAttribute(
      'href',
      '/training/injuries',
    );
  });

  it('lets an approver approve a late entry with a note', async () => {
    const api = server(
      {
        [`GET /training/sessions/${SESSION_ID}`]: () => ({
          status: 200,
          body: { ...SESSION, approvalStatus: 'pending', late: true, canApprove: true },
        }),
        [`POST /training/sessions/${SESSION_ID}/decision`]: () => ({
          status: 200,
          body: { id: SESSION_ID, approvalStatus: 'approved', version: 4 },
        }),
      },
      { 'training.approve': 'inst' },
    );
    renderApp(api.client, `/training/sessions/${SESSION_ID}`);
    const user = userEvent.setup();
    expect(await screen.findByText('Waiting for approval')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Note (optional)'), 'Register checked');
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Late entry approved')).toBeInTheDocument();
    expect(api.calls.find((c) => c.path.endsWith('/decision'))?.body).toEqual({
      decision: 'approved',
      note: 'Register checked',
    });
  });
});
