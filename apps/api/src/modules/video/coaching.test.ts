import { describe, expect, it } from 'vitest';
import { coachingFacts } from './coaching';

describe('push-up coaching evidence', () => {
  it('uses recorded verdicts even when historical measurements and thresholds are unavailable', () => {
    expect(coachingFacts({ reps: [{ status: 'partial' }] })).toMatchObject({
      attempted: 1,
      accepted: 0,
      criteria: null,
      firstReps: [{ status: 'partial' }],
    });
    expect(coachingFacts({ reps: [] })).toBeNull();
    expect(coachingFacts({})).toBeNull();
  });

  it('sends bounded samples, full counts and only measurement fields', () => {
    const data = coachingFacts({
      reps: Array.from({ length: 45 }, (_, i) => ({
        status: i === 43 ? 'too_fast' : 'valid',
        durationMs: 200 + i,
        note: 'private',
      })),
      name: 'private',
    });
    expect(data?.attempted).toBe(45);
    expect(data?.accepted).toBe(44);
    expect(data?.firstReps).toHaveLength(20);
    expect(data?.lastReps).toHaveLength(5);
    expect(data?.lastReps.at(-2)?.status).toBe('too_fast');
    expect(JSON.stringify(data)).not.toContain('private');
  });
});
