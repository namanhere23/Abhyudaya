import { z } from 'zod';

/** Technical ceiling on a video request body; the configured `video.max_upload_mb` is checked in the service. */
export const VIDEO_BODY_LIMIT = 64 * 1024 * 1024;

const kind = z.enum(['jump', 'reps', 'sprint']);

export const videoUpload = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(['video/mp4', 'video/webm', 'video/quicktime']),
  dataBase64: z
    .string()
    .min(4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Not base64'),
});

export const videoInput = z.object({
  testCode: z.string().min(1).max(40),
  frameRate: z.number().positive().max(1000),
  durationMs: z
    .number()
    .int()
    .positive()
    .max(10 * 60 * 1000)
    .optional(),
  uploadReason: z.enum(['verification', 'sample', 'review']).optional(),
  upload: videoUpload.optional(),
});

export const analysisInput = z
  .object({
    /** One value per frame: foot height (jump), joint angle (reps) or position along the track (sprint). */
    signal: z.array(z.number().finite().nullable()).min(3).max(20_000),
    hipOffsets: z.array(z.number().min(-0.5).max(0.5).nullable()).max(20_000).optional(),
    modelVersion: z.string().min(1).max(80),
    /** Sprint lines in the signal's unit, when the reviewer marked them on the video. */
    lines: z.array(z.number().finite()).min(2).max(12).optional(),
  })
  .refine((body) => !body.hipOffsets || body.hipOffsets.length === body.signal.length, {
    path: ['hipOffsets'],
    message: 'Provide one hip offset per sampled frame',
  });

export const confirmInput = z.object({
  measuredOn: z.iso.date().optional(),
  confirmedOutlier: z.boolean().optional(),
});

export const annotationInput = z.object({
  frame: z.number().int().min(0),
  kind: z.enum(['line', 'angle', 'text']),
  data: z.record(z.string(), z.unknown()),
});

export const videoView = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  testCode: z.string(),
  frameRate: z.number(),
  durationMs: z.number().nullable(),
  uploadReason: z.string().nullable(),
  hasFile: z.boolean(),
  resultId: z.uuid().nullable(),
  retentionUntil: z.string(),
  createdAt: z.string(),
});

export const analysisView = z.object({
  id: z.uuid(),
  videoId: z.uuid(),
  kind,
  modelVersion: z.string(),
  frameRate: z.number(),
  value: z.number(),
  outputs: z.record(z.string(), z.unknown()),
  confidence: z.number(),
  confirmed: z.boolean(),
  resultId: z.uuid().nullable(),
  confirmedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const annotationView = z.object({
  id: z.uuid(),
  frame: z.number(),
  kind: z.enum(['line', 'angle', 'text']),
  data: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});

export const videoDetail = videoView.extend({
  analyses: z.array(analysisView),
  annotations: z.array(annotationView),
});

export const setupView = z.object({
  consentPurpose: z.string().nullable(),
  analysis: z.record(
    z.string(),
    z.object({
      kind,
      joint: z.enum(['elbow', 'hip', 'knee']).optional(),
      low: z.number().optional(),
      high: z.number().optional(),
      minRepMs: z.number().optional(),
      lines: z.array(z.number()).optional(),
    }),
  ),
  minFps: z.record(z.string(), z.number()),
  poseModel: z.object({ modelUrl: z.string(), wasmUrl: z.string(), version: z.string() }),
  retention: z.object({ deviceDays: z.number(), serverDays: z.number() }),
  maxUploadMb: z.number(),
});
