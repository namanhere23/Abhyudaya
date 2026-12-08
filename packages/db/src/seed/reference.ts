import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../client';
import type { Role } from '@khel/core';
import * as s from '../schema';

export const REFERENCE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'seeds', 'reference');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
export const loadReferenceFile = (name: string): Json =>
  JSON.parse(readFileSync(join(REFERENCE_DIR, name), 'utf8'));

const REFERENCE_DATE = '2026-01-01';

/** Updates every column except the key on conflict (idempotent upsert). */
function excludedSet(cols: string[]) {
  return Object.fromEntries(cols.map((c) => [c, sql.raw(`excluded."${c}"`)]));
}

export interface ReferenceSeedStats {
  [table: string]: number;
}

/**
 * Loads (or refreshes) all reference data: geography, sports, tests, metrics, rules, gamification,
 * access matrix and configuration. Safe to run repeatedly; rows are matched by their natural codes.
 * Configuration values already changed by an administrator are NOT overwritten.
 */
export async function seedReference(db: Db): Promise<ReferenceSeedStats> {
  const stats: ReferenceSeedStats = {};
  const count = (k: string, n: number) => (stats[k] = (stats[k] ?? 0) + n);

  await db.transaction(async (tx) => {
    /* --------------------------- geography --------------------------- */
    const geo = loadReferenceFile('geography.json');
    for (const div of geo.divisions) {
      const [d] = await tx
        .insert(s.divisions)
        .values({ code: div.code, name: div.name, nameHi: div.nameHi })
        .onConflictDoUpdate({ target: s.divisions.code, set: excludedSet(['name', 'name_hi']) })
        .returning({ id: s.divisions.id });
      count('divisions', 1);
      for (const dist of div.districts) {
        await tx
          .insert(s.districts)
          .values({
            code: dist.code,
            name: dist.name,
            nameHi: dist.nameHi,
            divisionId: d!.id,
            isAspirational: Boolean(dist.aspirational),
            latitude: dist.lat,
            longitude: dist.lng,
          })
          .onConflictDoUpdate({
            target: s.districts.code,
            set: excludedSet(['name', 'name_hi', 'division_id', 'is_aspirational', 'latitude', 'longitude']),
          });
        count('districts', 1);
      }
    }

    /* ----------------------------- sports ----------------------------- */
    const sp = loadReferenceFile('sports.json');
    const sportIds = new Map<string, string>();
    for (const x of sp.sports) {
      const [row] = await tx
        .insert(s.sports)
        .values({
          code: x.code,
          name: x.name,
          nameHi: x.nameHi,
          category: x.category,
          isPriority: x.priority,
          headToHead: x.headToHead,
          icon: x.icon,
          ageCutoff: x.ageCutoff ?? '01-01',
        })
        .onConflictDoUpdate({
          target: s.sports.code,
          set: excludedSet(['name', 'name_hi', 'category', 'is_priority', 'head_to_head', 'icon']),
        })
        .returning({ id: s.sports.id });
      sportIds.set(x.code, row!.id);
      count('sports', 1);
    }
    for (const e of sp.events) {
      await tx
        .insert(s.sportEvents)
        .values({
          sportId: sportIds.get(e.sport)!,
          code: e.code,
          name: e.name,
          nameHi: e.nameHi,
          unit: e.unit,
          direction: e.direction,
          disciplineGroup: e.group,
          relatedTestCode: e.relatedTest ?? null,
        })
        .onConflictDoUpdate({
          target: s.sportEvents.code,
          set: {...excludedSet(['name', 'name_hi', 'unit', 'direction']), relatedTestCode: sql`coalesce(${s.sportEvents.relatedTestCode}, excluded.related_test_code)`},
        });
      count('sport_events', 1);
    }
    for (const f of sp.facilityTypes) {
      await tx
        .insert(s.facilityTypes)
        .values(f)
        .onConflictDoUpdate({
          target: s.facilityTypes.code,
          set: excludedSet(['name', 'name_hi', 'category']),
        });
      count('facility_types', 1);
    }
    for (const [sportCode, reqs] of Object.entries(
      sp.facilityRequirements as Record<string, Record<string, number>>,
    )) {
      for (const [facilityTypeCode, weight] of Object.entries(reqs)) {
        await tx
          .insert(s.facilityRequirements)
          .values({ sportId: sportIds.get(sportCode)!, facilityTypeCode, weight })
          .onConflictDoUpdate({
            target: [s.facilityRequirements.sportId, s.facilityRequirements.facilityTypeCode],
            set: excludedSet(['weight']),
          });
        count('facility_requirements', 1);
      }
    }
    for (const t of sp.sessionTemplates) {
      await tx
        .insert(s.sessionTemplates)
        .values({
          code: t.code,
          sportId: t.sport ? sportIds.get(t.sport)! : null,
          name: t.name,
          nameHi: t.nameHi,
          typeTags: t.tags,
          defaultMinutes: t.minutes,
          defaultRpe: t.rpe,
        })
        .onConflictDoUpdate({
          target: s.sessionTemplates.code,
          set: excludedSet(['name', 'name_hi', 'type_tags']),
        });
      count('session_templates', 1);
    }

    /* ------------------------------ tests ------------------------------ */
    const tl = loadReferenceFile('tests.json');
    for (const t of tl.tests) {
      const existing = await tx.select().from(s.tests).where(eq(s.tests.code, t.code));
      let testId = existing[0]?.id;
      if (!testId) {
        const [row] = await tx
          .insert(s.tests)
          .values({ code: t.code, currentVersion: 1 })
          .returning({ id: s.tests.id });
        testId = row!.id;
        await tx.insert(s.testVersions).values({
          testId,
          testCode: t.code,
          version: 1,
          nameEn: t.nameEn,
          nameHi: t.nameHi,
          quality: t.quality,
          unit: t.unit,
          direction: t.direction,
          decimals: t.decimals,
          protocolEn: t.protocolEn,
          protocolHi: t.protocolHi,
          equipment: t.equipment,
          attempts: t.attempts,
          scoringRule: t.scoringRule,
          plausibility: t.plausibility,
          typicalError: t.typicalError,
          minAge: t.minAge,
          maxAge: t.maxAge,
          methods: t.methods,
          isGrowth: t.isGrowth,
          videoKind: t.videoKind ?? null,
          sortOrder: tl.tests.indexOf(t),
          validFrom: REFERENCE_DATE,
        });
      }
      // Existing tests are versioned through the admin console (FR-ASM-01), never overwritten by the seed.
      count('tests', 1);
    }
    for (const b of tl.batteries) {
      const [row] = await tx
        .insert(s.batteries)
        .values({
          code: b.code,
          nameEn: b.nameEn,
          nameHi: b.nameHi,
          sportId: b.sport ? sportIds.get(b.sport)! : null,
          sex: b.sex ?? null,
          ageMin: b.ageMin,
          ageMax: b.ageMax,
          priority: b.priority,
        })
        .onConflictDoUpdate({
          target: s.batteries.code,
          set: excludedSet(['name_en', 'name_hi', 'sport_id', 'sex', 'age_min', 'age_max', 'priority']),
        })
        .returning({ id: s.batteries.id });
      await tx.delete(s.batteryTests).where(eq(s.batteryTests.batteryId, row!.id));
      await tx
        .insert(s.batteryTests)
        .values(
          b.tests.map((testCode: string, i: number) => ({ batteryId: row!.id, testCode, sortOrder: i })),
        );
      count('batteries', 1);
    }

    /* ----------------------------- metrics ----------------------------- */
    const mx = loadReferenceFile('metrics.json');
    for (const m of mx.definitions) {
      await tx
        .insert(s.metricDefinitions)
        .values(m)
        .onConflictDoUpdate({
          target: s.metricDefinitions.code,
          set: excludedSet([
            'name_en',
            'name_hi',
            'description_en',
            'description_hi',
            'icon',
            'color_token',
            'display_order',
          ]),
        });
      count('metric_definitions', 1);
    }
    const mappingCount = await tx.select({ n: sql<number>`count(*)::int` }).from(s.metricTestMappings);
    if ((mappingCount[0]?.n ?? 0) === 0) {
      await tx.insert(s.metricTestMappings).values(
        mx.mappings.map((m: Json) => ({
          metricCode: m.metric,
          testCode: m.test,
          weight: m.weight,
          sportCode: m.sport ?? null,
          ageMin: m.ageMin ?? 0,
          ageMax: m.ageMax ?? 99,
          validFrom: REFERENCE_DATE,
        })),
      );
    }
    count('metric_test_mappings', mx.mappings.length);
    for (const r of mx.focusAreaRules) {
      await tx
        .insert(s.focusAreaRules)
        .values({
          code: r.code,
          sportCode: r.sport,
          condition: r.condition,
          focusEn: r.focusEn,
          focusHi: r.focusHi,
          rationale: r.rationale,
        })
        .onConflictDoNothing();
      count('focus_area_rules', 1);
    }

    /* ------------------------------ rules ------------------------------ */
    const rules = loadReferenceFile('rules.json');
    for (const r of rules.alertRules) {
      await tx.insert(s.alertRules).values(r).onConflictDoNothing();
      count('alert_rules', 1);
    }
    for (const [category, codes] of Object.entries(rules.reasonCodes as Record<string, string[][]>)) {
      for (const [i, [code, labelEn, labelHi]] of codes.entries()) {
        await tx
          .insert(s.reasonCodes)
          .values({ category, code: code!, labelEn: labelEn!, labelHi: labelHi!, sortOrder: i })
          .onConflictDoUpdate({
            target: [s.reasonCodes.category, s.reasonCodes.code],
            set: excludedSet(['label_en', 'label_hi', 'sort_order']),
          });
        count('reason_codes', 1);
      }
    }
    await tx.insert(s.consentNotices).values(rules.consentNotice).onConflictDoNothing();
    count('consent_notices', 1);

    /* --------------------------- gamification --------------------------- */
    const gm = loadReferenceFile('gamification.json');
    for (const [i, b] of gm.badges.entries()) {
      await tx
        .insert(s.badgeDefinitions)
        .values({
          code: b.code,
          subjectType: b.subject,
          category: b.category,
          tier: b.tier,
          nameEn: b.nameEn,
          nameHi: b.nameHi,
          descriptionEn: b.descriptionEn,
          descriptionHi: b.descriptionHi,
          icon: b.icon,
          criteria: b.criteria,
          xp: b.xp,
          repeatable: b.repeatable ?? 'once',
          isMilestone: Boolean(b.milestone),
          sortOrder: i,
        })
        .onConflictDoNothing();
      count('badge_definitions', 1);
    }
    for (const [subjectType, levels] of Object.entries(
      gm.levels as Record<string, [number, string, string, number][]>,
    )) {
      for (const [level, nameEn, nameHi, minXp] of levels) {
        await tx
          .insert(s.levelDefinitions)
          .values({ subjectType: subjectType as 'athlete' | 'coach', level, nameEn, nameHi, minXp })
          .onConflictDoNothing();
        count('level_definitions', 1);
      }
    }
    for (const [i, l] of gm.leaderboards.entries()) {
      await tx
        .insert(s.leaderboardDefinitions)
        .values({
          code: l.code,
          subjectType: l.subject,
          nameEn: l.nameEn,
          nameHi: l.nameHi,
          descriptionEn: l.descriptionEn,
          descriptionHi: l.descriptionHi,
          measure: l.measure,
          measureCode: l.measureCode,
          scopeLevels: l.scopeLevels,
          period: l.period,
          minParticipants: l.minParticipants,
          verifiedOnly: l.verifiedOnly,
          visibility: l.visibility,
          sortOrder: i,
        })
        .onConflictDoNothing();
      count('leaderboard_definitions', 1);
    }

    /* ------------------------------ dashboards ------------------------------ */
    const dash = loadReferenceFile('dashboards.json');
    for (const [i, k] of dash.kpis.entries()) {
      await tx
        .insert(s.kpiDefinitions)
        .values({
          code: k.code,
          nameEn: k.nameEn,
          nameHi: k.nameHi,
          definitionEn: k.definitionEn,
          definitionHi: k.definitionHi,
          unit: k.unit,
          better: k.better,
          levels: k.levels,
          sortOrder: i,
        })
        .onConflictDoNothing();
      count('kpi_definitions', 1);
    }

    /* ------------------------- access + config ------------------------- */
    const access = loadReferenceFile('access.json');
    for (const [capability, byRole] of Object.entries(
      access.grants as Record<string, Record<string, string>>,
    )) {
      for (const [role, rule] of Object.entries(byRole)) {
        await tx
          .insert(s.capabilityGrants)
          .values({ role: role as Role, capability, rule })
          .onConflictDoUpdate({
            target: [s.capabilityGrants.role, s.capabilityGrants.capability],
            set: excludedSet(['rule']),
          });
        count('capability_grants', 1);
      }
    }
    const cfg = loadReferenceFile('config.json');
    for (const c of cfg.settings) {
      await tx
        .insert(s.configSettings)
        .values({ key: c.key, value: c.value, category: c.category, description: c.description })
        .onConflictDoNothing();
      count('config_settings', 1);
    }
  });
  return stats;
}
