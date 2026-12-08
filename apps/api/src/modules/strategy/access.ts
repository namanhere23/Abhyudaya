import type { FastifyInstance } from 'fastify';
import type { AuthUser } from '../../policy/types';

export async function planningEnabled({ env, config }: FastifyInstance['services'], u: AuthUser) {
  if (env.DEMO_MODE && u.demo) return true;
  if ((await config.get('feature.strategy')) !== true) return false;
  const positions = await config.get<unknown>('strategy.pilot_positions');
  return Array.isArray(positions) && positions.includes(u.positionId);
}
