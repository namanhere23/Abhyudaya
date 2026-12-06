/**
 * Khel UI semantic tokens for the app. Same names and values as the web's `apps/web/src/styles/tokens.css`
 * (light, dark, outdoor); `tokens.test.ts` fails if the two drift.
 */
export interface Palette {
  page: string;
  surface: string;
  surfaceSunken: string;
  line: string;
  lineStrong: string;
  ink: string;
  inkMuted: string;
  inkSubtle: string;
  inkInverse: string;
  action: string;
  actionSoft: string;
  actionInk: string;
  focus: string;
  rail: string;
  insight: string;
  insightSoft: string;
  danger: string;
  dangerSoft: string;
  statusGood: string;
  statusGoodSoft: string;
  statusWatch: string;
  statusWatchSoft: string;
  statusSerious: string;
  statusSeriousSoft: string;
  statusNone: string;
  statusNoneSoft: string;
}

export const light: Palette = {
  page: '#f8fafc',
  surface: '#ffffff',
  surfaceSunken: '#f1f5f9',
  line: '#e2e8f0',
  lineStrong: '#cbd5e1',
  ink: '#0f172a',
  inkMuted: '#475569',
  inkSubtle: '#64748b',
  inkInverse: '#ffffff',
  action: '#1e3a8a',
  actionSoft: '#eef2fc',
  actionInk: '#ffffff',
  focus: '#1e40af',
  rail: '#172554',
  insight: '#b45309',
  insightSoft: '#fffbeb',
  danger: '#b91c1c',
  dangerSoft: '#fee2e2',
  statusGood: '#15803d',
  statusGoodSoft: '#dcfce7',
  statusWatch: '#a16207',
  statusWatchSoft: '#fef9c3',
  statusSerious: '#c2410c',
  statusSeriousSoft: '#ffedd5',
  statusNone: '#475569',
  statusNoneSoft: '#f1f5f9',
};

export const dark: Palette = {
  ...light,
  page: '#0b1426',
  surface: '#121d33',
  surfaceSunken: '#0e182b',
  line: '#24324d',
  lineStrong: '#33456a',
  ink: '#e7ecf5',
  inkMuted: '#a3b0c6',
  inkSubtle: '#8593ab',
  action: '#8fb0ff',
  actionSoft: '#1a2a52',
  actionInk: '#0f1b3d',
  focus: '#8fb0ff',
  rail: '#0c1530',
  insight: '#fbbf24',
  insightSoft: '#2a2110',
  danger: '#f87171',
  dangerSoft: '#3a1717',
  statusGood: '#4ade80',
  statusGoodSoft: '#10301d',
  statusWatch: '#facc15',
  statusWatchSoft: '#2f2a0b',
  statusSerious: '#fb923c',
  statusSeriousSoft: '#35200f',
  statusNone: '#a3b0c6',
  statusNoneSoft: '#1b2740',
};

/** High contrast for bright sunlight on a ground (PRD §13.5). */
export const outdoor: Palette = {
  ...light,
  page: '#ffffff',
  line: '#94a3b8',
  lineStrong: '#334155',
  ink: '#000000',
  inkMuted: '#1e293b',
  inkSubtle: '#334155',
  action: '#0f1b3d',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { card: 8, input: 6, pill: 999 } as const;
/** Minimum touch target (PRD §13.5: 48 dp on mobile). */
export const TOUCH = 48;
export const type = { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, xxl: 28 } as const;
