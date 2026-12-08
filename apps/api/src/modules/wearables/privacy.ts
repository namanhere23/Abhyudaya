import { eq } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
export const privateWearableTables = ['wearable_connections', 'wearable_readings', 'wearable_credentials'];
export async function eraseWearableData(tx: DbOrTx, athleteId: string) {
  await tx.delete(s.wearableConnections).where(eq(s.wearableConnections.athleteId, athleteId));
}
