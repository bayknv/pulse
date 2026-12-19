import { NextResponse } from 'next/server';
import { ensureSchema, isDay, isDeviceId, pool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !isDeviceId(body.device) || !isDay(body.day)) {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  const steps = Math.max(0, Math.min(200000, Math.round(Number(body.steps) || 0)));
  await ensureSchema();
  await pool().query(
    `insert into readings (device_id, kind, day, steps, accepted) values ($1,'steps',$2,$3,true)`,
    [body.device, body.day, steps],
  );
  return NextResponse.json({ ok: true });
}
