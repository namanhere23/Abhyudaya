import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { drillRule } from '@khel/core/video/drill-rule';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderWithProviders } from '../../test/render';
import { CameraDrillPage } from './CameraDrillPage';
import { sampleClip } from './sample';
import { createPoseRunner } from '../video/pose-runner';

vi.mock('../video/pose-runner', async (original) => ({
  ...(await original<typeof import('../video/pose-runner')>()),
  createPoseRunner: vi.fn(),
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('learns the coach file, reloads the saved exercise, and scores a distinct consented athlete file', async () => {
  const library: { id: string; title: string; rule: unknown; createdAt: string }[] = [];
  const { client, calls } = fakeApi(
    {
      'GET /auth/me': () => ({ status: 200, body: meFor('coach', { 'video.capture': 'squad' }) }),
      'GET /drills': () => ({
        status: 200,
        body: {
          library,
          demo: false,
          aiAvailable: false,
          starter: {
            version: 1,
            mode: 'hold',
            ready: { match: 'all', conditions: [] },
            steps: [],
          },
        },
      }),
      'POST /drills': (body) => {
        const { title, rule } = body as { title: string; rule: unknown };
        library.push({
          id: 'saved',
          title,
          rule: drillRule.parse(rule),
          createdAt: new Date().toISOString(),
        });
        return { status: 201, body: { id: 'saved' } };
      },
      'GET /video/setup': () => ({ status: 200, body: { poseModel: {} } }),
      'GET /athletes/subject/drill-access': () => ({ status: 200, body: { allowed: true } }),
    },
    { signedIn: true },
  );
  let objectCount = 0;
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL() {
        return 'blob:video-' + ++objectCount;
      }
      static override revokeObjectURL() {}
    },
  );
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const coach = sampleClip({
    fps: 20,
    keyframes: [
      [0, 170],
      [0.4, 170],
      [1, 75],
      [1.4, 75],
      [2, 170],
      [2.3, 170],
    ],
  });
  const athlete = sampleClip({
    fps: 20,
    keyframes: [
      [0, 170],
      [0.8, 75],
      [1.5, 170],
      [2, 110],
      [2.6, 170],
    ],
  });
  const run = vi.fn().mockResolvedValueOnce(coach.frames).mockResolvedValueOnce(athlete.frames);
  vi.mocked(createPoseRunner).mockResolvedValue(run);
  const mount = () => renderWithProviders(<CameraDrillPage />, { client, path: '/drills?athlete=subject' });
  async function upload(label: string, action: string, name: string) {
    const button = await screen.findByRole('button', { name: label });
    const region = button.closest('section')!;
    const input = region.querySelector('input[type=file]')!;
    fireEvent.change(input, { target: { files: [new File(['media'], name, { type: 'video/mp4' })] } });
    await waitFor(() => expect(region.querySelector('video[src]')).toBeTruthy());
    const video = region.querySelector('video[src]')!;
    Object.defineProperties(video, {
      duration: { value: 2.6 },
      videoWidth: { value: 1600 },
      videoHeight: { value: 1000 },
    });
    fireEvent.loadedData(video);
    fireEvent.click(screen.getByRole('button', { name: action }));
  }
  const first = mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Teach from a coach video' }));
  await upload('Choose coach video', 'Learn this movement', 'coach.mp4');
  fireEvent.change(await screen.findByLabelText('Exercise name'), { target: { value: 'Practice press' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save exercise and check an athlete' }));
  await screen.findByText('Practice press is saved and ready for an athlete video.');
  expect(calls.filter((c) => c.path.endsWith('drill-access'))).toHaveLength(0);
  first.unmount();
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Check an athlete video' }));
  fireEvent.change(screen.getByLabelText('Saved exercise'), { target: { value: 'saved' } });
  await upload('Choose athlete video', 'Check this video', 'athlete.mp4');
  await screen.findByRole('button', { name: /Try 1 · Matched the exercise/ });
  expect(screen.getByRole('button', { name: /Try 2 · Movement to review/ })).toBeVisible();
  expect(screen.getByText(/The exercise asks for/)).toBeVisible();
  expect(calls.filter((c) => c.path.endsWith('drill-access'))).toHaveLength(3);
  expect(run.mock.calls.map((c) => c[0].getAttribute('src'))).toEqual(['blob:video-1', 'blob:video-2']);
});
