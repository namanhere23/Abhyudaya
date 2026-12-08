import { z } from 'zod';
import type { StrategyReport } from '@khel/core';
import type { Env } from '../../env';
const claim = z.enum([
  'target_exceeds_bound',
  'program_incomplete',
  'review_evidence',
  'capacity_limited',
  'confirm_entries',
]);
export type Claim = z.infer<typeof claim>;
export async function explain(
  report: StrategyReport,
  focus: 'target' | 'evidence' | 'resources',
  env: Env,
  transport: typeof fetch = fetch,
) {
  const available: Claim[] = [];
  if (report.deficit !== null && report.deficit > 0) available.push('target_exceeds_bound');
  if (report.ceiling === null) available.push('program_incomplete');
  if (report.categories.some((c) => !c.rows.length || c.category.reference === null))
    available.push('review_evidence');
  if (
    report.categories.some(
      (c) =>
        c.rows.filter((r) => r.shortfall !== null && r.allocated).length <
        Math.min(c.category.entryLimit, c.rows.filter((r) => r.shortfall !== null).length),
    )
  )
    available.push('capacity_limited');
  available.push('confirm_entries');
  const fallback = { mode: 'template' as const, claims: available };
  if (!env.META_API_KEY || !env.META_STRATEGY_ENABLED) return fallback;
  try {
    const res = await transport('https://api.meta.ai/v1/chat/completions', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: { Authorization: 'Bearer ' + env.META_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.META_STRATEGY_MODEL ?? env.META_COACHING_MODEL,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'developer',
            content:
              'Order the supplied claim IDs to answer the planning focus. Return only {"claims":[...]} containing every supplied ID exactly once.',
          },
          { role: 'user', content: JSON.stringify({ focus, available }) },
        ],
      }),
    });
    if (!res.ok) return fallback;
    const body = z
      .object({
        choices: z.array(z.object({ message: z.object({ content: z.string().max(1200) }) })).nonempty(),
      })
      .parse(await res.json());
    const { claims } = z
      .object({ claims: z.array(claim).max(5) })
      .strict()
      .parse(JSON.parse(body.choices[0]!.message.content));
    if (claims.length !== available.length || !available.every((c) => claims.includes(c))) return fallback;
    return { mode: 'meta' as const, claims };
  } catch {
    return fallback;
  }
}
