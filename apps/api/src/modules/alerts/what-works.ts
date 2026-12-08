import { and, eq, gte, isNotNull, isNull, sql } from 'drizzle-orm';
import { ageCategoryAt, decimalAge, summariseInterventions, type WhatWorksCell } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { CaseService } from './cases';

interface WhatWorksConfig {
  minCases: number;
  lookbackDays: number;
  /** Age category upper limits, e.g. [12, 14, 16, 18, 21] → U12 … U21, OPEN. */
  ageCategories: number[];
}

export interface WhatWorksSummary {
  minCases: number;
  lookbackDays: number;
  cells: WhatWorksCell[];
}

const DAY = 86_400_000;

/**
 * Intervention outcomes on resolved cases the user may see (FR-ANL-12), by intervention type, the athlete's
 * sport and age category at the case opening. Only interventions carried out count. Descriptive only.
 */
export class WhatWorksService {
  constructor(
    private readonly db: Db,
    private readonly cases: CaseService,
    private readonly config: ConfigService,
  ) {}

  async summary(
    user: AuthUser,
    q: { sport?: string; ageBand?: string } = {},
    now = new Date(),
  ): Promise<WhatWorksSummary> {
    const cfg = await this.config.get<WhatWorksConfig>('alerts.what_works');
    const visible = await this.cases.visible(user);
    const c = s.cases;
    const i = s.interventions;
    const rows = await this.db
      .select({
        caseId: c.id,
        typeCode: i.typeCode,
        sport: sql<string>`coalesce(${s.sports.code}, '-')`,
        dob: s.athletes.dateOfBirth,
        opened: c.createdAt,
        closed: c.closedAt,
        outcome: c.outcomeCode,
      })
      .from(i)
      .innerJoin(c, eq(c.id, i.caseId))
      .innerJoin(s.athletes, eq(s.athletes.id, c.athleteId))
      .leftJoin(s.sports, eq(s.sports.id, s.athletes.primarySportId))
      .where(
        and(
          visible,
          eq(c.state, 'resolved'),
          isNotNull(c.closedAt),
          gte(c.closedAt, new Date(now.getTime() - cfg.lookbackDays * DAY)),
          eq(i.status, 'done'),
          isNull(i.deletedAt),
          q.sport ? eq(s.sports.code, q.sport) : undefined,
        ),
      );
    const outcomes = rows
      .map((r) => ({
        caseId: r.caseId,
        typeCode: r.typeCode,
        sport: r.sport,
        ageBand: ageCategoryAt(decimalAge(r.dob, r.opened.toISOString().slice(0, 10)), cfg.ageCategories),
        outcome: r.outcome,
        days: r.closed ? Math.max(0, Math.round((r.closed.getTime() - r.opened.getTime()) / DAY)) : null,
      }))
      .filter((r) => !q.ageBand || r.ageBand === q.ageBand);
    return {
      minCases: cfg.minCases,
      lookbackDays: cfg.lookbackDays,
      cells: summariseInterventions(outcomes, cfg.minCases),
    };
  }
}
