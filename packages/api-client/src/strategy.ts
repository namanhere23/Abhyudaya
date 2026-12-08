import type { ChatTurn, ChatReply, RoadmapFocus, StrategyObjective, StrategyReport } from '@khel/core';
import type { ApiClient } from './index';
export interface StrategyAnalysis {
  report: StrategyReport;
  explanation: { mode: 'meta' | 'template'; claims: string[] };
}
export interface StrategyRevision {
  id: string;
  planId: string;
  revision: number;
  label: string;
  hasBaseline: boolean;
  objective: StrategyObjective;
}
export interface PreparationTask {
  code: string | null;
  id: string;
  label: string;
  dueOn: string;
  subject: string;
  baseline: number;
  unit: string;
  observedOn: string;
  completed: boolean;
  followup: { resultId: string; value: number; date: string; improvement: number } | null;
}
export function strategyApi(c: ApiClient) {
  return {
    chat: (turn: ChatTurn) => c.post<ChatReply>('/strategy/chat', turn),
    roadmapPdf: (competitionId: string, target: number, lang: string, focus: RoadmapFocus) =>
      c.download('/strategy/chat/pdf', { competitionId, target, lang, focus }),
    unlistedPdf: (custom: { name: string; date: string }, target: number, lang: string) =>
      c.download('/strategy/chat/unlisted-pdf', undefined, { custom, target, lang }),
    resources: (sportId: string) =>
      c.get<{
        coaches: { id: string; name: string; institutionId: string }[];
        venues: { id: string; name: string; type: string; institutionId: string }[];
      }>('/strategy/resources/' + sportId),
    runs: (id: string) =>
      c.get<{ id: string; state: 'queued' | 'running' | 'ready' | 'failed'; createdAt: string }[]>(
        '/strategy/revisions/' + id + '/runs',
      ),
    queue: (id: string, requestId: string) =>
      c.post<{ id: string }>('/strategy/revisions/' + id + '/runs', { requestId }),
    runReport: (id: string) => c.get<StrategyAnalysis>('/strategy/runs/' + id + '/report'),
    tasks: () => c.get<PreparationTask[]>('/strategy/tasks'),
    athlete: (id: string) => c.get<{ athleteId: string }>('/strategy/tasks/' + id + '/athlete'),
    complete: (id: string) => c.post('/strategy/tasks/' + id + '/complete', {}),
    reviews: () =>
      c.get<
        { id: string; revisionId: string; label: string; state: string; dueOn: string; canDecide: boolean }[]
      >('/strategy/reviews'),
    review: (id: string) =>
      c.get<{ report: StrategyReport; stale: boolean; reason: string | null }>('/strategy/reviews/' + id),
    submit: (id: string, dueOn: string) =>
      c.post<{ id: string }>('/strategy/revisions/' + id + '/submit', { dueOn }),
    decide: (id: string, approve: boolean, reason: string) =>
      c.post('/strategy/reviews/' + id + '/decision', { approve, reason }),
    pdf: (id: string, lang: string) => c.download('/strategy/reviews/' + id + '/pdf', { lang }),
    list: () => c.get<StrategyRevision[]>('/strategy/revisions'),
    baseline: (id: string) => c.get<StrategyAnalysis>('/strategy/revisions/' + id + '/baseline'),
    analyse: (objective: StrategyObjective, focus: 'target' | 'evidence' | 'resources', useMeta = false) =>
      c.post<StrategyAnalysis>('/strategy/analyse', { objective, focus, useMeta }),
    save: (objective: StrategyObjective, label: string, parentId?: string) =>
      c.post<Pick<StrategyRevision, 'id' | 'planId' | 'revision'>>('/strategy/revisions', {
        objective,
        label,
        parentId,
      }),
  };
}
