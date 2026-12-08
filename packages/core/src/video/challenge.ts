import { z } from 'zod';
import { comparisonRules, comparisonView, cueId } from './breakthrough';
export const cueOption = z.object({ cue: cueId, reps: z.array(z.number().int().positive()).min(1) });
export const challengeTrial = z.object({
  analysisId: z.uuid(),
  videoId: z.uuid(),
  tried: z.boolean(),
  fps: z.number().positive(),
  comparison: comparisonView,
});
export const challengeDetails = z.object({
  library: z.literal(1),
  source: z.enum(['meta', 'rules']),
  options: z.array(cueOption),
  suggested: cueId,
  selected: cueId.nullable(),
  rules: comparisonRules,
  trials: z.array(challengeTrial),
});
export type ChallengeDetails = z.infer<typeof challengeDetails>;
export const challengeState = z.enum(['proposed', 'approved', 'evaluated', 'dismissed']);
export const challengeView = challengeDetails.extend({
  id: z.uuid(),
  baselineId: z.uuid(),
  videoId: z.uuid(),
  fps: z.number(),
  createdAt: z.string(),
  approvedAt: z.string().nullable(),
  state: challengeState,
});
export type PushUpChallenge = z.infer<typeof challengeView>;
export const recordingOption = z.object({
  analysisId: z.uuid(),
  videoId: z.uuid(),
  createdAt: z.string(),
  hasFile: z.boolean(),
  attempts: z.number().int(),
});
export const challengeBoard = z.object({
  challenges: z.array(challengeView),
  recordings: z.array(recordingOption),
});
export type ChallengeBoard = z.infer<typeof challengeBoard>;
