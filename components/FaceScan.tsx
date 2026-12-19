'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeFace, demoFrames, FACE_COPY, type Frame, type ScanResult } from '@/lib/rppg';
import { saveFaceScan } from '@/lib/store';

const DURATION = 20;
const HZ = 30;

type Phase = 'idle' | 'starting' | 'scanning' | 'done' | 'refused' | 'error';

type FaceBox = { x: number; y: number; w: number; h: number };

export default function FaceScan() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [liveBpm, setLiveBpm] = useState<number | null>(null);
  const [faceSeen, setFaceSeen] = useState(false);
  const [boxPct, setBoxPct] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [saved, setSaved] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const framesRef = useRef<Frame[]>([]);
  const timerRef = useRef<number | null>(null);
  const previewRef = useRef<number | null>(null);
  const runningRef = useRef(false);
  const autostarted = useRef(false);

  const stop = useCallback(() => {
    runningRef.current = false;
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    if (previewRef.current !== null) window.clearInterval(previewRef.current);
    timerRef.current = null;
    previewRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const draw = useCallback((trace: number[], peaks: number[]) => {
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
    ctx.strokeStyle = '#c33326';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = '#191917';
    for (const p of peaks) {
      ctx.beginPath();
      ctx.arc(p * step, mid - trace[p] * scale, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }, []);

  const finish = useCallback((frames: Frame[]) => {
    const analysis = analyzeFace(frames);
    setResult(analysis);
    setPhase(analysis.refused ? 'refused' : 'done');
    setProgress(1);
    if (analysis.trace.length) draw(analysis.trace, analysis.peaks);
    saveFaceScan({
      bpm: analysis.bpm,
      quality: analysis.quality,
      rmssd: analysis.rmssd,
      sdnn: analysis.sdnn,
      breathsPerMin: analysis.breathsPerMin,
      accepted: !analysis.refused,
      visuals: analysis.visuals,
    });
    setSaved(true);
  }, [draw]);

  const sampleRegions = useCallback((ctx: CanvasRenderingContext2D, box: FaceBox, video: HTMLVideoElement, prev: FaceBox | null) => {
    const S = 64;
    ctx.drawImage(video, box.x, box.y, box.w, box.h, 0, 0, S, S);
    const data = ctx.getImageData(0, 0, S, S).data;
    const band = (from: number, to: number) => {
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = Math.floor(S * from); y < Math.floor(S * to); y++) {
        for (let x = Math.floor(S * 0.18); x < Math.floor(S * 0.82); x++) {
          const i = (y * S + x) * 4;
          r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
        }
      }
      if (!n) return { r: 0, g: 0, b: 0, l: 0 };
      r /= n; g /= n; b /= n;
      return { r, g, b, l: 0.2126 * r + 0.7152 * g + 0.0722 * b };
    };
    const forehead = band(0.1, 0.24);
    const eyes = band(0.34, 0.46);
    const underEye = band(0.47, 0.57);
    const cheeks = band(0.58, 0.76);
    const motion = prev ? Math.min(1, (Math.abs(box.x - prev.x) + Math.abs(box.y - prev.y) + Math.abs(box.w - prev.w)) / (box.w * 0.4)) : 0;
    return {
      rgb: { r: cheeks.r, g: cheeks.g, b: cheeks.b },
      regions: {
        forehead: forehead.l,
        eyes: eyes.l,
        underEye: underEye.l,
        cheeks: cheeks.l,
        skinHex: `#${Math.round(cheeks.r).toString(16).padStart(2, '0')}${Math.round(cheeks.g).toString(16).padStart(2, '0')}${Math.round(cheeks.b).toString(16).padStart(2, '0')}`,
        motion,
      },
    };
  }, []);

  const scan = useCallback(async (mode?: 'demo' | 'camera') => {
    setError(null);
    setResult(null);
    setLiveBpm(null);
    setSaved(false);
    setProgress(0);
    framesRef.current = [];
    runningRef.current = true;
    const useDemo = mode === 'demo' || (mode !== 'camera' && demo);

    if (useDemo) {
      setPhase('scanning');
      const frames = demoFrames(DURATION, 64, HZ);
      let i = 0;
      const t0 = performance.now();
      timerRef.current = window.setInterval(() => {
        if (!runningRef.current) return;
        const want = Math.min(frames.length, Math.floor(((performance.now() - t0) / 1000) * HZ * 4));
        while (i < want) {
          framesRef.current.push(frames[i]);
          i++;
        }
        setProgress(Math.min(1, i / frames.length));
        if (i >= frames.length) {
          stop();
          finish(framesRef.current);
        }
      }, 33);
      previewRef.current = window.setInterval(() => {
        const got = framesRef.current;
        if (got.length < HZ * 3) return;
        const partial = analyzeFace(got.slice(-HZ * 14));
        if (partial.trace.length) {
          draw(partial.trace, partial.peaks);
          return;
        }
        const recent = got.slice(-HZ * 6).map((f) => f.rgb.g);
        const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
        draw(recent.map((v) => v - avg), []);
      }, 700);
      return;
    }

    setPhase('starting');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser will not give the page the front camera.');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error('Video element missing');
      video.srcObject = stream;
      await video.play();
      setPhase('scanning');

      const work = document.createElement('canvas');
      work.width = 64;
      work.height = 64;
      const ctx = work.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas unavailable');

      const Detector = (window as unknown as { FaceDetector?: new (o: { fastMode: boolean; maxDetectedFaces: number }) => { detect: (v: HTMLVideoElement) => Promise<{ boundingBox: { x: number; y: number; width: number; height: number } }[]> } }).FaceDetector;
      const detector = Detector ? new Detector({ fastMode: true, maxDetectedFaces: 1 }) : null;

      let prevBox: FaceBox | null = null;
      let lastDetect = 0;
      let box: FaceBox | null = null;
      const t0 = performance.now();

      timerRef.current = window.setInterval(async () => {
        if (!runningRef.current || !video.videoWidth) return;
        const elapsed = (performance.now() - t0) / 1000;
        const now = performance.now();
        if (detector && now - lastDetect > 500) {
          lastDetect = now;
          try {
            const faces = await detector.detect(video);
            const b = faces[0]?.boundingBox;
            box = b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
            setFaceSeen(Boolean(b));
            if (b && video.videoWidth) {
              setBoxPct({
                x: (b.x / video.videoWidth) * 100,
                y: (b.y / video.videoHeight) * 100,
                w: (b.width / video.videoWidth) * 100,
                h: (b.height / video.videoHeight) * 100,
              });
            } else {
              setBoxPct(null);
            }
          } catch {
            box = null;
          }
        }
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const useBox: FaceBox = box ?? { x: vw * 0.28, y: vh * 0.16, w: vw * 0.44, h: vh * 0.62 };
        const sample = sampleRegions(ctx, useBox, video, prevBox);
        prevBox = useBox;
        framesRef.current.push({ t: elapsed, ...sample });
        setProgress(Math.min(1, elapsed / DURATION));
        if (elapsed >= DURATION) {
          stop();
          finish(framesRef.current);
        }
      }, 1000 / HZ);

      previewRef.current = window.setInterval(() => {
        const frames = framesRef.current;
        if (frames.length < HZ * 3) return;
        const partial = analyzeFace(frames.slice(-HZ * 14));
        if (partial.trace.length) {
          draw(partial.trace, partial.peaks);
          setLiveBpm(partial.bpm);
          return;
        }
        // Too early for a rate: still show the shape of the signal so the
        // screen is not blank while it settles.
        const recent = frames.slice(-HZ * 6).map((f) => f.rgb.g);
        if (recent.length < 30) return;
        const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
        draw(recent.map((v) => v - avg), []);
      }, 700);
    } catch (err) {
      stop();
      setPhase('error');
      const name = (err as Error)?.name ?? '';
      setError(
        name === 'NotAllowedError'
          ? 'Camera access was refused. The face scan needs the front camera; you can allow it in the browser settings for this site and try again.'
          : (err as Error)?.message || 'The front camera could not be opened.',
      );
    }
  }, [demo, draw, finish, sampleRegions, stop]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const isDemo = params.get('demo') === '1';
    if (isDemo) setDemo(true);
    if (params.get('autostart') === '1' && !autostarted.current) {
      autostarted.current = true;
      window.setTimeout(() => void scan(isDemo ? 'demo' : 'camera'), 600);
    }
  }, [scan]);

  const reset = useCallback(() => {
    stop();
    setPhase('idle');
    setResult(null);
    setProgress(0);
    setLiveBpm(null);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, [stop]);

  const scanning = phase === 'scanning' || phase === 'starting';
  const v = result?.visuals;

  return (
    <section className="meter" data-phase={phase} data-demo={demo ? 'true' : 'false'}>
      <div className="meter-top">
        <span className="meter-label">Face scan</span>
        <span className={`chip ${scanning ? 'live' : phase === 'done' ? 'good' : ''}`}>
          {demo ? 'Demo signal' : scanning ? 'Reading' : phase === 'done' ? 'Done' : phase === 'refused' ? 'No reading' : 'Ready'}
        </span>
      </div>

      {phase === 'done' && result?.bpm ? (
        <div className="readout">
          <div className="bpm num">
            {result.bpm}
            <small>bpm</small>
          </div>
          <div className="readout-side">Pulse estimate</div>
        </div>
      ) : scanning ? (
        <div className="readout">
          <h2 className="face-title num">
            {phase === 'starting' ? 'Opening camera…' : `${Math.max(0, Math.ceil(DURATION * (1 - progress)))} s left`}
          </h2>
          <div className="readout-side">{demo ? 'Demo face' : 'Stay centred'}</div>
        </div>
      ) : (
        <div className="readout">
          <h2 className="face-title">
            {phase === 'refused' ? 'No reading' : phase === 'error' ? 'Camera unavailable' : 'Face the light'}
          </h2>
          <div className="readout-side">Front camera</div>
        </div>
      )}

      <div className="signal trace-wrap">
        <canvas ref={canvasRef} aria-hidden="true" />
        {phase === 'idle' && (
          <div className="trace-empty">
            <svg viewBox="0 0 96 80" aria-hidden="true">
              <ellipse cx="48" cy="40" rx="26" ry="32" />
              <path d="M31 34c5-4 9-4 14 0M51 34c5-4 9-4 14 0M40 56c5 4 11 4 16 0" />
            </svg>
            The face trace appears here. Front camera, twenty seconds, no flash.
          </div>
        )}
        {phase === 'starting' && <div className="trace-empty">Opening the front camera…</div>}
      </div>

      <div className="face-capture">
        <div className="face-preview-wrap">
          <video ref={videoRef} playsInline muted autoPlay className="face-preview" />
          <svg className="face-roi" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {boxPct ? (
              <rect x={boxPct.x} y={boxPct.y} width={boxPct.w} height={boxPct.h} />
            ) : (
              <rect x="24" y="12" width="52" height="72" className="guide" />
            )}
          </svg>
        </div>
        <div className="face-capture-copy">
          <p className="face-capture-hint">
            {demo
              ? 'Demo scan: the preview stays empty because there is no camera feed.'
              : faceSeen
                ? 'In frame. Hold still.'
                : 'Move your face into the frame.'}
          </p>
          <p className="face-conditions">Front camera, mirrored, no flash</p>
        </div>
      </div>

      {(phase === 'done' || phase === 'refused') && result && (
        <div className="quality">
          <div className="quality-row">
            <span>Signal quality</span>
            <span className="num">{result.quality} / 100</span>
          </div>
          <progress className={`bar ${result.quality < 60 ? 'warn' : ''}`} max={100} value={Math.max(3, result.quality)} aria-hidden="true" />
          {v && <p className="face-conditions">Head steadiness {v.steadiness}/100 · 20s, front camera, no flash</p>}
        </div>
      )}

      {phase === 'done' && result && (
        <>
          <dl className="face-values">
            <div>
              <dt>HRV</dt>
              <dd>
                {result.rmssd !== null && result.sdnn !== null
                  ? `RMSSD ${result.rmssd} ms · SDNN ${result.sdnn} ms`
                  : 'Beat timing unclear'}
              </dd>
            </div>
            <div>
              <dt>Breathing</dt>
              <dd>{result.breathsPerMin !== null ? `${result.breathsPerMin} breaths/min` : 'No clear breathing pattern'}</dd>
            </div>
          </dl>

          {v && (
            <details className="face-observations">
              <summary>Visual observations</summary>
              <p>Lighting can change how skin tone and shadows appear. These are observations only.</p>
              <ul>
                <li>{v.underEyeShadow > 0.13 ? 'Shadows are visible beneath the eyes.' : 'There is little visible shadow beneath the eyes.'}</li>
                <li>{v.skinLuma < 30 ? 'The face was dim in this light, which flattens skin tone.' : 'The visible skin tone appears fairly even in this light.'}</li>
                <li>{v.steadiness < 55 ? 'The head moved noticeably during the scan.' : 'The head stayed steady during the scan.'}</li>
              </ul>
            </details>
          )}
        </>
      )}

      {phase === 'refused' && result?.reason && (
        <div className="note bad">
          <p>{result.reason}</p>
          <p>Pulse would rather show nothing than a number it cannot stand behind.</p>
        </div>
      )}

      {phase === 'error' && error && (
        <div className="note bad">
          <p>{error}</p>
        </div>
      )}

      {scanning && !demo && !faceSeen && progress > 0.15 && (
        <div className="note bad">
          <p>No face detected. Sit in front of the phone at arm&rsquo;s length, with your whole face inside the frame.</p>
        </div>
      )}

      <p className="disclaimer">
        {demo
          ? 'Demo scan: this trace is generated, not from your camera, so you can see how a scan looks.'
          : 'This is a wellness estimate. Pulse is not a medical device.'}
      </p>

      <div className="meter-actions">
        {scanning ? (
          <button className="btn btn-ghost" onClick={reset}>
            Stop
          </button>
        ) : (
          <button className="btn" onClick={() => scan()}>
            {phase === 'idle' ? 'Scan my face, 20 seconds' : 'Scan again'}
          </button>
        )}
      </div>

      {saved && phase === 'done' && <p className="disclaimer">Saved on this phone, like every other reading.</p>}
    </section>
  );
}
