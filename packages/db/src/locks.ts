/**
 * Transaction-scoped advisory locks. Any transaction that needs both must take them in this order
 * (sync sequence first, then audit chain), or two writers could deadlock on PostgreSQL.
 */
export const ADVISORY_LOCKS = {
  /** Taken by the `set_server_seq` trigger (see `ensureSyncTriggers`) on every synced-row write. */
  syncSeq: 742_012,
  /** Serialises appends to the hash-chained audit log. */
  auditChain: 742_011,
} as const;
