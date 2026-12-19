import { NextResponse } from 'next/server';
import { ensureSchema, isDay, isDeviceId, pool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const device = url.searchParams.get('device');
  const day = url.searchParams.get('day');
  if (!isDeviceId(device) || !isDay(day)) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  await ensureSchema();
  const p = pool();
  const log = await p.query(
    `select sleep_hours::text as sleep, feel, workout_type, workout_minutes from daily_log where device_id=$1 and day=$2`,
    [device, day],
  );
  const steps = await p.query(
    `select max(steps) as steps from readings where device_id=$1 and day=$2 and kind='steps'`,
    [device, day],
  );
  return NextResponse.json({
    log: log.rows[0] ?? null,
    steps: steps.rows[0]?.steps === null || steps.rows[0]?.steps === undefined ? null : Number(steps.rows[0].steps),
  });
}
