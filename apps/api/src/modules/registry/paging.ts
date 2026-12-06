/** Offset paging for filter lists: the cursor is opaque to clients but is just a base64url offset. */
export const encodeOffset = (n: number): string => Buffer.from(`o:${n}`).toString('base64url');

export function decodeOffset(cursor?: string): number {
  if (!cursor) return 0;
  const m = /^o:(\d{1,7})$/.exec(Buffer.from(cursor, 'base64url').toString());
  return m ? Number(m[1]) : 0;
}

/** Escapes LIKE wildcards so user text is matched literally. */
export const likeTerm = (v: string): string => v.replace(/[%_\\]/g, '');
