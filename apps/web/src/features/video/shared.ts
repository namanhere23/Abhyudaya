import type { TFunction } from 'i18next';
import type { ApiError, VideoSetup } from '@khel/api-client';

/** A refusal from the server in the reviewer's language when we know its code, else the server's text. */
export function errorMessage(t: TFunction, e: ApiError): string {
  const code = e.problem?.code;
  const key = `video.errors.${code}`;
  return code && t(key) !== key ? t(key) : e.message;
}

/** "CMJ_VIDEO · Jump": the test code with the kind of analysis. */
export const testLabel = (t: TFunction, code: string, setup: VideoSetup) => {
  const kind = setup.analysis[code]?.kind;
  return t(`video.exercise.${code}`, { defaultValue: kind ? `${code} · ${t(`video.kind.${kind}`)}` : code });
};

/** Unit of the value each analysis produces, matching the tests' units. */
export const UNIT = { jump: 'cm', reps: '', sprint: 's' } as const;

/** Reads a file as base64 without the data-URL prefix. */
export function readBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(r.error);
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.readAsDataURL(file);
  });
}
