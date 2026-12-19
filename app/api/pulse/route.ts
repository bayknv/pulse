import { NextResponse } from 'next/server';
import { ensureSchema, isDay, isDeviceId, pool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !isDeviceId(body.device) || !isDay(body.day)) {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  await ensureSchema();
  const bpm = Number.isFinite(body.bpm) ? Math.round(Number(body.bpm)) : null;
  const quality = Number.isFinite(body.quality) ? Math.round(Number(body.quality)) : null;
  const beats = Number.isFinite(body.beats) ? Math.round(Number(body.beats)) : null;
  const durationS = Number.isFinite(body.durationS) ? Math.round(Number(body.durationS)) : null;
  const accepted = Boolean(body.accepted) && bpm !== null && bpm >= 30 && bpm <= 220;
  const reason = typeof body.reason === 'string' ? body.reason.slice(0, 40) : null;
  await pool().query(
    `insert into readings (device_id, kind, day, bpm, quality, beats, duration_s, accepted, reason)
     values ($1,'pulse',$2,$3,$4,$5,$6,$7,$8)`,
    [body.device, body.day, bpm, quality, beats, durationS, accepted, reason],
  );
  return NextResponse.json({ ok: true });
}
