import type { HandoverBoard, HandoverAnswer, HandoverNote } from '@khel/core/handovers';
import type { ApiClient } from './index';

export function handoverApi(client: ApiClient) {
  const url = (athlete: string) => '/athletes/' + athlete + '/handovers';
  return {
    board: (athlete: string, lang: string) => client.get<HandoverBoard>(url(athlete), { lang }),
    save: (athlete: string, id: string, version: number, notes: HandoverNote) =>
      client.put<{ id: string; version: number }>(url(athlete) + '/' + id, { notes, version }),
    publish: (athlete: string, id: string, version: number) =>
      client.post<{ id: string }>(url(athlete) + '/' + id + '/publish', { version }),
    acknowledge: (athlete: string, id: string) =>
      client.post<{ id: string }>(url(athlete) + '/' + id + '/read', {}),
    ask: (athlete: string, id: string, question: string, lang: string, useAi: boolean, history = false) =>
      client.post<HandoverAnswer>(url(athlete) + '/' + id + '/ask', { question, lang, useAi, history }),
  };
}
