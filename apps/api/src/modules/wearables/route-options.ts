import { z } from 'zod';
export const params = z.object({ id: z.uuid() });
export const access = (permission: string) => ({
  permission,
  idempotency: false as const,
  audit: { object: 'wearable_connection', sensitive: true },
});
