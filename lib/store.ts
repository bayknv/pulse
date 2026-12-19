'use client';

import type { DayRow, Trends } from '@/lib/types';
import { shiftDay, today } from '@/lib/device';

const READINGS_KEY = 'pulse.readings.v1';
const LOG_KEY = 'pulse.logs.v1';
const STEPS_KEY = 'pulse.steps.v1';
const FACE_KEY = 'pulse.faces.v1';

type Reading = {
  day: string;
  bpm: number | null;
  quality: number;
  beats: number;
  durationS: number;
  accepted: boolean;
  reason: string | null;
  at: string;
};

type LogEntry = {
  sleep: number | null;
  feel: number | null;
  workoutType: string | null;
  workoutMinutes: number | null;
  updatedAt: string;
};

function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the reading stays on screen, it just is not kept */
  }
}

export function saveReading(input: {
  day: string;
  bpm: number | null;
  quality: number;
  beats: number;
  durationS: number;
  accepted: boolean;
  reason: string | null;
}): void {
  const list = read<Reading[]>(READINGS_KEY, []);
  list.push({ ...input, at: new Date().toISOString() });
  write(READINGS_KEY, list.slice(-2000));
}

export function todayEntry(): {
  log: { sleep: string | null; feel: number | null; workout_type: string | null; workout_minutes: number | null } | null;
  steps: number | null;
} {
  const day = today();
  const log = read<Record<string, LogEntry>>(LOG_KEY, {})[day] ?? null;
  const steps = read<Record<string, number>>(STEPS_KEY, {})[day] ?? null;
  return {
    log: log
      ? {
          sleep: log.sleep === null ? null : String(log.sleep),
          feel: log.feel,
          workout_type: log.workoutType,
          workout_minutes: log.workoutMinutes,
        }
      : null,
    steps,
  };
}

export function saveLog(input: {
  sleep: number | null;
  feel: number | null;
  workoutType: string | null;
  workoutMinutes: number | null;
}): void {
  const all = read<Record<string, LogEntry>>(LOG_KEY, {});
  all[today()] = { ...input, updatedAt: new Date().toISOString() };
  write(LOG_KEY, all);
}

export function saveSteps(total: number): void {
  const all = read<Record<string, number>>(STEPS_KEY, {});
  all[today()] = total;
  write(STEPS_KEY, all);
}

export function getTrends(windowDays: number): Trends {
  const readings = read<Reading[]>(READINGS_KEY, []);
  const logs = read<Record<string, LogEntry>>(LOG_KEY, {});
  const steps = read<Record<string, number>>(STEPS_KEY, {});

  const start = shiftDay(today(), -(windowDays - 1));
  const byDay = new Map<string, DayRow>();

  for (let i = 0; i < windowDays; i++) {
    const day = shiftDay(start, i);
    byDay.set(day, { day, pulse: null, pulseCount: 0, steps: null, sleep: null, feel: null, workout: null });
  }

  for (const r of readings) {
    const row = byDay.get(r.day);
    if (!row || !r.accepted) continue;
    row.pulseCount += 1;
    if (r.quality >= 60 && r.bpm !== null && (row.pulse === null || r.bpm < row.pulse)) row.pulse = r.bpm;
  }

  for (const [day, count] of Object.entries(steps)) {
    const row = byDay.get(day);
    if (row) row.steps = count;
  }

  for (const [day, log] of Object.entries(logs)) {
    const row = byDay.get(day);
    if (!row) continue;
    row.sleep = log.sleep;
    row.feel = log.feel;
    row.workout = log.workoutType ? (log.workoutType === 'none' ? 'No workout' : log.workoutType) : null;
  }

  const days = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
  const todayRow = byDay.get(today()) ?? null;
  const accepted = readings.filter((r) => r.accepted && r.bpm !== null);
  const last = accepted.length ? accepted[accepted.length - 1] : null;

  return {
    days,
    today: {
      pulse: todayRow?.pulse ?? null,
      steps: todayRow?.steps ?? null,
      sleep: todayRow?.sleep ?? null,
      feel: todayRow?.feel ?? null,
      workout: todayRow?.workout ?? null,
    },
    lastPulse: last ? { bpm: last.bpm as number, quality: last.quality, at: last.at } : null,
  };
}

export type FaceScan = {
  at: string;
  bpm: number | null;
  quality: number;
  rmssd: number | null;
  sdnn: number | null;
  breathsPerMin: number | null;
  accepted: boolean;
  visuals: {
    underEyeShadow: number;
    skinHex: string;
    skinLuma: number;
    blinkRate: number | null;
    motion: number;
    steadiness: number;
  };
};

export function saveFaceScan(scan: Omit<FaceScan, 'at'>): void {
  const list = read<FaceScan[]>(FACE_KEY, []);
  list.push({ ...scan, at: new Date().toISOString() });
  write(FACE_KEY, list.slice(-500));
}

export function listFaceScans(): FaceScan[] {
  return read<FaceScan[]>(FACE_KEY, []);
}

export function lastFaceScan(): FaceScan | null {
  const list = read<FaceScan[]>(FACE_KEY, []);
  return list.length ? list[list.length - 1] : null;
}

export function clearAll(): void {
  if (typeof window === 'undefined') return;
  [READINGS_KEY, LOG_KEY, STEPS_KEY, FACE_KEY].forEach((k) => window.localStorage.removeItem(k));
}
