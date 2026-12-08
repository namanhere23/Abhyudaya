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
  /** Form-control boundaries: 3:1 or more against the surface (WCAG 1.4.11). */
  lineInput: string;
  ink: string;
  inkMuted: string;
  inkSubtle: string;
  inkInverse: string;
  action: string;
  actionSoft: string;
  actionInk: string;
  focus: string;
  rail: string;
  railInk: string;
  /** Brand signature (the sun, the tricolour rule): decoration only, never text or status. */
  brandSaffron: string;
  brandGreen: string;
  brandGlow: string;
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
  lineInput: '#8a8578',
  ink: '#12141c',
  inkMuted: '#464954',
  inkSubtle: '#5b5e6a',
  inkInverse: '#ffffff',
  action: '#1b3a93',
  actionSoft: '#ebeffa',
  actionInk: '#ffffff',
  focus: '#2447b8',
  rail: '#0a1230',
  railInk: '#b6bfdc',
  brandSaffron: '#f08a24',
  brandGreen: '#128a4a',
  brandGlow: '#f7a44a',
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
  lineInput: '#5a6590',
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
  lineInput: '#262833',
  ink: '#000000',
  inkMuted: '#262833',
  inkSubtle: '#383b46',
  action: '#0a1230',
};

/** 4 dp grid. Screen gutter `lg`, sections `xl` apart, rows `md` apart. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
/** 8 inputs, 12 cards and buttons, 20 sheets and the keypad panel, pill for status. */
export const radius = { input: 8, card: 12, sheet: 20, pill: 999 } as const;
/** Minimum touch target (PRD §13.5: 48 dp on mobile). */
export const TOUCH = 48;
/** Font sizes. Text roles in `typography.ts` pair these with weights and per-script line heights. */
export const type = { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, xxl: 28, display: 36 } as const;

/** Motion (APP_REDESIGN.md §2.7): press, state change, screen. Springs only for what the finger moves. */
export const motion = { press: 120, state: 200, screen: 320, celebrate: 900 } as const;
