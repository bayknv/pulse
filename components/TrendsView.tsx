'use client';

import { useEffect, useMemo, useState } from 'react';
import { BarChart, LineChart } from '@/components/Charts';
import { shiftDay, today } from '@/lib/device';
import { getTrends, listFaceScans, type FaceScan as StoredScan } from '@/lib/store';
import type { Trends } from '@/lib/types';

const WINDOW = 14;

function mean(values: (number | null)[]): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number');
  if (!nums.length) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function drift(recent: (number | null)[], prev: (number | null)[], tolerance: number, unit: string, digits = 0) {
  const r = mean(recent);
  const p = mean(prev);
  const count = [...recent, ...prev].filter((v) => typeof v === 'number').length;
  if (r === null || p === null || count < 4) {
    return { text: 'not far enough along to call a direction yet', tone: 'steady' as const, delta: 0 };
  }
  const delta = r - p;
  if (Math.abs(delta) <= tolerance) return { text: 'steady from the week before', tone: 'steady' as const, delta };
  const dir = delta > 0 ? 'up' : 'down';
  return {
    text: `${dir} ${Math.abs(delta).toFixed(digits)} ${unit} from the week before`,
    tone: (delta > 0 ? 'up' : 'steady') as 'up' | 'steady',
    delta,
  };
}

const SAMPLE: Trends = {
  days: Array.from({ length: WINDOW }, (_, i) => {
    const day = shiftDay(today(), -(WINDOW - 1 - i));
    const pulse = [66, 65, 66, 64, 65, 63, 64, 63, 64, 62, 63, 62, 62, 61][i];
    const sleep = [6.5, 7, 6, 7.5, 7, 6.5, 7, 7.5, 7, 6.5, 7, 7.5, 7.5, 7][i];
    const feel = [3, 3, 4, 3, 4, 3, 4, 4, 4, 3, 4, 4, 5, 4][i];
    const steps = [4200, 5100, 3800, 6200, 7400, 4900, 8100, 9200, 6800, 5400, 7600, 8800, 9600, 7200][i];
    return { day, pulse, pulseCount: 2, steps, sleep, feel, workout: null };
  }),
  today: { pulse: 61, steps: 7200, sleep: 7, feel: 4, workout: null },
  lastPulse: { bpm: 61, quality: 82, at: new Date().toISOString() },
};

export default function TrendsView() {
  const [data, setData] = useState<Trends | null>(null);
  const [error, setError] = useState(false);
  const [sample, setSample] = useState(false);
  const [checkins, setCheckins] = useState<StoredScan[]>([]);

  useEffect(() => {
    const wantsDemo = new URLSearchParams(window.location.search).get('demo') === '1';
    try {
      const filled = fillWindow(getTrends(WINDOW));
      const logged = filled.days.filter((x) => x.pulse !== null || x.sleep !== null || x.steps !== null).length;
      if (logged === 0 || wantsDemo) {
        setSample(true);
        setData(SAMPLE);
      } else {
        setData(filled);
      }
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    setCheckins(listFaceScans().filter((c) => c.accepted && c.bpm !== null).slice().reverse());
  }, []);

  const series = useMemo(() => {
    const days = data?.days ?? [];
    return {
      pulse: days.map((d) => d.pulse),
      sleep: days.map((d) => d.sleep),
      feel: days.map((d) => d.feel),
      steps: days.map((d) => d.steps),
    };
  }, [data]);

  if (error) {
    return (
      <div className="card empty-state" style={{ marginTop: 16 }}>
        <p>The trends could not be loaded. The database may be waking up.</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="card empty-state" style={{ marginTop: 16 }}>
        <p>Loading…</p>
      </div>
    );
  }

  const pulseDrift = drift(series.pulse.slice(7), series.pulse.slice(0, 7), 2, 'bpm');
  const sleepDrift = drift(series.sleep.slice(7), series.sleep.slice(0, 7), 0.5, 'h', 1);
  const logged = series.pulse.filter((v) => v !== null).length;
  const last = data.lastPulse;

  return (
    <div>
      <section className="card trend-block" style={{ marginTop: 0 }}>
        <div className="trend-head">
          <h2>Check-ins</h2>
          <span className="chip">{checkins.length === 0 ? 'None yet' : `${checkins.length} saved`}</span>
        </div>
        {checkins.length === 0 ? (
          <p className="chart-empty" style={{ paddingTop: 10 }}>
            Face check-ins land here. Two or three are enough to start seeing your own range.
          </p>
        ) : (
          <>
            <p className="checkins-baseline">
              Your usual: {Math.round(checkins.reduce((a, c) => a + (c.bpm as number), 0) / checkins.length)} bpm
              {' '}across {checkins.length} check-in{checkins.length === 1 ? '' : 's'}
              {checkins.length > 1
                ? `, since ${new Date(checkins[checkins.length - 1].at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                : ''}.
            </p>
            <ul className="checkins-list" style={{ marginTop: 4 }}>
              {checkins.slice(0, 5).map((c) => (
                <li key={c.at}>
                  <span className="checkins-when">{when(c.at)}</span>
                  <span className="checkins-num">{c.bpm} bpm</span>
                  <span className="checkins-side">
                    {c.rmssd !== null ? `${Math.round(c.rmssd)} ms` : '—'}
                    {c.breathsPerMin !== null ? ` · ${Math.round(c.breathsPerMin)}/min` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="card trend-block">
        <div className="trend-head">
          <h2>Last reading</h2>
          {sample && <span className="chip">Sample data</span>}
        </div>
        {last ? (
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, marginTop: 10 }}>
            <div className="bpm num" style={{ fontSize: 46 }}>
              {last.bpm}
              <small>bpm</small>
            </div>
            <div className="readout-side" style={{ paddingBottom: 6 }}>
              quality {last.quality} · {when(last.at)}
            </div>
          </div>
        ) : (
          <p className="chart-empty" style={{ paddingTop: 10 }}>
            No readings yet. Take one on the Measure screen and it lands here.
          </p>
        )}
      </section>

      <section className="card trend-block">
        <div className="trend-head">
          <h2>Resting pulse</h2>
          <span className="val">
            {logged} of {WINDOW} days
          </span>
        </div>
        {logged ? (
          <>
            <div className="chart">
              <LineChart values={series.pulse} color="#a8453b" unit="bpm" />
            </div>
            <p className="drift">
              Resting pulse is <b className={pulseDrift.tone}>{pulseDrift.text}</b>. Swings of two or three
              beats between days are normal.
            </p>
          </>
        ) : (
          <p className="chart-empty">No clean readings in the last two weeks.</p>
        )}
      </section>

      <section className="card trend-block">
        <div className="trend-head">
          <h2>Sleep</h2>
          <span className="val">{mean(series.sleep) !== null ? `${mean(series.sleep)!.toFixed(1)} h average` : 'no data'}</span>
        </div>
        <div className="chart">
          <BarChart values={series.sleep} max={10} color="#0e5f4a" />
        </div>
        <p className="drift">
          Sleep is <b className={sleepDrift.tone}>{sleepDrift.text}</b>.
        </p>
      </section>

      <section className="card trend-block">
        <div className="trend-head">
          <h2>How you felt</h2>
          <span className="val">1 rough · 5 great</span>
        </div>
        <div className="chart">
          <LineChart values={series.feel} color="#5d615b" unit="mood" range={[1, 5]} />
        </div>
      </section>

      <section className="card trend-block">
        <div className="trend-head">
          <h2>Steps</h2>
          <span className="val">
            {mean(series.steps) !== null ? `${Math.round(mean(series.steps)! / 100) * 100} average` : 'no data'}
          </span>
        </div>
        <div className="chart">
          <BarChart
            values={series.steps}
            max={Math.max(10000, ...series.steps.filter((v): v is number => v !== null))}
            color="#8b8f88"
          />
        </div>
        <p className="drift" style={{ borderTop: 'none', paddingTop: 4 }}>
          Only days the app was open have a count, so a gap is not a lazy day.
        </p>
      </section>

      <div className="about">
        <p>
          Resting pulse here means the lowest clean reading of each day, not a clinical resting heart
          rate. The drift line compares this week with the week before.
        </p>
        <p>This is a record of what you measured. It is not a diagnosis and not medical advice.</p>
        {sample && (
          <p style={{ color: '#8b8f88' }}>
            The numbers above are sample data so you can see the shape of it. Real readings replace them
            as soon as you take one.
          </p>
        )}
      </div>
    </div>
  );
}

function fillWindow(d: Trends): Trends {
  const map = new Map(d.days.map((x) => [x.day, x]));
  const days = Array.from({ length: WINDOW }, (_, i) => {
    const day = shiftDay(today(), -(WINDOW - 1 - i));
    return map.get(day) ?? { day, pulse: null, pulseCount: 0, steps: null, sleep: null, feel: null, workout: null };
  });
  return { ...d, days };
}

function when(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.round(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}
