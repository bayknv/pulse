'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { analyze, bandpass, detrend, findPeaks, resample, type Analysis, type Sample } from '@/lib/ppg';
import { demoSignal } from '@/lib/demo';
import { today } from '@/lib/device';
import { saveReading } from '@/lib/store';

const DURATION = 30;
const SAMPLE_HZ = 30;

type Phase = 'idle' | 'starting' | 'measuring' | 'done' | 'refused' | 'error';

export default function PulseMeter() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [demo, setDemo] = useState(false);
  const [liveBpm, setLiveBpm] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const samplesRef = useRef<Sample[]>([]);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const runningRef = useRef(false);

  const autostarted = useRef(false);

  const stopStream = useCallback(() => {
    runningRef.current = false;
    if (rafRef.current !== null) window.clearInterval(rafRef.current);
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    rafRef.current = null;
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setTorch(null);
  }, []);

  useEffect(() => stopStream, [stopStream]);

  const drawTrace = useCallback((trace: number[], peaks: number[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (trace.length < 4) return;

    let peak = 0;
    for (const v of trace) peak = Math.max(peak, Math.abs(v));
    const scale = peak > 0 ? (h * 0.34) / peak : 0;
    const mid = h / 2;
    const step = w / (trace.length - 1);

    ctx.beginPath();
    for (let i = 0; i < trace.length; i++) {
      const x = i * step;
      const y = mid - trace[i] * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#a8453b';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.fillStyle = '#0e5f4a';
    for (const p of peaks) {
      const x = p * step;
      const y = mid - trace[p] * scale;
      ctx.beginPath();
      ctx.arc(x, y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }, []);

  const finish = useCallback(async (samples: Sample[]) => {
    const result = analyze(samples);
    setAnalysis(result);
    setPhase(result.refused ? 'refused' : 'done');
    setProgress(1);
    if (result.trace.length) drawTrace(result.trace, result.peaks);
    saveReading({
      day: today(),
      bpm: result.bpm,
      quality: result.quality,
      beats: result.beats,
      durationS: Math.round(result.duration),
      accepted: !result.refused,
      reason: result.refused,
    });
    setSaved(true);
  }, [drawTrace]);

  const tick = useCallback((source: 'camera' | 'demo') => {
    const t0 = performance.now();
    let last = 0;
    let demoIndex = 0;
    const demo = source === 'demo' ? demoSignal(DURATION, 62, SAMPLE_HZ) : null;
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const video = videoRef.current;
    const speed = 4; // demo runs at 4x so it does not hold the screen for 30 seconds

    const loop = () => {
      if (!runningRef.current) return;
      const now = performance.now();
      const elapsed = (now - t0) / 1000;
      if (source === 'demo' && demo) {
        const want = Math.min(demo.length, Math.floor(elapsed * SAMPLE_HZ * speed));
        while (demoIndex < want) {
          samplesRef.current.push(demo[demoIndex]);
          demoIndex++;
        }
        setProgress(Math.min(1, demoIndex / demo.length));
        if (demoIndex >= demo.length) {
          stopStream();
          void finish(samplesRef.current);
          return;
        }
      } else if (video && ctx && video.videoWidth) {
        if (now - last >= 1000 / SAMPLE_HZ - 2) {
          last = now;
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          ctx.drawImage(video, vw * 0.28, vh * 0.28, vw * 0.44, vh * 0.44, 0, 0, 32, 32);
          const data = ctx.getImageData(0, 0, 32, 32).data;
          let r = 0;
          let n = 0;
          for (let i = 0; i < data.length; i += 4) {
            r += data[i];
            n++;
          }
          samplesRef.current.push({ t: elapsed, v: r / n });
        }
        setProgress(Math.min(1, elapsed / DURATION));
        if (elapsed >= DURATION) {
          stopStream();
          void finish(samplesRef.current);
          return;
        }
      }
    };
    rafRef.current = window.setInterval(loop, 33);

    timerRef.current = window.setInterval(() => {
      const s = samplesRef.current;
      if (s.length < SAMPLE_HZ * 5) return;
      const recent = s.filter((x) => x.t >= s[s.length - 1].t - 8);
      const grid = resample(recent, SAMPLE_HZ);
      if (grid.length < 60) return;
      const trace = bandpass(detrend(grid, SAMPLE_HZ), SAMPLE_HZ);
      const peaks = findPeaks(trace, SAMPLE_HZ);
      drawTrace(trace, peaks);
      if (peaks.length >= 4) {
        const rr: number[] = [];
        for (let i = 1; i < peaks.length; i++) {
          const d = (peaks[i] - peaks[i - 1]) / SAMPLE_HZ;
          if (d >= 0.3 && d <= 2) rr.push(d);
        }
        if (rr.length >= 3) {
          rr.sort((a, b) => a - b);
          const med = rr[Math.floor(rr.length / 2)];
          setLiveBpm(Math.round(60 / med));
        }
      }
    }, 400);
  }, [drawTrace, finish, stopStream]);

  const start = useCallback(async (mode?: 'demo' | 'camera') => {
    setError(null);
    setAnalysis(null);
    setLiveBpm(null);
    setSaved(false);
    setProgress(0);
    samplesRef.current = [];
    runningRef.current = true;
    const useDemo = mode === 'demo' || (mode !== 'camera' && demo);

    if (useDemo) {
      setPhase('measuring');
      tick('demo');
      return;
    }

    setPhase('starting');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This browser will not give the page a camera. It needs a secure (https) page.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      try {
        const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
        if (caps.torch) {
          await track.applyConstraints({ advanced: [{ torch: true }] } as unknown as MediaTrackConstraints);
          setTorch(true);
        } else {
          setTorch(false);
        }
      } catch {
        setTorch(false);
      }
      const video = videoRef.current;
      if (!video) throw new Error('Video element missing');
      video.srcObject = stream;
      await video.play();
      setPhase('measuring');
      tick('camera');
    } catch (err) {
      runningRef.current = false;
      stopStream();
      setPhase('error');
      const name = (err as Error)?.name ?? '';
      setError(
        name === 'NotAllowedError'
          ? 'Camera access was refused. Pulse needs the camera to see your fingertip. You can allow it in the browser settings for this site, then try again.'
          : name === 'NotFoundError'
            ? 'No camera was found on this device.'
            : (err as Error)?.message || 'The camera could not be opened.',
      );
    }
  }, [demo, stopStream, tick]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const isDemo = params.get('demo') === '1';
    if (isDemo) setDemo(true);
    if (isDemo && params.get('autostart') === '1' && !autostarted.current) {
      autostarted.current = true;
      window.setTimeout(() => void start('demo'), 600);
    }
  }, [start]);

  const reset = useCallback(() => {
    stopStream();
    setPhase('idle');
    setAnalysis(null);
    setProgress(0);
    setLiveBpm(null);
    setSaved(false);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, [stopStream]);

  const measuring = phase === 'measuring' || phase === 'starting';
  const chip = demo
    ? 'Demo signal'
    : measuring
      ? 'Reading'
      : phase === 'done'
        ? 'Done'
        : phase === 'refused'
          ? 'No reading'
          : 'Ready';

  return (
    <section
      className="meter"
      data-phase={phase}
      data-demo={demo}
      aria-live="polite"
    >
      <div className="meter-top">
        <span className="meter-label">Pulse</span>
        <span
          className={`chip ${measuring ? 'live' : phase === 'done' ? 'good' : ''}`}
        >
          {chip}
        </span>
      </div>

      {phase === 'done' && analysis?.bpm ? (
        <div className="readout">
          <div className="bpm num">
            {analysis.bpm}
            <small>bpm</small>
          </div>

          <div className="readout-side">
            {analysis.beats} beats in {Math.round(analysis.duration)}s
          </div>
        </div>
      ) : measuring ? (
        <div className="readout">
          {liveBpm ? (
            <div className="bpm num">
              {liveBpm}
              <small>bpm</small>
            </div>
          ) : (
            <div className="readout-side">
              Listening for a beat…
            </div>
          )}

          <div className="readout-side">
            {Math.round(progress * 100)}% of 30s
          </div>
        </div>
      ) : (
        <div className="readout">
          <div className="readout-side">
            {phase === 'refused' ? 'No number, on purpose' : 'Nothing measured yet'}
          </div>
        </div>
      )}

      <div className="signal trace-wrap">
        <svg
          className="ink-filter"
          width="0"
          height="0"
          aria-hidden="true"
        >
          <defs>
            <filter id="pulse-ink" colorInterpolationFilters="sRGB">
              {/* Map the canvas line and peak dots to signal red and ink. */}
              <feColorMatrix
                values="1.120 .098 0 0 0
                        .208 .232 0 0 0
                        .135 .222 0 0 0
                        0 0 0 1 0"
              />
            </filter>
          </defs>
        </svg>

        <canvas ref={canvasRef} aria-hidden="true" />

        {phase === 'idle' && (
          <div className="trace-empty">
            <svg viewBox="0 0 96 80" aria-hidden="true">
              <path d="M12 70V18A10 10 0 0 1 22 8h43a10 10 0 0 1 10 10v14" />
              <circle cx="33" cy="29" r="12" />
              <circle cx="33" cy="29" r="6" />
              <circle cx="56" cy="29" r="4" />
              <path d="M56 73 30 47a13 13 0 0 1 18-19l39 39" />
              <path d="M40 50l-6-6a7 7 0 0 1 10-10l6 6z" />
            </svg>

            The trace appears here once the camera sees your fingertip.
          </div>
        )}

        {phase === 'starting' && (
          <div className="trace-empty">Opening the camera…</div>
        )}
      </div>

      <video ref={videoRef} playsInline muted className="camera" />

      {(phase === 'done' || phase === 'refused') && analysis && (
        <div className="quality">
          <div className="quality-row">
            <span>Signal quality</span>
            <span className="num">{analysis.quality} / 100</span>
          </div>

          <progress
            className={`bar ${analysis.quality < 60 ? 'warn' : ''}`}
            max={100}
            value={Math.max(3, analysis.quality)}
            aria-hidden="true"
          />
        </div>
      )}

      {phase === 'done' && (
        <div className="note ok">
          <p>
            {analysis && analysis.quality >= 75
              ? 'Clean signal. An approximate camera estimate, not a measurement: nothing here has been checked against a medical device.'
              : 'Readable, but not the cleanest signal. Treat the number as a rough guide.'}
          </p>

          <p>
            Saved to today{saved ? '' : '…'}. A camera pulse is approximate; it is not a medical reading.
          </p>
        </div>
      )}

      {phase === 'refused' && analysis?.reason && (
        <div className="note bad">
          <p>{analysis.reason}</p>

          <p>
            Pulse would rather show nothing than a number it cannot stand behind.
          </p>
        </div>
      )}

      {phase === 'error' && error && (
        <div className="note bad">
          <p>{error}</p>
        </div>
      )}

      {torch === false && phase === 'measuring' && (
        <div className="note ok">
          <p>
            This camera didn&rsquo;t offer the flash. Cover the lens fully with your fingertip in a lit room and it will still work.
          </p>
        </div>
      )}

      <p className="disclaimer">
        {demo
          ? 'Demo signal: this trace is generated, not from your camera, so you can see how a reading looks.'
          : 'Cover the rear camera and flash with your fingertip. Keep still and let it run. Pulse is not a medical device and gives no medical advice.'}
      </p>

      <div className="meter-actions">
        {measuring ? (
          <button className="btn btn-ghost" onClick={reset}>
            Stop
          </button>
        ) : (
          <button className="btn" onClick={() => start()}>
            {phase === 'idle' ? 'Start a 30-second reading' : 'Read again'}
          </button>
        )}
      </div>
    </section>
  );
}
