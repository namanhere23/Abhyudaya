import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { MatchAnalysis, MatchFinding } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { Env } from '../../env';
import { AppError } from '../../lib/errors';
import { matchInsightsView, type MatchInsights } from './schemas';

type Language = 'en' | 'hi';
type Config = Pick<Env, 'META_API_KEY' | 'META_COACHING_MODEL'>;
type Row = typeof s.matchAnalyses.$inferSelect;

/** Bumped when the facts or the instruction change, so older cached text is written again. */
const PROMPT_VERSION = '1';

const unavailable = () =>
  new AppError(503, 'insights_unavailable', 'Coaching insights are temporarily unavailable');

/**
 * What the model may see: measurements, counts and the rule-based findings, keyed by player (P1, P2 …).
 * Never names, athlete IDs, institutions, dates or video: the text is written about tracked players, and
 * the coach knows who they are.
 */
export function matchFacts(sport: string, a: MatchAnalysis, findings: readonly MatchFinding[]) {
  const ends = { landing: 0, bounce: 0, lost: 0 };
  for (const r of a.rallies) ends[r.end] += 1;
  return {
    sport,
    durationS: a.durationS,
    court: { widthM: a.court.width, lengthM: a.court.length },
    confidence: a.confidence,
    warnings: a.warnings,
    players: a.players.map((p) => ({
      player: p.key,
      team: p.team,
      hand: p.hand,
      trackedPct: a.durationS ? Math.round((100 * p.movement.trackedS) / a.durationS) : 0,
      distanceM: p.movement.distanceM,
      highIntensityM: p.movement.highIntensityM,
      avgSpeedMs: p.movement.avgSpeedMs,
      maxSpeedMs: p.movement.maxSpeedMs,
      coveragePct: p.movement.coveragePct,
      hits: p.hits,
      shots: Object.fromEntries(Object.entries(p.shots).filter(([, n]) => n > 0)),
    })),
    rallies: { ...a.summary, ends },
    ball: a.ball && {
      trackedPct: a.ball.trackedPct,
      maxSpeedKmh: a.ball.maxSpeedKmh,
      maxHeightM: a.ball.maxHeightM,
      landingsIn: a.ball.landings.filter((l) => l.in).length,
      landingsOut: a.ball.landings.filter((l) => !l.in).length,
    },
    findings,
  };
}
export type MatchFacts = ReturnType<typeof matchFacts>;

export async function generateMatchInsights(config: Config, lang: Language, facts: MatchFacts) {
  if (!config.META_API_KEY) throw unavailable();
  const instruction = [
    'You are a coach reviewing a match that was measured from one fixed camera. Write a practical review for',
    'the coach of these players. Refer to players only by their keys (P1, P2 …).',
    'In summary, describe in two to four sentences how the match was played: rally length, movement load and',
    'anything that stands out. Mention numbers from the facts with their units.',
    'For each player give strengths, focus (the one thing to work on next, with the measured reason) and drill',
    '(one concrete practice drill for that focus, with sets or duration). Skip players with too little data.',
    'In team, compare partners or sides when it adds something, otherwise null.',
    'Shot types describe where the wrist was at contact and how fast the shuttle or ball left; they do not judge',
    "technique. Coverage is the share of the player's own half they stood in. High intensity is distance run",
    'above the sprint speed. When confidence is below 0.6 or warnings exist, say what may be missing.',
    'Do not invent measurements, injuries, emotions or tactics that the facts do not show.',
    'Use plain ' + (lang === 'hi' ? 'Hindi in Devanagari' : 'English') + ', about 150 to 250 words in total.',
    'Return only JSON: {"summary":"...","players":[{"player":"P1","strengths":"...","focus":"...","drill":"..."}],"team":null}.',
  ].join(' ');
  try {
    const response = await fetch('https://api.meta.ai/v1/chat/completions', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + config.META_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.META_COACHING_MODEL,
        messages: [
          { role: 'developer', content: instruction },
          { role: 'user', content: JSON.stringify(facts) },
        ],
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw unavailable();
    const body = z
      .object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) })
      .parse(await response.json());
    const insights = matchInsightsView.parse(JSON.parse(body.choices[0]!.message.content));
    // Only players that were measured; the model may not add or rename any.
    const known = new Set(facts.players.map((p) => p.player));
    return { ...insights, players: insights.players.filter((p) => known.has(p.player)) };
  } catch {
    throw unavailable();
  }
}

const cached = z.object({
  version: z.string(),
  insights: matchInsightsView,
  generatedAt: z.string(),
});

/** Writes match insights once per analysis, language and model, and keeps them on the analysis row. */
export class MatchCoach {
  private readonly pending = new Map<string, Promise<z.infer<typeof cached>>>();
  constructor(
    private readonly db: Db,
    private readonly config: Config,
  ) {}

  get available() {
    return !!this.config.META_API_KEY;
  }

  private get version() {
    return `${PROMPT_VERSION}/${this.config.META_COACHING_MODEL}`;
  }

  async read(row: Row, lang: Language, findings: readonly MatchFinding[]) {
    const saved = cached.safeParse(row.insights[lang]);
    if (saved.success && saved.data.version === this.version) return this.view(saved.data);
    const key = `${row.id}/${lang}/${row.revision}`;
    let job = this.pending.get(key);
    if (!job) {
      job = (async () => {
        const insights: MatchInsights = await generateMatchInsights(
          this.config,
          lang,
          matchFacts(row.sportCode, row.outputs, findings),
        );
        const entry = { version: this.version, insights, generatedAt: new Date().toISOString() };
        // One statement merges this language in, so English and Hindi written at once both stay; it
        // matches nothing if the players were relabelled meanwhile, so stale text is never kept.
        await this.db
          .update(s.matchAnalyses)
          .set({ insights: sql`${s.matchAnalyses.insights} || ${JSON.stringify({ [lang]: entry })}::jsonb` })
          .where(and(eq(s.matchAnalyses.id, row.id), eq(s.matchAnalyses.revision, row.revision)));
        return entry;
      })().finally(() => this.pending.delete(key));
      this.pending.set(key, job);
    }
    return this.view(await job);
  }

  private view(entry: z.infer<typeof cached>) {
    return {
      insights: entry.insights,
      model: entry.version.slice(entry.version.indexOf('/') + 1),
      generatedAt: entry.generatedAt,
    };
  }
}
