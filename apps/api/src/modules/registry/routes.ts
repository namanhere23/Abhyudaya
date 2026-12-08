import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, asc, desc, eq, lte } from 'drizzle-orm';
import {
  CONSENT_METHODS,
  CONSENT_PURPOSES,
  EMPLOYMENT_TYPES,
  FACILITY_CONDITIONS,
  INSTITUTION_TYPES,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { PolicyService } from '../../policy/service';
import { AthleteService } from './athletes';
import { athleteRoutes } from './athletes.routes';
import { CoachService } from './coaches';
import { correctionRoutes } from './corrections.routes';
import { todayIst } from './common';
import type { ConsentService } from './consent';
import { DuplicateService } from './duplicates';
import { EnrolmentService } from './enrolments';
import { importRoutes } from './import/routes';
import { InstitutionService } from './institutions';
import { placeRoutes } from './places.routes';
import { lookupsSchema } from './schemas';
import { SquadService } from './squads';

export interface RegistryServices {
  db: Db;
  policy: PolicyService;
  consent: ConsentService;
  duplicates: DuplicateService;
  enrolments: EnrolmentService;
  athletes: AthleteService;
  institutions: InstitutionService;
  coaches: CoachService;
  squads: SquadService;
}

/** Registry module (REG): athletes, guardians, coaches, institutions, squads, enrolments, consent, import. */
export async function registryRoutes(app: FastifyInstance) {
  const { db, policy, config, consent, qr } = app.services;
  const duplicates = new DuplicateService(db, config, policy);
  const enrolments = new EnrolmentService(db, policy);
  const svc: RegistryServices = {
    db,
    policy,
    consent,
    duplicates,
    enrolments,
    athletes: new AthleteService(db, policy, consent, duplicates, enrolments, qr),
    institutions: new InstitutionService(db, policy, config),
    coaches: new CoachService(db, policy, qr, config),
    squads: new SquadService(db, policy),
  };

  app.withTypeProvider<ZodTypeProvider>().get('/registry/lookups', {
    schema: {
      tags: ['registry'],
      summary:
        'Reference lists for registry forms: sports, places, facility types, reason codes, consent notice',
      response: { 200: lookupsSchema },
      security: [{ bearer: [] }],
    },
    config: { permission: 'authenticated' },
    handler: async () => {
      const [sports, divisions, districts, blocks, facilityTypes, reasons, notices] = await Promise.all([
        db
          .select({
            id: s.sports.id,
            code: s.sports.code,
            name: s.sports.name,
            nameHi: s.sports.nameHi,
            category: s.sports.category,
          })
          .from(s.sports)
          .where(eq(s.sports.active, true))
          .orderBy(asc(s.sports.name)),
        db
          .select({ id: s.divisions.id, name: s.divisions.name, nameHi: s.divisions.nameHi })
          .from(s.divisions)
          .orderBy(asc(s.divisions.name)),
        db
          .select({
            id: s.districts.id,
            name: s.districts.name,
            nameHi: s.districts.nameHi,
            lgdCode: s.districts.lgdCode,
            divisionId: s.districts.divisionId,
          })
          .from(s.districts)
          .orderBy(asc(s.districts.name)),
        db
          .select({
            id: s.blocks.id,
            name: s.blocks.name,
            nameHi: s.blocks.nameHi,
            districtId: s.blocks.districtId,
          })
          .from(s.blocks)
          .orderBy(asc(s.blocks.name)),
        db
          .select({
            code: s.facilityTypes.code,
            name: s.facilityTypes.name,
            nameHi: s.facilityTypes.nameHi,
            category: s.facilityTypes.category,
          })
          .from(s.facilityTypes)
          .orderBy(asc(s.facilityTypes.name)),
        db
          .select({
            category: s.reasonCodes.category,
            code: s.reasonCodes.code,
            labelEn: s.reasonCodes.labelEn,
            labelHi: s.reasonCodes.labelHi,
          })
          .from(s.reasonCodes)
          .where(eq(s.reasonCodes.active, true))
          .orderBy(asc(s.reasonCodes.sortOrder), asc(s.reasonCodes.labelEn)),
        // The notice in force: the latest whose effective date has arrived.
        db
          .select()
          .from(s.consentNotices)
          .where(and(lte(s.consentNotices.effectiveFrom, todayIst())))
          .orderBy(desc(s.consentNotices.effectiveFrom))
          .limit(1),
      ]);
      const reasonCodes: Record<string, { code: string; labelEn: string; labelHi: string }[]> = {};
      for (const { category, ...rest } of reasons) (reasonCodes[category] ??= []).push(rest);
      const n = notices[0];
      return {
        sports,
        divisions,
        districts,
        blocks,
        facilityTypes,
        reasonCodes,
        consentNotice: n
          ? { version: n.version, titleEn: n.titleEn, titleHi: n.titleHi, bodyEn: n.bodyEn, bodyHi: n.bodyHi }
          : null,
        institutionTypes: [...INSTITUTION_TYPES],
        employmentTypes: [...EMPLOYMENT_TYPES],
        facilityConditions: [...FACILITY_CONDITIONS],
        consentPurposes: [...CONSENT_PURPOSES],
        consentMethods: [...CONSENT_METHODS],
      };
    },
  });

  await athleteRoutes(app, svc);
  await placeRoutes(app, svc);
  await importRoutes(app, svc);
  await correctionRoutes(app, svc);
}
