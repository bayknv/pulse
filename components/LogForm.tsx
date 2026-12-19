'use client';

import { useCallback, useEffect, useState } from 'react';
import { deviceId, getJSON, postJSON, today } from '@/lib/device';

const FEEL = [
  { v: 1, label: 'Rough' },
  { v: 2, label: 'Low' },
  { v: 3, label: 'OK' },
  { v: 4, label: 'Good' },
  { v: 5, label: 'Great' },
];

const WORKOUTS = [
  { v: 'none', label: 'None' },
  { v: 'walk', label: 'Walk' },
  { v: 'run', label: 'Run' },
  { v: 'gym', label: 'Gym' },
  { v: 'swim', label: 'Swim' },
  { v: 'cycle', label: 'Cycle' },
  { v: 'sport', label: 'Sport' },
  { v: 'other', label: 'Other' },
];

type TodayResponse = {
  log: { sleep: string | null; feel: number | null; workout_type: string | null; workout_minutes: number | null } | null;
  steps: number | null;
};

export default function LogForm() {
  const [sleep, setSleep] = useState(7.5);
  const [feel, setFeel] = useState<number | null>(null);
  const [workout, setWorkout] = useState('none');
  const [minutes, setMinutes] = useState(30);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getJSON<TodayResponse>(`/api/today?device=${deviceId()}&day=${today()}`)
      .then((d) => {
        if (!alive) return;
        if (d.log) {
          if (d.log.sleep !== null) setSleep(Number(d.log.sleep));
          setFeel(d.log.feel);
          setWorkout(d.log.workout_type ?? 'none');
          if (d.log.workout_minutes) setMinutes(d.log.workout_minutes);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const save = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      await postJSON('/api/log', {
        device: deviceId(),
        day: today(),
        sleep,
        feel,
        workoutType: workout,
        workoutMinutes: workout === 'none' ? null : minutes,
      });
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2600);
    } catch {
      setError('Could not save. Check the connection and try again.');
    } finally {
      setSaving(false);
    }
  }, [feel, minutes, sleep, workout]);

  return (
    <section className="card" style={{ padding: 20 }}>
      <div className="field" style={{ marginTop: 0 }}>
        <label htmlFor="sleep">Sleep last night</label>
        <div className="stepper">
          <button aria-label="Half an hour less" onClick={() => setSleep((s) => Math.max(0, Math.round((s - 0.5) * 10) / 10))}>
            −
          </button>
          <div className="val num" id="sleep">
            {sleep}
            <small>hours</small>
          </div>
          <button aria-label="Half an hour more" onClick={() => setSleep((s) => Math.min(16, Math.round((s + 0.5) * 10) / 10))}>
            +
          </button>
        </div>
        <p className="hint">Rounded to half an hour is fine. Nobody remembers the minutes.</p>
      </div>

      <div className="field">
        <label>How do you feel?</label>
        <div className="seg">
          {FEEL.map((f) => (
            <button key={f.v} aria-pressed={feel === f.v} onClick={() => setFeel(f.v)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label>Anything today?</label>
        <div className="seg">
          {WORKOUTS.map((w) => (
            <button key={w.v} aria-pressed={workout === w.v} onClick={() => setWorkout(w.v)}>
              {w.label}
            </button>
          ))}
        </div>
        {workout !== 'none' && (
          <div className="stepper" style={{ marginTop: 16 }}>
            <button aria-label="Five minutes less" onClick={() => setMinutes((m) => Math.max(5, m - 5))}>
              −
            </button>
            <div className="val num">
              {minutes}
              <small>min</small>
            </div>
            <button aria-label="Five minutes more" onClick={() => setMinutes((m) => Math.min(600, m + 5))}>
              +
            </button>
          </div>
        )}
      </div>

      <div className="save-row">
        <button className="btn" onClick={save} disabled={saving || loading}>
          {saving ? 'Saving…' : 'Save today'}
        </button>
        {saved && <span className="saved">Saved</span>}
        {error && <span style={{ fontSize: 13, color: '#8a342b' }}>{error}</span>}
      </div>
    </section>
  );
}
