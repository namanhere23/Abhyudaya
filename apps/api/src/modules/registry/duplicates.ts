import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import {
  findDuplicates,
  normalisePhone,
  type DuplicateConfig,
  type DuplicateMatch,
  type DuplicateSubject,
  type Sex,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';

export interface PoolAthlete extends DuplicateSubject {
  id: string;
  humanId: string;
  institutionName: string | null;
  districtName: string | null;
}

/** What a registrar sees about a possible duplicate; full details only when it is in their scope. */
export interface DuplicateCandidateView {
  athleteId: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  birthYear: number;
  sex: Sex;
  institutionName: string | null;
  districtName: string | null;
  score: number;
  reasons: string[];
  inScope: boolean;
}

const digits10 = (col: SQL | unknown) => sql`right(regexp_replace(${col}, '\\D', '', 'g'), 10)`;

/**
 * Duplicate detection on create and import (PRD FR-REG-03). Candidates are searched statewide (a child may
 * have registered at another centre); scoring is the shared core function with config weights.
 */
export class DuplicateService {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly policy: PolicyService,
  ) {}

  settings = (ex?: DbOrTx) => this.config.get<DuplicateConfig>('registry.duplicate', ex);

  /** Athletes who could match any subject: born within a year either side, or sharing a phone. */
  async pool(subjects: DuplicateSubject[], ex: DbOrTx = this.db): Promise<PoolAthlete[]> {
    if (!subjects.length) return [];
    const years = new Set<number>();
    for (const x of subjects) {
      const y = Number(x.dateOfBirth.slice(0, 4));
      years
        .add(y - 1)
        .add(y)
        .add(y + 1);
    }
    const phones = [
      ...new Set(
        subjects.flatMap((x) => (x.phones ?? []).map(normalisePhone)).filter((p): p is string => !!p),
      ),
    ];
    const yearList = sql.join(
      [...years].map((y) => sql`${y}`),
      sql`, `,
    );
    const phoneMatch = phones.length
      ? sql`or ${digits10(s.athletes.phone)} in ${phones}
            or exists (select 1 from guardians g where g.athlete_id = ${s.athletes.id} and g.deleted_at is null
                       and ${digits10(sql`g.phone`)} in ${phones})`
      : sql``;
    const rows = await ex
      .select({
        id: s.athletes.id,
        humanId: s.athletes.humanId,
        nameEn: s.athletes.nameEn,
        nameHi: s.athletes.nameHi,
        dateOfBirth: s.athletes.dateOfBirth,
        sex: s.athletes.sex,
        districtId: sql<string | null>`coalesce(${s.institutions.districtId}, ${s.athletes.homeDistrictId})`,
        institutionName: s.institutions.name,
        districtName: sql<
          string | null
        >`(select d.name from districts d where d.id = coalesce(${s.institutions.districtId}, ${s.athletes.homeDistrictId}))`,
        phones: sql<string[]>`array_remove(array_append(
          array(select g.phone from guardians g where g.athlete_id = ${s.athletes.id} and g.deleted_at is null),
          ${s.athletes.phone}), null)`,
      })
      .from(s.athletes)
      .leftJoin(s.institutions, eq(s.institutions.id, s.athletes.primaryInstitutionId))
      .where(
        and(
          sql`${s.athletes.deletedAt} is null and ${s.athletes.status} <> 'merged'`,
          sql`(extract(year from ${s.athletes.dateOfBirth})::int in (${yearList}) ${phoneMatch})`,
        ),
      );
    return rows;
  }

  async find(subject: DuplicateSubject, ex: DbOrTx = this.db): Promise<DuplicateMatch<PoolAthlete>[]> {
    return findDuplicates(subject, await this.pool([subject], ex), await this.settings(ex));
  }

  /** Matches shaped for the registrar, with in-scope flags. */
  async view(
    user: AuthUser,
    matches: DuplicateMatch<PoolAthlete>[],
    ex: DbOrTx = this.db,
  ): Promise<DuplicateCandidateView[]> {
    if (!matches.length) return [];
    const ids = matches.map((m) => m.candidate.id);
    const filter = (await this.policy.ruleFor(user.role, 'athletes.view', ex))
      ? await this.policy.athleteFilter(user, 'athletes.view', ex)
      : sql`false`;
    const visible = new Set(
      (
        await ex
          .select({ id: s.athletes.id })
          .from(s.athletes)
          .where(and(inArray(s.athletes.id, ids), filter))
      ).map((r) => r.id),
    );
    return matches.map(({ candidate: c, score, parts }) => ({
      athleteId: c.id,
      humanId: c.humanId,
      nameEn: c.nameEn,
      nameHi: c.nameHi ?? null,
      birthYear: Number(c.dateOfBirth.slice(0, 4)),
      sex: c.sex,
      institutionName: c.institutionName,
      districtName: c.districtName,
      score,
      reasons: [
        parts.name > 0 ? 'name' : null,
        parts.dob > 0 ? 'date_of_birth' : null,
        parts.phone > 0 ? 'phone' : null,
        parts.district > 0 ? 'district' : null,
      ].filter((x): x is string => !!x),
      inScope: visible.has(c.id),
    }));
  }
}
