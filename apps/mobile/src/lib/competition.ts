import {
  competitionResultPayloadSchema,
  type CompetitionResultPayload,
  type Medal,
  type ReferenceCompetition,
  type ReferenceSportEvent,
  type SyncReferencePack,
} from '@khel/core';

/** Competitions results can be entered for: approved ones that have started, most recent first. */
export function entryCompetitions(pack: SyncReferencePack | null, today: string): ReferenceCompetition[] {
  return (pack?.competitions ?? [])
    .filter((c) => c.startOn <= today)
    .sort((a, b) => b.startOn.localeCompare(a.startOn) || a.name.localeCompare(b.name));
}

/** Events of the competition's sport. */
export function competitionEvents(
  pack: SyncReferencePack | null,
  competition: ReferenceCompetition | null | undefined,
): ReferenceSportEvent[] {
  if (!competition) return [];
  return (pack?.sportEvents ?? []).filter((e) => e.sportId === competition.sportId);
}

export interface ResultForm {
  competitionId: string | null;
  athleteId: string | null;
  eventId: string | null;
  ageCategory: string | null;
  /** As typed; a comma is read as the decimal point. */
  performance: string;
  rank: string;
  medal: Medal | null;
}

export type ResultFormError = 'needCompetition' | 'needAthlete' | 'needEvent' | 'needValue' | 'badNumber';

const parse = (v: string): number | null | typeof NaN => {
  const s = v.trim().replace(',', '.');
  if (s === '') return null;
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
};

/**
 * Turns the form into the `competition_result` write the server validates the same way (shared schema),
 * or names the first thing missing.
 */
export function buildCompetitionResult(
  form: ResultForm,
  id: string,
): { ok: true; payload: CompetitionResultPayload } | { ok: false; error: ResultFormError } {
  if (!form.competitionId) return { ok: false, error: 'needCompetition' };
  if (!form.athleteId) return { ok: false, error: 'needAthlete' };
  if (!form.eventId) return { ok: false, error: 'needEvent' };
  const performance = parse(form.performance);
  const rank = parse(form.rank);
  if (Number.isNaN(performance) || Number.isNaN(rank)) return { ok: false, error: 'badNumber' };
  if (rank !== null && (!Number.isInteger(rank) || rank < 1)) return { ok: false, error: 'badNumber' };
  if (performance === null && rank === null) return { ok: false, error: 'needValue' };
  const parsed = competitionResultPayloadSchema.safeParse({
    id,
    competitionId: form.competitionId,
    athleteId: form.athleteId,
    eventId: form.eventId,
    ageCategory: form.ageCategory,
    round: 'final',
    performance,
    rank,
    medal: form.medal,
  });
  return parsed.success ? { ok: true, payload: parsed.data } : { ok: false, error: 'badNumber' };
}
