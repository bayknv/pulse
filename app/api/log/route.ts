import { NextResponse } from 'next/server';
import { ensureSchema, isDay, isDeviceId, pool } from '@/lib/db';

export const dynamic = 'force-dynamic';

const WORKOUTS = new Set(['none', 'walk', 'run', 'gym', 'swim', 'cycle', 'sport', 'other']);

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !isDeviceId(body.device) || !isDay(body.day)) {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  const sleepRaw = body.sleep === null || body.sleep === '' ? null : Number(body.sleep);
  const sleep = sleepRaw !== null && Number.isFinite(sleepRaw) ? Math.max(0, Math.min(16, Math.round(sleepRaw * 10) / 10)) : null;
  const feel = Number.isFinite(Number(body.feel)) && Number(body.feel) >= 1 && Number(body.feel) <= 5 ? Math.round(Number(body.feel)) : null;
  const workoutType = WORKOUTS.has(body.workoutType) ? body.workoutType : null;
  const workoutMinutes =
    workoutType && workoutType !== 'none' && Number.isFinite(Number(body.workoutMinutes))
      ? Math.max(0, Math.min(600, Math.round(Number(body.workoutMinutes))))
      : null;

  await ensureSchema();
  await pool().query(
    `insert into daily_log (device_id, day, sleep_hours, feel, workout_type, workout_minutes, updated_at)
     values ($1,$2,$3,$4,$5,$6, now())
     on conflict (device_id, day) do update set
       sleep_hours = excluded.sleep_hours,
       feel = excluded.feel,
       workout_type = excluded.workout_type,
       workout_minutes = excluded.workout_minutes,
       updated_at = now()`,
    [body.device, body.day, sleep, feel, workoutType, workoutMinutes],
  );
  return NextResponse.json({ ok: true });
}
