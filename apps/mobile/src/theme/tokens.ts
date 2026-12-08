/**
 * Abhyudaya UI semantic tokens for the app. Same names and values as the web's `apps/web/src/styles/tokens.css`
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
  page: '#f6f5f1',
  surface: '#ffffff',
  surfaceSunken: '#eeece6',
  line: '#e3e0d8',
  lineStrong: '#cfcbc1',
  ink: '#12141c',
  inkMuted: '#464954',
  inkSubtle: '#5b5e6a',
  inkInverse: '#ffffff',
  action: '#1b3a93',
  actionSoft: '#ebeffa',
  actionInk: '#ffffff',
  focus: '#2447b8',
  rail: '#0a1230',
  insight: '#b4500a',
  insightSoft: '#fff3e6',
  danger: '#b91c1c',
  dangerSoft: '#fee2e2',
  statusGood: '#15803d',
  statusGoodSoft: '#dcfce7',
  statusWatch: '#a16207',
  statusWatchSoft: '#fef9c3',
  statusSerious: '#c2410c',
  statusSeriousSoft: '#ffedd5',
  statusNone: '#464954',
  statusNoneSoft: '#eeece6',
};

export const dark: Palette = {
  ...light,
  page: '#070b1a',
  surface: '#0f1529',
  surfaceSunken: '#0b1022',
  line: '#222b47',
  lineStrong: '#2f3a5c',
  ink: '#eceef5',
  inkMuted: '#a7aec4',
  inkSubtle: '#8b92a9',
  action: '#93aeff',
  actionSoft: '#18244a',
  actionInk: '#0a1230',
  focus: '#93aeff',
  rail: '#050916',
  insight: '#f7a44a',
  insightSoft: '#2b1c0c',
  danger: '#f87171',
  dangerSoft: '#3a1717',
  statusGood: '#4ade80',
  statusGoodSoft: '#10301d',
  statusWatch: '#facc15',
  statusWatchSoft: '#2f2a0b',
  statusSerious: '#fb923c',
  statusSeriousSoft: '#35200f',
  statusNone: '#a7aec4',
  statusNoneSoft: '#18203a',
};

/** High contrast for bright sunlight on a ground (PRD §13.5). */
export const outdoor: Palette = {
  ...light,
  page: '#ffffff',
  line: '#8a8578',
  lineStrong: '#383b46',
  ink: '#000000',
  inkMuted: '#262833',
  inkSubtle: '#383b46',
  action: '#0a1230',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { card: 12, input: 8, pill: 999 } as const;
/** Minimum touch target (PRD §13.5: 48 dp on mobile). */
export const TOUCH = 48;
export const type = { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, xxl: 28 } as const;
