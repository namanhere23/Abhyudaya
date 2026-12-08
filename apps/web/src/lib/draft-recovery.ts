import { useEffect, useRef, useState } from 'react';

/** Tab-local recovery only. No OTP, free text, contact or medical data is accepted by the feature serializers. */
export const DRAFT_PREFIX = 'kp.web-draft.v1:';
// A browser recovery retention limit, not a sports/business threshold.
export const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export function readDraft<T>(key: string, validate: (value: unknown) => value is T): T | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_PREFIX + key);
    if (!raw) return null;
    const envelope: unknown = JSON.parse(raw);
    if (!envelope || typeof envelope !== 'object') {
      removeDraft(key);
      return null;
    }
    const e = envelope as Record<string, unknown>;
    if (
      e.version !== 1 ||
      typeof e.expiresAt !== 'number' ||
      !Number.isFinite(e.expiresAt) ||
      e.expiresAt <= Date.now() ||
      e.expiresAt > Date.now() + DRAFT_MAX_AGE_MS ||
      !validate(e.value)
    ) {
      removeDraft(key);
      return null;
    }
    return e.value;
  } catch {
    removeDraft(key);
    return null;
  }
}
export function writeDraft<T>(key: string, value: T): boolean {
  try {
    sessionStorage.setItem(
      DRAFT_PREFIX + key,
      JSON.stringify({ version: 1, expiresAt: Date.now() + DRAFT_MAX_AGE_MS, value }),
    );
    return true;
  } catch {
    return false;
  }
}
export function removeDraft(key: string): void {
  try {
    sessionStorage.removeItem(DRAFT_PREFIX + key);
  } catch {
    /* storage may be disabled */
  }
}

export function useDraftRecovery<T>({
  owner,
  entity,
  value,
  initial,
  serialize,
  validate,
  enabled = true,
}: {
  owner: string;
  entity: string;
  value: T;
  initial: T;
  serialize: (value: T) => T;
  validate: (value: unknown) => value is T;
  enabled?: boolean;
}) {
  const key = `${owner}:${entity}`;
  const [pending, setPending] = useState<T | null>(null);
  const [saved, setSaved] = useState(false);
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial));
  const currentKey = useRef('');
  const cleared = useRef(false);
  const dirty = JSON.stringify(value) !== baseline;
  useEffect(() => {
    if (currentKey.current === key) return;
    currentKey.current = key;
    cleared.current = false;
    setPending(owner && enabled ? readDraft<T>(key, validate) : null);
    setBaseline(JSON.stringify(initial));
  }, [key, owner, enabled, initial, validate]);
  useEffect(() => {
    if (!owner || !enabled || !dirty || pending || cleared.current) return;
    setSaved(writeDraft(key, serialize(value)));
  }, [owner, enabled, dirty, pending, key, value, serialize]);
  const clear = () => {
    cleared.current = true;
    removeDraft(key);
    setPending(null);
    setSaved(false);
    setBaseline(JSON.stringify(value));
  };
  const changed = () => {
    cleared.current = false;
  };
  const restore = (): T | null => {
    const draft = pending;
    setPending(null);
    return draft;
  };
  const discard = () => {
    removeDraft(key);
    setPending(null);
    setSaved(false);
  };
  return {
    pending,
    saved,
    dirty,
    clear,
    changed,
    restore,
    discard,
    shouldBlock: () => dirty && !cleared.current,
  };
}
