import { z } from 'zod';
import { FACILITY_CONDITIONS } from '@khel/core';

const num = z.number().nullable();
const condition = z.enum(FACILITY_CONDITIONS);

export const overviewQuery = z.object({
  districtId: z.uuid().optional(),
  institutionId: z.uuid().optional(),
});

export const overviewView = z.object({
  intervalDays: z.number(),
  summary: z.object({
    institutions: z.number(),
    meanIndex: num,
    items: z.number(),
    poor: z.number(),
    inspectionsDue: z.number(),
    openRequests: z.number(),
  }),
  conditionMix: z.record(z.string(), z.number()),
  trend: z.array(z.object({ period: z.string(), meanIndex: num })),
  institutions: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      nameHi: z.string().nullable(),
      districtId: z.string(),
      districtName: z.string(),
      index: num,
      sports: z.array(z.object({ sportCode: z.string(), index: num, missing: z.array(z.string()) })),
      items: z.array(
        z.object({
          id: z.string(),
          facilityTypeCode: z.string(),
          count: z.number(),
          condition,
          lastInspectedOn: z.string().nullable(),
          inspectionDue: z.boolean(),
        }),
      ),
      poor: z.number(),
      inspectionsDue: z.number(),
      openRequests: z.number(),
    }),
  ),
});

export const inspectionInput = z.object({
  inspectedOn: z.iso.date(),
  condition,
  notes: z.string().trim().max(1000).nullish(),
});
export const inspectionSaved = z.object({ id: z.uuid(), facilityId: z.uuid(), current: z.boolean() });
export const inspectionHistory = z.array(
  z.object({
    id: z.uuid(),
    inspectedOn: z.string(),
    condition,
    notes: z.string().nullable(),
    inspectorUserId: z.string().nullable(),
  }),
);
