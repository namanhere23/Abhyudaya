import { z } from 'zod';

export const handoverNote = z
  .object({
    worked: z.string().trim().max(1600),
    tried: z.string().trim().max(1600),
    checkNext: z.string().trim().max(1600),
  })
  .strict()
  .refine((n) => Boolean(n.worked || n.tried || n.checkNext), { message: 'Add at least one note.' });
export const handoverPacket = z.object({
  id: z.uuid(),
  author: z.string(),
  mine: z.boolean(),
  read: z.boolean(),
  readers: z.number().int().nonnegative(),
  publishedAt: z.string().nullable(),
  updatedAt: z.string(),
  version: z.number().int(),
  notes: handoverNote,
});
export const handoverSourceKind = z.enum(['worked', 'tried', 'checkNext', 'goal', 'assessment']);
export const handoverSource = z.object({
  id: z.string(),
  kind: handoverSourceKind,
  text: z.string(),
  date: z.string(),
});
export const handoverBoard = z.object({
  packets: z.array(handoverPacket),
  records: z.array(handoverSource),
  external: z.boolean(),
});
export const handoverAnswer = z.object({
  mode: z.enum(['model', 'local']),
  matches: z.array(handoverSource),
  open: z.boolean(),
  followUp: handoverSourceKind.nullable(),
});
export type HandoverSource = z.infer<typeof handoverSource>;
export type HandoverNote = z.infer<typeof handoverNote>;
export type HandoverPacket = z.infer<typeof handoverPacket>;
export type HandoverBoard = z.infer<typeof handoverBoard>;
export type HandoverAnswer = z.infer<typeof handoverAnswer>;
