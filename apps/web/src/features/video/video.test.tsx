import { useState } from 'react';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Landmark } from '@khel/core';
import type { VideoDetail, VideoSetup } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderWithProviders } from '../../test/render';
import { AthleteVideosTab, FrameScrubber, VideoCompare, VideoReview } from './index';
import { MeasurementCard } from './MeasurementCard';

beforeAll(async () => {
  await import('./index');
}, 60_000);
beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const ATHLETE = '0190a000-0000-7000-8000-00000000a001';
const VIDEO = '0190a000-0000-7000-8000-00000000v001';
const setup: VideoSetup = {
  analysis: { CMJ_VIDEO: { kind: 'jump' }, PUSH_UPS: { kind: 'reps', joint: 'elbow', low: 90, high: 150 } },
  minFps: { jump: 120, reps: 30, sprint: 60 },
  poseModel: { modelUrl: 'model.task', wasmUrl: 'wasm', version: 'pose-test' },
  retention: { deviceDays: 30, serverDays: 365 },
  maxUploadMb: 25,
};
const base = (caps: Record<string, string>) => ({
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
  'GET /me': () => ({ status: 200, body: meFor('coach', caps) }),
  'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
  'GET /video/setup': () => ({ status: 200, body: setup }),
});

function Scrubber() {
  const [frame, setFrame] = useState(0);
  return <FrameScrubber frame={frame} total={10} fps={240} onChange={setFrame} />;
}

it('opens the measured bottom frame for a partial push-up', async () => {
  const { client } = fakeApi(
    {
      ...base({ 'video.view': 'own' }),
      [`POST /videos/${VIDEO}/analyses/${VIDEO}/coaching`]: () => ({
        status: 200,
        body: {
          observation: 'One attempt reached depth.',
          nextSet: 'Practise depth.',
          formSteps: ['Set your hands.', 'Lower steadily.', 'Press the floor away.'],
          progression: 'Add a rep once you can repeat this depth.',
          exercise: 'Try bent-knee push-ups.',
        },
      }),
    },
    { signedIn: true },
  );
  let selected = -1;
  renderWithProviders(
    <MeasurementCard
      testCode="PUSH_UPS"
      a={{
        id: VIDEO,
        videoId: VIDEO,
        kind: 'reps',
        frameRate: 30,
        modelVersion: 'test',
        value: 1,
        confidence: 1,
        confirmed: true,
        resultId: 'result',
        confirmedAt: null,
        createdAt: '',
        outputs: {
          count: 1,
          partial: 1,
          invalid: 0,
          reps: [{ status: 'valid' }, { status: 'partial', bottomFrame: 45 }],
          alignment: {
            assessedReps: 2,
            totalReps: 2,
            findings: [{ kind: 'hipsLow', rep: 1, startFrame: 8, endFrame: 20, peakFrame: 15 }],
          },
        },
      }}
      onConfirmed={() => {}}
      onFrame={(frame) => {
        selected = frame;
      }}
    />,
    { client },
  );
  expect(await screen.findByText(/Rep 2 reversed/)).toBeInTheDocument();
  expect(await screen.findByText(/try bent-knee push-ups/i)).toBeInTheDocument();
  expect(screen.getByText('Lower steadily.')).toBeInTheDocument();
  expect(screen.getByText('Add a rep once you can repeat this depth.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /Review at 1.50 s/ }));
  expect(selected).toBe(45);
  expect(screen.getByText(/hip tracked below the shoulder-to-ankle line/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /Review at 0.50 s/ }));
  expect(selected).toBe(15);
});

describe('frame scrubber (P18-T07)', () => {
  it('nudges one frame at a time and stops at both ends', async () => {
    renderWithProviders(<Scrubber />);
    const prev = screen.getByRole('button', { name: 'Previous frame' });
    const next = screen.getByRole('button', { name: 'Next frame' });
    expect(prev).toBeDisabled();
    expect(screen.getByText(/Frame 1 of 10/)).toBeInTheDocument();
    await userEvent.click(next);
    await userEvent.click(next);
    expect(screen.getByText('Frame 3 of 10 · 0.008 s')).toBeInTheDocument();
    await userEvent.click(prev);
    expect(screen.getByText(/Frame 2 of 10/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole('slider', { name: 'Frame' }), { target: { value: '9' } });
    expect(screen.getByText(/Frame 10 of 10/)).toBeInTheDocument();
    expect(next).toBeDisabled();
  });
});

describe('video capture and review (P18-T07)', () => {
  it('cancels a selected video without starting a capture', async () => {
    const { client, calls } = fakeApi(
      {
        ...base({ 'video.capture': 'own', 'video.view': 'own' }),
        [`GET /athletes/${ATHLETE}/videos`]: () => ({ status: 200, body: [] }),
      },
      { signedIn: true },
    );
    const user = userEvent.setup();
    renderWithProviders(<AthleteVideosTab athleteId={ATHLETE} />, { client });
    await user.click(await screen.findByRole('button', { name: 'Measure from a video' }));
    await user.selectOptions(screen.getByRole('combobox'), 'PUSH_UPS');
    await user.upload(
      screen.getByLabelText(/Video file/),
      new File(['x'], 'jump.mp4', { type: 'video/mp4' }),
    );
    expect(screen.getByText('jump.mp4')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Open video' })).toBeEnabled();
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    cancel.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Measure from a video' })).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === `/athletes/${ATHLETE}/videos`)).toBe(false);
  });

  it('shows the consent refusal from the server', async () => {
    const posted: unknown[] = [];
    const { client } = fakeApi(
      {
        ...base({ 'video.capture': 'own', 'video.view': 'own' }),
        [`GET /athletes/${ATHLETE}/videos`]: () => ({ status: 200, body: [] }),
        [`POST /athletes/${ATHLETE}/videos`]: (b) => {
          posted.push(b);
          return {
            status: 422,
            body: { type: 'x', title: 'Not accepted', status: 422, code: 'consent_required', errorId: 'e' },
          };
        },
      },
      { signedIn: true },
    );
    renderWithProviders(<AthleteVideosTab athleteId={ATHLETE} />, { client });
    expect(await screen.findByText('No videos yet.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Measure from a video' }));
    const frameRate = screen.getByLabelText(/Frame rate/);
    expect(frameRate).toHaveValue(null);
    expect(frameRate).not.toHaveAccessibleDescription();
    await userEvent.upload(
      screen.getByLabelText(/Video file/),
      new File(['x'], 'jump.mp4', { type: 'video/mp4' }),
    );
    expect(screen.getByRole('button', { name: 'Open video' })).toBeDisabled();
    await userEvent.selectOptions(screen.getByRole('combobox'), 'PUSH_UPS');
    expect(frameRate).toHaveValue(30);
    expect(frameRate).toHaveAccessibleDescription(/At least 30 fps for this test/);
    await userEvent.click(screen.getByRole('button', { name: 'Open video' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'There is no consent for video for this athlete.',
    );
    // The file stays on the device unless the reviewer chooses to keep it.
    expect(posted[0]).toEqual({ testCode: 'PUSH_UPS', frameRate: 30 });
  });

  it('finds the pose, sends the signal for measurement and confirms the result', async () => {
    const calls: { analyse: unknown[]; confirm: number } = { analyse: [], confirm: 0 };
    let detail: VideoDetail = {
      id: VIDEO,
      athleteId: ATHLETE,
      testCode: 'CMJ_VIDEO',
      frameRate: 240,
      durationMs: 1000,
      uploadReason: null,
      hasFile: false,
      resultId: null,
      retentionUntil: '2027-12-07',
      createdAt: '2026-12-07T05:00:00.000Z',
      analyses: [],
      annotations: [],
    };
    const analysis = {
      id: '0190a000-0000-7000-8000-00000000v101',
      videoId: VIDEO,
      kind: 'jump' as const,
      modelVersion: 'pose-test',
      frameRate: 240,
      value: 24.8,
      outputs: { value: 24.8, best: { flightMs: 450 } },
      confidence: 0.93,
      confirmed: false,
      resultId: null,
      confirmedAt: null,
      createdAt: '2026-12-07T05:01:00.000Z',
    };
    const { client } = fakeApi(
      {
        ...base({ 'video.capture': 'own', 'video.view': 'own' }),
        [`GET /videos/${VIDEO}`]: () => ({ status: 200, body: detail }),
        [`POST /videos/${VIDEO}/analyses`]: (b) => {
          calls.analyse.push(b);
          detail = { ...detail, analyses: [analysis] };
          return { status: 201, body: analysis };
        },
        [`POST /videos/${VIDEO}/analyses/${analysis.id}/confirm`]: () => {
          calls.confirm++;
          detail = { ...detail, analyses: [{ ...analysis, confirmed: true }] };
          return { status: 201, body: { analysis, resultId: analysis.id, value: 24.8 } };
        },
      },
      { signedIn: true },
    );
    const feet = (y: number): Landmark[] =>
      Array.from({ length: 33 }, (_, i) => ({
        x: 0.5,
        y: [27, 28, 29, 30].includes(i) ? y : 0.5,
        visibility: 1,
      }));
    const runner = async (_v: HTMLVideoElement, o: { frames: number; onProgress: (n: number) => void }) => {
      o.onProgress(o.frames);
      return Array.from({ length: o.frames }, (_, i) => (i === 1 ? null : feet(0.9)));
    };
    renderWithProviders(<VideoReview videoId={VIDEO} src="blob:local" setup={setup} runner={runner} />, {
      client,
    });
    await screen.findByText('CMJ_VIDEO · Jump');
    const video = document.querySelector('video')!;
    Object.defineProperty(video, 'duration', { value: 0.02 });
    fireEvent.loadedMetadata(video);
    expect(await screen.findByText(/Frame 1 of 4/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Measure' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Find pose in every frame' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Measure' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Measure' }));
    await waitFor(() => expect(calls.analyse).toHaveLength(1));
    const sent = calls.analyse[0] as { signal: (number | null)[]; modelVersion: string };
    expect(sent.modelVersion).toBe('pose-test');
    expect(sent.signal).toHaveLength(4);
    expect(sent.signal[1]).toBeNull();
    expect(sent.signal[0]).toBeCloseTo(0.1);
    expect(await screen.findByText('Measured 24.80 cm')).toBeInTheDocument();
    expect(screen.getByText('Flight 450.0 ms')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm as result' }));
    await waitFor(() => expect(calls.confirm).toBe(1));
    expect(await screen.findByText('Saved as a result')).toBeInTheDocument();
  });
});

describe('side-by-side comparison (FR-VID-06, P21-T10)', () => {
  const A = '0190a000-0000-7000-8000-00000000v0a1';
  const B = '0190a000-0000-7000-8000-00000000v0b1';
  const detail = (id: string): VideoDetail => ({
    id,
    athleteId: ATHLETE,
    testCode: 'CMJ_VIDEO',
    frameRate: 100,
    durationMs: 100, // 10 frames
    uploadReason: null,
    hasFile: false,
    resultId: null,
    retentionUntil: '2027-12-07',
    createdAt: '2026-12-07T05:00:00.000Z',
    analyses: [],
    annotations: [],
  });
  const render = (bStatus = 200) => {
    const { client } = fakeApi(
      {
        ...base({ 'video.view': 'own' }),
        [`GET /videos/${A}`]: () => ({ status: 200, body: detail(A) }),
        [`GET /videos/${B}`]: () =>
          bStatus === 200
            ? { status: 200, body: detail(B) }
            : { status: 404, body: { type: 'x', title: 'Not found', status: 404, errorId: 'e' } },
      },
      { signedIn: true },
    );
    renderWithProviders(<VideoCompare a={A} b={B} />, { client });
  };
  const pane = (name: 'Video A' | 'Video B') => screen.findByRole('region', { name });
  const step = async (p: HTMLElement, dir: 'Next frame' | 'Previous frame', times = 1) => {
    for (let i = 0; i < times; i++) await userEvent.click(within(p).getByRole('button', { name: dir }));
  };
  const at = (p: HTMLElement, frame: number) =>
    expect(within(p).getByText(new RegExp(`Frame ${frame} of 10`))).toBeInTheDocument();

  it('steps both videos together from their own sync points when linked', async () => {
    render();
    const a = await pane('Video A');
    const b = await pane('Video B');
    await within(b).findByText(/Frame 1 of 10/);
    await step(a, 'Next frame', 3);
    await userEvent.click(within(a).getByRole('button', { name: 'Set sync point here' }));
    await step(b, 'Next frame', 5);
    await userEvent.click(within(b).getByRole('button', { name: 'Set sync point here' }));
    expect(within(b).getByText('Sync point: frame 6')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('switch', { name: 'Link stepping' }));
    await step(a, 'Next frame');
    at(a, 5);
    at(b, 7);
    await step(b, 'Previous frame', 2);
    at(a, 3);
    at(b, 5);
  });

  it('steps one video alone when not linked', async () => {
    render();
    const a = await pane('Video A');
    const b = await pane('Video B');
    await within(b).findByText(/Frame 1 of 10/);
    await step(a, 'Next frame', 2);
    at(a, 3);
    at(b, 1);
  });

  it('shows a video it cannot open in its own pane and keeps the other working', async () => {
    render(404);
    const b = await pane('Video B');
    expect(await within(b).findByRole('button', { name: 'Retry' }, { timeout: 5000 })).toBeInTheDocument();
    expect(within(b).queryByRole('button', { name: 'Next frame' })).not.toBeInTheDocument();
    const a = await pane('Video A');
    await within(a).findByText(/Frame 1 of 10/);
    await step(a, 'Next frame');
    at(a, 2);
  });

  it('offers Compare once two videos are ticked', async () => {
    const { client } = fakeApi(
      {
        ...base({ 'video.view': 'own' }),
        [`GET /athletes/${ATHLETE}/videos`]: () => ({ status: 200, body: [detail(A), detail(B)] }),
      },
      { signedIn: true },
    );
    renderWithProviders(<AthleteVideosTab athleteId={ATHLETE} />, { client });
    const compare = await screen.findByRole('button', { name: 'Compare' });
    expect(compare).toBeDisabled();
    const boxes = screen.getAllByRole('checkbox');
    await userEvent.click(boxes[0]!);
    expect(compare).toBeDisabled();
    await userEvent.click(boxes[1]!);
    expect(compare).toBeEnabled();
  });
});
