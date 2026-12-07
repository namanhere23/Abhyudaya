import {
  ArrowUpRight,
  Award,
  CalendarCheck,
  ClipboardCheck,
  Crown,
  Dumbbell,
  Flame,
  Footprints,
  Gauge,
  GraduationCap,
  HeartPulse,
  LifeBuoy,
  Medal,
  Move,
  NotebookPen,
  RefreshCcw,
  Rocket,
  Search,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { BadgeTier } from '@khel/api-client';
import { fmtNumber } from '../../lib/format';

/** Badge icons by the name stored on each badge definition; unknown names fall back to a plain award. */
const ICONS: Record<string, LucideIcon> = {
  'arrow-up-right': ArrowUpRight,
  award: Award,
  'calendar-check': CalendarCheck,
  'clipboard-check': ClipboardCheck,
  crown: Crown,
  dumbbell: Dumbbell,
  flame: Flame,
  footprints: Footprints,
  gauge: Gauge,
  'graduation-cap': GraduationCap,
  'heart-pulse': HeartPulse,
  'life-buoy': LifeBuoy,
  medal: Medal,
  move: Move,
  'notebook-pen': NotebookPen,
  'refresh-ccw': RefreshCcw,
  rocket: Rocket,
  search: Search,
  sparkles: Sparkles,
  star: Star,
  target: Target,
  'trending-up': TrendingUp,
  trophy: Trophy,
  users: Users,
  zap: Zap,
};

export const iconFor = (name: string): LucideIcon => ICONS[name] ?? Award;

/** Tier ring colours: the two higher tiers use the insight accent, the others stay neutral. */
export const TIER_RING: Record<BadgeTier, string> = {
  bronze: 'ring-line-strong',
  silver: 'ring-ink-muted',
  gold: 'ring-insight',
  platinum: 'ring-action',
};

export const fmtValue = (v: number, decimals: number) => fmtNumber(v, decimals);

/** The middle value of a sorted list (for the anonymous spread a coach sees). */
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
