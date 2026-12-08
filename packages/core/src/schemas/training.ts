import { z } from 'zod';
import { ATTENDANCE_STATUSES } from '../codes';
import { isoDateSchema } from './registry';
import { trainingSessionPayloadSchema } from './sync';

/** One mark in a bulk attendance save (the server keeps one row per session and athlete). */
export const attendanceMarkSchema = z.object({
  athleteId: z.uuid(),
  status: z.enum(ATTENDANCE_STATUSES),
  reason: z.string().max(500).nullable().optional(),
  rpe: z.number().min(0).max(10).nullable().optional(),
});
export type AttendanceMark = z.infer<typeof attendanceMarkSchema>;

/** `PUT /training/sessions/:id`: the session and any marks that changed, saved together. */
export const sessionSaveSchema = trainingSessionPayloadSchema.omit({ id: true }).extend({
  marks: z.array(attendanceMarkSchema).max(200).default([]),
  /** The version last read; a stale save is refused (412). */
  version: z.number().int().min(1).optional(),
});
export type SessionSave = z.infer<typeof sessionSaveSchema>;

export const approvalDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().trim().max(500).nullable().optional(),
});

const scale = z.number().int().min(1).max(5);
export const wellnessInputSchema = z.object({
  athleteId: z.uuid(),
  checkinDate: isoDateSchema,
  sleep: scale,
  fatigue: scale,
  soreness: scale,
  stress: scale,
  mood: scale,
  note: z.string().trim().max(1000).nullable().optional(),
});
export type WellnessInput = z.infer<typeof wellnessInputSchema>;

export const injuryInputSchema = z.object({
  athleteId: z.uuid(),
  occurredOn: isoDateSchema,
  bodyArea: z.string().min(1).max(40),
  type: z.string().min(1).max(40),
  trainingImpact: z.enum(['full', 'modified', 'none']),
  expectedReturnOn: isoDateSchema.nullable().optional(),
  medicalNotes: z.string().trim().max(4000).nullable().optional(),
});
export type InjuryInput = z.infer<typeof injuryInputSchema>;

export const injuryUpdateSchema = z.object({
  trainingImpact: z.enum(['full', 'modified', 'none']).optional(),
  expectedReturnOn: isoDateSchema.nullable().optional(),
  returnedOn: isoDateSchema.nullable().optional(),
  medicalNotes: z.string().trim().max(4000).nullable().optional(),
  version: z.number().int().min(1),
});
export type InjuryUpdate = z.infer<typeof injuryUpdateSchema>;

export const VOICE_TRANSCRIPT_MAX_LENGTH = 2000;
export const SESSION_CLIP_SECONDS = 30;
export const SESSION_AUDIO_RATE = 16_000;
/** Mono 16-bit PCM in a canonical 44-byte WAV header. */
export const SESSION_WAV_MAX_BYTES = 44 + SESSION_CLIP_SECONDS * SESSION_AUDIO_RATE * 2;
export const voiceAudioInputSchema = z.object({
  squadId: z.uuid(),
  locale: z.enum(['hi-IN', 'en-IN']),
  audio: z
    .string()
    .min(64)
    .max(4 * Math.ceil(SESSION_WAV_MAX_BYTES / 3))
    .base64(),
});
const voiceReplyFieldSchema = z.enum(['minutes', 'rpe', 'type', 'attendance']);
export type VoiceReplyField = z.infer<typeof voiceReplyFieldSchema>;
export const voiceParseInputSchema = z.object({
  squadId: z.uuid(),
  transcript: z.string().trim().min(1).max(VOICE_TRANSCRIPT_MAX_LENGTH),
  useMeta: z.boolean().optional(),
  replyTo: voiceReplyFieldSchema.optional(),
});
