/**
 * Local schema (version 1). Pulled rows of every entity live in one `records` table as JSON, with
 * expression indexes for the lookups screens make; a coach's scope is a few hundred athletes, so this keeps
 * the device schema stable while server tables evolve. Unsent writes live in `outbox`, in order.
 */
export const LOCAL_SCHEMA_VERSION = 1;

export const LOCAL_SCHEMA = `
create table if not exists records (
  entity text not null,
  id text not null,
  data text not null,
  version integer,
  seq integer,
  primary key (entity, id)
);
create index if not exists records_squad on records (entity, json_extract(data, '$.squadId'));
create index if not exists records_athlete on records (entity, json_extract(data, '$.athleteId'));
create index if not exists records_session on records (entity, json_extract(data, '$.sessionId'));

create table if not exists outbox (
  ord integer primary key autoincrement,
  client_id text not null unique,
  entity text not null,
  record_table text not null,
  record_id text not null,
  payload text not null,
  base_version integer,
  device_time text not null,
  state text not null default 'pending',
  attempts integer not null default 0,
  code text,
  message text,
  errors text,
  last_tried_at text
);
create index if not exists outbox_state on outbox (state, ord);
create index if not exists outbox_record on outbox (record_table, record_id);

create table if not exists meta (key text primary key, value text not null);
`;
