import { Client } from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const client = new Client({ connectionString: url });
await client.connect();
await client.query(`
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
`);
const { rows } = await client.query("select table_name from information_schema.tables where table_schema='public' order by 1");
console.log('tables:', rows.map((r) => r.table_name).join(', '));
await client.end();
