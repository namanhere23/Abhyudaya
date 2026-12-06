/** A battery as the resolver sees it (from the database, or from the phone's reference pack). */
export interface BatteryCandidate {
  id: string;
  code: string;
  sportId: string | null;
  sex: string | null;
  ageMin: number;
  ageMax: number;
  priority: number;
  active: boolean;
}

/**
 * The battery an athlete takes (FR-ASM-02): of the active batteries whose sport, sex and age range fit, the
 * one with the highest priority. A sport-specific battery beats a general one at the same priority, so the
 * state general battery is the fallback. Ages are decimal years; both ends of the range are inclusive.
 */
export function resolveBattery<T extends BatteryCandidate>(
  batteries: readonly T[],
  athlete: { age: number; sex: string; sportId: string | null },
): T | null {
  const fits = batteries.filter(
    (b) =>
      b.active &&
      (b.sportId === null || b.sportId === athlete.sportId) &&
      (b.sex === null || b.sex === athlete.sex) &&
      athlete.age >= b.ageMin &&
      athlete.age <= b.ageMax,
  );
  fits.sort(
    (a, b) =>
      b.priority - a.priority ||
      Number(b.sportId !== null) - Number(a.sportId !== null) ||
      Number(b.sex !== null) - Number(a.sex !== null) ||
      a.code.localeCompare(b.code),
  );
  return fits[0] ?? null;
}
