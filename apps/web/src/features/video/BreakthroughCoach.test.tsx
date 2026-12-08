import { expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderWithProviders } from '../../test/render';
import { BreakthroughCoach } from './BreakthroughCoach';
import { i18n } from '../../lib/i18n';

const boardPath = '/athletes/athlete/push-up-challenges';
const baseline = {
  analysisId: 'baseline',
  videoId: 'first',
  createdAt: '2026-12-08T08:00:00Z',
  attempts: 5,
  hasFile: true,
};
const followup = {
  ...baseline,
  analysisId: 'followup',
  videoId: 'second',
  createdAt: '2026-12-08T09:00:00Z',
};
function coachBoard(approved: boolean, recordings = [baseline]) {
  return {
    poseModel: { version: 'pose', wasmUrl: 'wasm', modelUrl: 'model' },
    recordings,
    challenges: [
      {
        id: 'challenge',
        state: approved ? 'approved' : 'proposed',
        source: 'meta',
        createdAt: baseline.createdAt,
        approvedAt: approved ? '2026-12-08T08:30:00Z' : null,
        baselineId: baseline.analysisId,
        videoId: baseline.videoId,
        suggested: 'repeat',
        selected: approved ? 'repeat' : null,
        options: [{ cue: 'repeat', reps: [1, 2, 3, 4, 5] }],
        trials: [],
      },
    ],
  };
}
const coach = () => ({ status: 200, body: meFor('coach', { 'video.capture': 'own', 'video.view': 'own' }) });

it('offers a follow-up upload as soon as the coach approves the cue', async () => {
  await i18n.changeLanguage('en');
  let approved = false;
  const { client } = fakeApi(
    {
      'GET /me': coach,
      ['GET ' + boardPath]: () => ({ status: 200, body: coachBoard(approved) }),
      ['POST ' + boardPath + '/challenge/decision']: () => {
        approved = true;
        return { status: 200, body: { id: 'challenge' } };
      },
    },
    { signedIn: true },
  );
  const onRecord = vi.fn();
  renderWithProviders(<BreakthroughCoach athlete="athlete" onRecord={onRecord} />, { client });
  await userEvent.click(await screen.findByRole('button', { name: 'Approve cue' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Add follow-up video' }));
  expect(onRecord).toHaveBeenCalledOnce();
});

it('requires an explicit cue response for the selected follow-up recording', async () => {
  await i18n.changeLanguage('en');
  const second = { ...followup, analysisId: 'third-analysis', videoId: 'third' };
  const { client, calls } = fakeApi(
    {
      'GET /me': coach,
      ['GET ' + boardPath]: () => ({ status: 200, body: coachBoard(true, [baseline, followup, second]) }),
      ['POST ' + boardPath + '/challenge/follow-up']: () => ({ status: 200, body: { id: 'challenge' } }),
    },
    { signedIn: true },
  );
  renderWithProviders(<BreakthroughCoach athlete="athlete" />, { client });
  const compare = await screen.findByRole('button', { name: 'Compare the sets' });
  expect(compare).toBeDisabled();
  await userEvent.click(screen.getByRole('radio', { name: 'Yes' }));
  expect(compare).toBeEnabled();
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Follow-up set' }), second.analysisId);
  expect(compare).toBeDisabled();
  await userEvent.click(screen.getByRole('radio', { name: 'No' }));
  await userEvent.click(compare);
  await waitFor(() =>
    expect(calls).toContainEqual({
      method: 'POST',
      path: boardPath + '/challenge/follow-up',
      body: { analysisId: second.analysisId, tried: false },
    }),
  );
});

it('keeps measured timestamps and counts available when replay footage is unavailable', async () => {
  await i18n.changeLanguage('en');
  const base = '/portal/athletes/athlete/push-up-challenges';
  const example = {
    rep: 3,
    before: { startFrame: 32, bottomFrame: 45, endFrame: 64 },
    after: { startFrame: 40, bottomFrame: 60, endFrame: 84 },
    focus: 1,
    beforeIssue: true,
    afterIssue: false,
  };
  const { client, calls } = fakeApi(
    {
      'GET /me': () => ({ status: 200, body: meFor('athlete', { 'portal.view': 'own' }) }),
      ['GET ' + base]: () => ({
        status: 200,
        body: {
          recordings: [],
          poseModel: { version: 'pose', wasmUrl: 'wasm', modelUrl: 'model' },
          challenges: [
            {
              id: 'exp',
              state: 'evaluated',
              baselineId: 'a',
              videoId: 'v1',
              fps: 30,
              modelVersion: 'pose',
              suggested: 'hipsLow',
              selected: 'hipsLow',
              options: [{ cue: 'hipsLow', reps: [3] }],
              trials: [
                {
                  videoId: 'v2',
                  fps: 60,
                  tried: true,
                  comparison: {
                    outcome: 'improved',
                    reason: 'comparable',
                    matched: 3,
                    before: 1,
                    after: 0,
                    excluded: 0,
                    attempts: [{ rep: 3, before: true, after: false }],
                    example,
                  },
                },
              ],
            },
          ],
        },
      }),
    },
    { signedIn: true },
  );
  renderWithProviders(<BreakthroughCoach athlete="athlete" portal />, { client });
  expect((await screen.findByText('Matched attempts')).nextElementSibling).toHaveTextContent('3');
  expect(screen.getByText('Flagged before').nextElementSibling).toHaveTextContent('1');
  expect(screen.getByText('Flagged after').nextElementSibling).toHaveTextContent('0');
  expect(screen.queryByRole('button', { name: 'Approve cue' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByText('Compare each attempt'));
  expect(within(screen.getByRole('table')).getByText('Flagged')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Breakthrough Replay' }));
  const replay = screen.getByRole('region', { name: 'Breakthrough Replay' });
  expect(within(replay).getByText(/attempt 3.*1.50 s.*1.00 s/i)).toBeInTheDocument();
  expect(await within(replay).findAllByText(/clip is unavailable/i)).toHaveLength(2);
  expect(within(replay).getByRole('button', { name: 'Play narrated replay' })).toBeDisabled();
  expect(calls.filter((c) => c.path.includes('/file/')).map((c) => c.path)).toEqual([
    base + '/exp/file/v1',
    base + '/exp/file/v2',
  ]);
});
