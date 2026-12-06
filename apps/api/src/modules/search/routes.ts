import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, asc, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { searchText } from '@khel/core';
import { schema as s } from '@khel/db';

const hit = z.object({
  id: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
});
const LIMIT = 8;

/**
 * Global search (top bar): athletes and coaches by name in either script or by permanent ID. Each list is
 * filtered by the caller's scope; a role without the view capability gets an empty list.
 */
export async function searchRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db, policy } = app.services;

  r.get('/search', {
    schema: {
      tags: ['search'],
      summary: 'Search athletes and coaches in your scope by name (English or Hindi) or ID',
      querystring: z.object({ q: z.string().trim().min(2).max(80) }),
      response: { 200: z.object({ athletes: z.array(hit), coaches: z.array(hit) }) },
      security: [{ bearer: [] }],
    },
    config: { permission: 'authenticated' },
    handler: async (req) => {
      const user = req.user!;
      const q = req.query.q;
      const folded = searchText(q);
      const stripWildcards = (v: string) => v.replace(/[%_\\]/g, '');
      const idLike = `${stripWildcards(q).toUpperCase()}%`;
      const nameLike = `%${stripWildcards(folded)}%`;
      const caps = await policy.capabilitiesFor(user.role);

      const athletes = caps['athletes.view']
        ? await db
            .select({
              id: s.athletes.id,
              humanId: s.athletes.humanId,
              nameEn: s.athletes.nameEn,
              nameHi: s.athletes.nameHi,
            })
            .from(s.athletes)
            .where(
              and(
                await policy.athleteFilter(user, 'athletes.view'),
                sql`${s.athletes.status} <> 'merged' and ${s.athletes.deletedAt} is null`,
                or(
                  ilike(s.athletes.humanId, idLike),
                  folded ? ilike(s.athletes.searchText, nameLike) : undefined,
                ),
              ),
            )
            .orderBy(asc(s.athletes.nameEn))
            .limit(LIMIT)
        : [];
      const coaches = caps['coaches.view']
        ? await db
            .select({
              id: s.coaches.id,
              humanId: s.coaches.humanId,
              nameEn: s.coaches.nameEn,
              nameHi: s.coaches.nameHi,
            })
            .from(s.coaches)
            .where(
              and(
                await policy.coachFilter(user, 'coaches.view'),
                or(
                  ilike(s.coaches.humanId, idLike),
                  folded ? ilike(s.coaches.searchText, nameLike) : undefined,
                ),
              ),
            )
            .orderBy(asc(s.coaches.nameEn))
            .limit(LIMIT)
        : [];
      return { athletes, coaches };
    },
  });
}
