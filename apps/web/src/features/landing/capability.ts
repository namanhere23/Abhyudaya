/**
 * Decides how much of the landing page's 3D story a device gets:
 *   full    desktop-class GPU: the full particle field
 *   lite    phones and modest machines: fewer particles, pixel ratio 1
 *   static  reduced motion, no WebGL, or data saver: an SVG poster, no animation at all
 */
export type MotionTier = 'full' | 'lite' | 'static';

export interface TierInput {
  reducedMotion: boolean;
  webgl: boolean;
  saveData: boolean;
  cores: number;
  memoryGb: number | undefined;
  width: number;
}

export function chooseTier(i: TierInput): MotionTier {
  if (i.reducedMotion || !i.webgl || i.saveData) return 'static';
  if (i.cores <= 4 || (i.memoryGb !== undefined && i.memoryGb <= 4) || i.width < 768) return 'lite';
  return 'full';
}

export const TIER_SETTINGS: Record<Exclude<MotionTier, 'static'>, { count: number; dpr: [number, number] }> = {
  full: { count: 16000, dpr: [1, 1.75] },
  lite: { count: 6500, dpr: [1, 1] },
};

function hasWebgl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Reads the browser's signals. Safe in tests (jsdom has no WebGL, so it reports `static`). */
export function detectTier(): MotionTier {
  if (typeof window === 'undefined') return 'static';
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return chooseTier({
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    webgl: hasWebgl(),
    saveData: Boolean(nav.connection?.saveData),
    cores: nav.hardwareConcurrency ?? 4,
    memoryGb: nav.deviceMemory,
    width: window.innerWidth,
  });
}
