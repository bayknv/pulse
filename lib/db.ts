import { Pool } from 'pg';

const globalForPg = globalThis as unknown as { __pulsePool?: Pool; __pulseSchema?: Promise<void> };

export function pool(): Pool {
  if (!globalForPg.__pulsePool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    globalForPg.__pulsePool = new Pool({
      connectionString,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return globalForPg.__pulsePool;
}

const DDL = `
create table if not exists readings (
  id bigserial primary key,
  device_id text not null,
  kind text not null,
  day date not null,
  bpm int,
  quality int,
  beats int,
  duration_s int,
  accepted boolean not null default false,
  reason text,
  steps int,
  created_at timestamptz not null default now()
);
create index if not exists readings_device_day_idx on readings (device_id, day);

create table if not exists daily_log (
  device_id text not null,
  day date not null,
  sleep_hours numeric(3,1),
  feel int,
  workout_type text,
  workout_minutes int,
  updated_at timestamptz not null default now(),
  primary key (device_id, day)
);
`;

export function ensureSchema(): Promise<void> {
  if (!globalForPg.__pulseSchema) {
    globalForPg.__pulseSchema = pool()
      .query(DDL)
      .then(() => undefined)
      .catch((err) => {
        globalForPg.__pulseSchema = undefined;
        throw err;
      });
  }
  return globalForPg.__pulseSchema;
}

export function isDeviceId(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v);
}

export function isDay(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}
