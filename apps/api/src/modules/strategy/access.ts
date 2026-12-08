import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import type { AuthUser } from '../../policy/types';
import { FeatureFlags } from '../config/flags';

export async function planningEnabled({ db, env, config }: FastifyInstance['services'], u: AuthUser) {
  let institutionId = u.scopeLevel === 'institution' ? u.scopeId : null;
  if (u.scopeLevel === 'squad' && u.scopeId) {
    const [squad] = await db
      .select({ institutionId: s.squads.institutionId })
      .from(s.squads)
      .where(eq(s.squads.id, u.scopeId));
    if (!squad) return false;
    institutionId = squad.institutionId;
  }
  const flags = new FeatureFlags(db, config);
  if (env.DEMO_MODE && u.demo) return (await flags.override('strategy', institutionId)) ?? true;
  if (!(await flags.enabled('strategy', institutionId))) return false;
  const positions = await config.get<unknown>('strategy.pilot_positions');
  return Array.isArray(positions) && positions.includes(u.positionId);
}
