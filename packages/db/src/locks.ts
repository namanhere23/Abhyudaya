/**
 * Transaction-scoped advisory locks. Any transaction that needs both must take them in this order
 * (sync sequence first, then audit chain), or two writers could deadlock on PostgreSQL.
 */
export const ADVISORY_LOCKS = {
  /** Serialises the demo seed's existence check and inserts across deploys. */
  demoSeed: 742_014,
  /** Serialises migration journal reads and DDL when multiple servers start together. */
  migrations: 742_013,
  /** Taken by the `set_server_seq` trigger (see `ensureSyncTriggers`) on every synced-row write. */
  syncSeq: 742_012,
  /** Serialises appends to the hash-chained audit log. */
  auditChain: 742_011,
} as const;
