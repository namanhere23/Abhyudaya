import type { DrillDraft, DrillRule } from '@khel/core/video/drill-rule';
import type { ApiClient } from './index';
export type NamedDrill = { title: string; rule: DrillRule };
export function drillApi(c: ApiClient) {
  return {
    list: () =>
      c.get<{
        starter: DrillRule;
        library: (NamedDrill & { id: string; createdAt: string })[];
        demo: boolean;
        aiAvailable: boolean;
      }>('/drills'),
    draft: (text: string, lang: 'en' | 'hi', current?: NamedDrill) =>
      c.post<DrillDraft>('/drills/draft', { text, lang, current }),
    save: (data: NamedDrill) => c.post<{ id: string }>('/drills', data),
    sample: () => c.get<{ fps: number; keyframes: [number, number][] }>('/drills/sample'),
    access: (athleteId: string) => c.get<{ allowed: true }>(`/athletes/${athleteId}/drill-access`),
  };
}
