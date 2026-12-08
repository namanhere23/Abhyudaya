import { and, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { schema as s } from '@khel/db';
import type { AuthUser } from '../../policy/types';
import { subjectFilter } from './access';
/** Follow-up counts only. The planning report carries no physiological values. */
export async function wearableFollowups(
  services: FastifyInstance['services'],
  user: AuthUser,
  ids: string[],
) {
  if (
    !ids.length ||
    !['athlete', 'coach'].includes(user.role) ||
    !(await services.policy.ruleFor(user.role, 'wearables.view'))
  )
    return 0;
  const c = s.wearableConnections,
    a = s.athletes;
  const scope = await subjectFilter(services, user, 'wearables.view');
  const rows = await services.db
    .select({ id: c.id })
    .from(c)
    .innerJoin(a, eq(a.id, c.athleteId))
    .where(
      and(
        scope,
        inArray(a.id, ids),
        eq(c.reviewPending, true),
        user.role === 'coach' ? eq(c.coach, true) : undefined,
      ),
    );
  return rows.length;
}
