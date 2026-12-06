/**
 * Maturity offset (years from peak height velocity) and relative age (PRD §15.7, FR-ANL-04). Estimates
 * carry about half a year of error and are only shown within the equations' validated age range.
 */

export interface MaturityConfig {
  ageMin: number;
  ageMax: number;
  errorYears: number;
  /** Ages at PHV that separate early from on-time, and on-time from late, by sex. */
  ageAtPhv: Record<string, { early: number; late: number }>;
}

export interface Anthropometry {
  sex: string;
  /** Decimal age on the measurement date. */
  age: number;
  /** cm */
  height: number;
  /** cm; when missing, the Moore equation is used. */
  sittingHeight?: number | null;
  /** kg */
  weight?: number | null;
}

export interface MaturityEstimate {
  offsetYears: number;
  errorYears: number;
  method: 'mirwald' | 'moore';
  /** Age at peak height velocity implied by the offset. */
  ageAtPhv: number;
  category: 'early' | 'on_time' | 'late';
}

/**
 * Mirwald et al. (2002) maturity offset, with leg length = height − sitting height. Coefficients as
 * published for boys and girls.
 */
export function mirwaldOffset(
  a: Required<Pick<Anthropometry, 'sex' | 'age' | 'height'>> & { sittingHeight: number; weight: number },
): number {
  const leg = a.height - a.sittingHeight;
  const ratio = (a.weight / a.height) * 100;
  if (a.sex === 'M')
    return (
      -9.236 +
      0.0002708 * leg * a.sittingHeight -
      0.001663 * a.age * leg +
      0.007216 * a.age * a.sittingHeight +
      0.02292 * ratio
    );
  return (
    -9.376 +
    0.0001882 * leg * a.sittingHeight +
    0.0022 * a.age * leg +
    0.005841 * a.age * a.sittingHeight -
    0.002658 * a.age * a.weight +
    0.07693 * ratio
  );
}

/** Moore et al. (2015) simplified maturity offset from age and standing height only. */
export function mooreOffset(a: Pick<Anthropometry, 'sex' | 'age' | 'height'>): number {
  return a.sex === 'M' ? -7.999994 + 0.0036124 * a.age * a.height : -7.709133 + 0.0042232 * a.age * a.height;
}

/**
 * The maturity estimate, or null outside the validated age range or for a sex the equations do not cover.
 * Mirwald when sitting height and weight exist, otherwise Moore.
 */
export function estimateMaturity(a: Anthropometry, cfg: MaturityConfig): MaturityEstimate | null {
  if (a.age < cfg.ageMin || a.age > cfg.ageMax) return null;
  const cut = cfg.ageAtPhv[a.sex];
  if (!cut || !(a.height > 0)) return null;
  const full =
    typeof a.sittingHeight === 'number' &&
    a.sittingHeight > 0 &&
    typeof a.weight === 'number' &&
    a.weight > 0;
  const offset = full
    ? mirwaldOffset({
        sex: a.sex,
        age: a.age,
        height: a.height,
        sittingHeight: a.sittingHeight!,
        weight: a.weight!,
      })
    : mooreOffset(a);
  const ageAtPhv = a.age - offset;
  return {
    offsetYears: round(offset, 2),
    errorYears: cfg.errorYears,
    method: full ? 'mirwald' : 'moore',
    ageAtPhv: round(ageAtPhv, 2),
    category: ageAtPhv < cut.early ? 'early' : ageAtPhv > cut.late ? 'late' : 'on_time',
  };
}

/**
 * Biological age for a maturity-adjusted percentile: the typical age at PHV for the sex (midway between the
 * early and late cut-offs) plus the athlete's maturity offset. An early maturer is compared with older
 * athletes, a late maturer with younger ones.
 */
export function biologicalAge(offsetYears: number, sex: string, cfg: MaturityConfig): number | null {
  const cut = cfg.ageAtPhv[sex];
  if (!cut) return null;
  return round((cut.early + cut.late) / 2 + offsetYears, 2);
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
