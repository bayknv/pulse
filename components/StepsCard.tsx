'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { deviceId, getJSON, postJSON, today } from '@/lib/device';

type MotionEventCtor = typeof DeviceMotionEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

export default function StepsCard() {
  const [base, setBase] = useState(0);
  const [count, setCount] = useState(0);
  const [counting, setCounting] = useState(false);
  const [needsPermission, setNeedsPermission] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const countRef = useRef(0);
  const lastStep = useRef(0);
  const smooth = useRef(9.81);
  const dirty = useRef(false);

  useEffect(() => {
    let alive = true;
    getJSON<{ steps: number | null }>(`/api/today?device=${deviceId()}&day=${today()}`)
      .then((d) => {
        if (alive && typeof d.steps === 'number') setBase(d.steps);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const flush = useCallback(async () => {
    if (!dirty.current) return;
    dirty.current = false;
    try {
      await postJSON('/api/steps', { device: deviceId(), day: today(), steps: base + countRef.current });
    } catch {
      dirty.current = true;
    }
  }, [base]);

  const onMotion = useCallback((event: DeviceMotionEvent) => {
    const a = event.accelerationIncludingGravity;
    if (!a || a.x === null) return;
    const mag = Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0);
    smooth.current = smooth.current * 0.82 + mag * 0.18;
    const dev = mag - smooth.current;
    const now = performance.now();
    if (dev > 1.4 && now - lastStep.current > 280) {
      lastStep.current = now;
      countRef.current += 1;
      dirty.current = true;
      setCount(countRef.current);
    }
  }, []);

  const startListening = useCallback(() => {
    if (!('DeviceMotionEvent' in window)) {
      setBlocked(true);
      return;
    }
    window.addEventListener('devicemotion', onMotion);
    setCounting(true);
  }, [onMotion]);

  useEffect(() => {
    if (!('DeviceMotionEvent' in window)) {
      setBlocked(true);
      return;
    }
    const Ctor = DeviceMotionEvent as MotionEventCtor;
    if (typeof Ctor.requestPermission === 'function') {
      setNeedsPermission(true);
      return;
    }
    startListening();
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [onMotion, startListening]);

  useEffect(() => {
    const id = window.setInterval(() => void flush(), 45_000);
    const onHide = () => void flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onHide);
      void flush();
    };
  }, [flush]);

  const ask = useCallback(async () => {
    const Ctor = DeviceMotionEvent as MotionEventCtor;
    try {
      const res = await Ctor.requestPermission?.();
      if (res === 'granted') {
        setNeedsPermission(false);
        startListening();
      } else {
        setNeedsPermission(false);
        setBlocked(true);
      }
    } catch {
      setNeedsPermission(false);
      setBlocked(true);
    }
  }, [startListening]);

  const total = base + count;

  return (
    <section className="card steps-card">
      <div className="steps-row">
        <div>
          <div className="meter-label">Steps today</div>
          <div className="steps-count num">
            {total.toLocaleString()}
            <span>steps</span>
          </div>
        </div>
        <div>
          {counting ? (
            <span className="live-dot">
              <i aria-hidden="true" /> counting
            </span>
          ) : needsPermission ? (
            <button className="btn btn-ghost" style={{ minHeight: 40 }} onClick={ask}>
              Turn on
            </button>
          ) : (
            <span className="chip">not counting</span>
          )}
        </div>
      </div>
      <p className="steps-note">
        {blocked
          ? 'This browser would not hand over the motion sensor, so steps stay off.'
          : 'Counts only while this page is open. A browser can’t read the motion sensor in the background, even from the home screen.'}
      </p>
    </section>
  );
}
