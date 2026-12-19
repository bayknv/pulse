import { NextResponse } from 'next/server';
import { ensureSchema, isDeviceId, pool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const device = new URL(req.url).searchParams.get('device');
  if (!isDeviceId(device)) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  const days = Math.min(90, Math.max(7, Number(new URL(req.url).searchParams.get('days')) || 30));
  await ensureSchema();
  const p = pool();

  const readings = await p.query<{
    day: string;
    pulse: string | null;
    pulse_count: string;
    steps: string | null;
  }>(
    `select to_char(day,'YYYY-MM-DD') as day,
            min(bpm) filter (where kind='pulse' and accepted and quality >= 60) as pulse,
            count(*) filter (where kind='pulse' and accepted) as pulse_count,
            max(steps) filter (where kind='steps') as steps
       from readings
      where device_id = $1 and day >= current_date - ($2::int - 1)
      group by day
      order by day asc`,
    [device, days],
  );

  const logs = await p.query<{
    day: string;
    sleep: string | null;
    feel: number | null;
    workout_type: string | null;
    workout_minutes: number | null;
  }>(
    `select to_char(day,'YYYY-MM-DD') as day, sleep_hours::text as sleep, feel, workout_type, workout_minutes
       from daily_log
      where device_id = $1 and day >= current_date - ($2::int - 1)
      order by day asc`,
    [device, days],
  );

  const last = await p.query<{ bpm: number; quality: number; created_at: string }>(
    `select bpm, quality, created_at from readings
      where device_id = $1 and kind='pulse' and accepted
      order by created_at desc limit 1`,
    [device],
  );

  const map = new Map<string, {
    day: string; pulse: number | null; pulseCount: number; steps: number | null;
    sleep: number | null; feel: number | null; workout: string | null;
  }>();

  for (const r of readings.rows) {
    map.set(r.day, {
      day: r.day,
      pulse: r.pulse === null ? null : Number(r.pulse),
      pulseCount: Number(r.pulse_count || 0),
      steps: r.steps === null ? null : Number(r.steps),
      sleep: null,
      feel: null,
      workout: null,
    });
  }
  for (const r of logs.rows) {
    const row = map.get(r.day) ?? { day: r.day, pulse: null, pulseCount: 0, steps: null, sleep: null, feel: null, workout: null };
    row.sleep = r.sleep === null ? null : Number(r.sleep);
    row.feel = r.feel;
    row.workout = r.workout_type ? (r.workout_type === 'none' ? 'No workout' : r.workout_type) : null;
    map.set(r.day, row);
  }

  const list = [...map.values()].sort((a, b) => a.day.localeCompare(b.day));
  const todayKey = list.length ? list[list.length - 1].day : null;
  const todayRow = todayKey ? map.get(todayKey)! : null;

  return NextResponse.json({
    days: list,
    today: {
      pulse: todayRow?.pulse ?? null,
      steps: todayRow?.steps ?? null,
      sleep: todayRow?.sleep ?? null,
      feel: todayRow?.feel ?? null,
      workout: todayRow?.workout ?? null,
    },
    lastPulse: last.rows[0]
      ? { bpm: last.rows[0].bpm, quality: last.rows[0].quality, at: last.rows[0].created_at }
      : null,
  });
}
