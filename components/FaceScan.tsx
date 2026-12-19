'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analyzeFace, demoFrames, FACE_COPY, type Frame, type ScanResult } from '@/lib/rppg';
import { listFaceScans, saveFaceScan, type FaceScan as StoredScan } from '@/lib/store';
import { summarise } from '@/lib/summary';

const DURATION = 20;
const HZ = 30;
const MOTION_MAX = 0.035;
const LUMA_MIN = 0.16;
const LUMA_MAX = 0.94;
const STUCK_AFTER = 4;

type Phase = 'idle' | 'starting' | 'scanning' | 'done' | 'refused' | 'error';

type FaceBox = { x: number; y: number; w: number; h: number };

/**
 * Four stages across the twenty seconds. The stage comes from time actually
 * captured, so pausing for a problem holds the stage as well as the count.
 */
const STAGES = [
  { key: 'settle', label: '01 / Settle', copy: 'Keep your head still. Let your shoulders relax.', share: 0.2 },
  { key: 'breathe', label: '02 / Breathe', copy: 'Breathe as you normally would.', share: 0.4 },
  { key: 'listen', label: '03 / Listen', copy: 'Stay still while Pulse checks the signal.', share: 0.2 },
  { key: 'finish', label: '04 / Finish', copy: 'Almost there. Stay as you are.', share: 0.2 },
] as const;

function whenLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const day = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return sameDay ? `Today ${time}` : `${day} ${time}`;
}

export default function FaceScan() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [boxPct, setBoxPct] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [saved, setSaved] = useState(false);
  const [stuck, setStuck] = useState<string | null>(null);
  const [history, setHistory] = useState<StoredScan[]>([]);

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

  useEffect(() => {
    setHistory(listFaceScans().slice().reverse());
  }, [saved]);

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
    const stepX = w / (trace.length - 1);
    ctx.beginPath();
    for (let i = 0; i < trace.length; i++) {
      const x = i * stepX;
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
      ctx.arc(p * stepX, mid - trace[p] * scale, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }, []);

  const finish = useCallback((frames: Frame[]) => {
    const analysis = analyzeFace(frames);
    setResult(analysis);
    setPhase(analysis.refused ? 'refused' : 'done');
    setStuck(null);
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

  const sampleRegions = useCallback(
    (ctx: CanvasRenderingContext2D, box: FaceBox, video: HTMLVideoElement, prevData: Uint8ClampedArray | null) => {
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
        return { r, g, b, l: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 };
      };
      const forehead = band(0.1, 0.24);
      const eyes = band(0.34, 0.46);
      const underEye = band(0.47, 0.57);
      const cheeks = band(0.58, 0.76);
      // Frame-to-frame change across the sampled face region: how much the head
      // moved between two frames, not how much the box moved.
      let motion = 0;
      if (prevData) {
        let sum = 0;
        for (let i = 1; i < data.length; i += 4) sum += Math.abs(data[i] - prevData[i]);
        motion = sum / (data.length / 4) / 255;
      }
      return {
        rgb: { r: cheeks.r, g: cheeks.g, b: cheeks.b },
        luma: cheeks.l,
        motion,
        regions: {
          forehead: forehead.l * 100,
          eyes: eyes.l * 100,
          underEye: underEye.l * 100,
          cheeks: cheeks.l * 100,
          skinHex: `#${Math.round(cheeks.r).toString(16).padStart(2, '0')}${Math.round(cheeks.g).toString(16).padStart(2, '0')}${Math.round(cheeks.b).toString(16).padStart(2, '0')}`,
          motion: Math.min(100, motion * 255 * 2),
        },
      };
    },
    [],
  );

  const scan = useCallback(async (mode?: 'demo' | 'camera') => {
    setError(null);
    setResult(null);
    setSaved(false);
    setProgress(0);
    setStuck(null);
    setBoxPct(null);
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
        const elapsed = (performance.now() - t0) / 1000;
        // Walk the same steps the camera path walks, so the demo shows the
        // real screen rather than a shortcut through it.
        const want = Math.min(frames.length, Math.floor(elapsed * HZ * 4));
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
      const stream = await Promise.race([
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        }),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('The camera did not start. Close other apps using it and try again.')), 10_000),
        ),
      ]);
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

      let box: FaceBox | null = null;
      let prevData: Uint8ClampedArray | null = null;
      let lastDetect = 0;
      let faceOk = false;
      let active = 0;
      let lastTick = performance.now();
      let stuckFor = 0;
      let stillFor = 0;
      const t0 = performance.now();

      timerRef.current = window.setInterval(async () => {
        if (!runningRef.current || !video.videoWidth) return;
        const now = performance.now();
        const dt = Math.min(0.2, (now - lastTick) / 1000);
        lastTick = now;

        if (detector && now - lastDetect > 400) {
          lastDetect = now;
          try {
            const faces = await detector.detect(video);
            const b = faces[0]?.boundingBox;
            box = b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
            faceOk = Boolean(b);
            setBoxPct(
              b && video.videoWidth
                ? {
                    x: (b.x / video.videoWidth) * 100,
                    y: (b.y / video.videoHeight) * 100,
                    w: (b.width / video.videoWidth) * 100,
                    h: (b.height / video.videoHeight) * 100,
                  }
                : null,
            );
          } catch {
            box = null;
          }
        }

        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const useBox: FaceBox = box ?? { x: vw * 0.28, y: vh * 0.16, w: vw * 0.44, h: vh * 0.62 };
        const sample = sampleRegions(ctx, useBox, video, prevData);
        prevData = ctx.getImageData(0, 0, 64, 64).data;
        framesRef.current.push({ t: active, ...sample });

        // Without a face detector the brightness of the sampled region is the
        // only sign of whether a face is in the box, so it stands in for one.
        const lightOk = sample.luma > LUMA_MIN && sample.luma < LUMA_MAX;
        const inFrame = detector ? faceOk && lightOk : lightOk;
        const stillOk = sample.motion < MOTION_MAX;

        if (!inFrame) {
          stuckFor += dt;
          stillFor = 0;
          setStuck(
            stuckFor > STUCK_AFTER
              ? sample.luma <= LUMA_MIN
                ? 'Too dark for the camera. Move towards a light or a window.'
                : sample.luma >= LUMA_MAX
                  ? 'Too bright behind you. Turn so the light is on your face.'
                  : 'Your face is not in the box. Line it up and the scan carries on.'
              : null,
          );
        } else if (!stillOk) {
          stuckFor += dt;
          stillFor = 0;
          setStuck(stuckFor > STUCK_AFTER ? 'Hold still for a moment. The count waits for you.' : null);
        } else {
          stillFor += dt;
          if (stillFor > 0.5) {
            stuckFor = 0;
            setStuck(null);
          }
          active += dt;
        }

        setProgress(Math.min(1, active / DURATION));

        if (active >= DURATION || (now - t0) / 1000 > 45) {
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
          return;
        }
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
    setStuck(null);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, [stop]);

  const scanning = phase === 'scanning' || phase === 'starting';
  const summary = useMemo(() => {
    if (!result) return null;
    // The scan that just finished is the newest stored one; compare against
    // everything before it.
    return summarise(result, history.slice(1));
  }, [result, history]);
  const remaining = Math.max(0, Math.ceil(DURATION * (1 - progress)));
  const captured = progress * DURATION;
  const stageIndex = captured < 4 ? 0 : captured < 12 ? 1 : captured < 16 ? 2 : 3;
  const stage = STAGES[stageIndex];
  const accepted = history.filter((h) => h.accepted && h.bpm !== null);
  const usualBpm = useMemo(() => {
    const nums = accepted.map((c) => c.bpm as number).sort((a, b) => a - b);
    if (!nums.length) return null;
    return nums[Math.floor(nums.length / 2)];
  }, [accepted]);

  return (
    <section className="meter" data-phase={phase} data-demo={demo ? 'true' : 'false'}>
      <div className="meter-top">
        <span className="meter-label">{scanning ? stage.label : 'Face scan'}</span>
        <span className={`chip ${scanning ? 'live' : phase === 'done' ? 'good' : ''}`}>
          {demo ? 'Demo signal' : scanning ? 'Reading' : phase === 'done' ? 'Done' : phase === 'refused' ? 'No reading' : 'Ready'}
        </span>
      </div>

      {phase === 'done' && summary && (
        <div className="face-summary-block">
          <span className="meter-label">{summary.label}</span>
          <p className="face-summary">{summary.lead}</p>
          {summary.note && <p className="face-summary-note">{summary.note}</p>}
        </div>
      )}

      {phase === 'done' && result?.bpm ? (
        <div className="readout">
          <div className="bpm num">
            {result.bpm}
            <small>bpm</small>
          </div>
          <div className="readout-side">Pulse estimate</div>
        </div>
      ) : scanning ? (
        <div className="readout face-readout">
          <div>
            <h2 className="face-title num">
              {phase === 'starting' ? 'Opening…' : stuck ? 'Waiting' : `${remaining} s left`}
            </h2>
            <p className="face-conditions">
              {phase === 'starting' ? 'Front camera' : demo ? 'Demo face' : stuck ? 'Paused' : 'Front camera'}
            </p>
          </div>

          <div className="face-preview-wrap">
            <video ref={videoRef} playsInline muted autoPlay className="face-preview" />
            <svg className="face-roi" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {boxPct ? (
                <rect x={boxPct.x} y={boxPct.y} width={boxPct.w} height={boxPct.h} />
              ) : (
                <rect x="26" y="12" width="48" height="72" className="guide" />
              )}
            </svg>
          </div>
        </div>
      ) : (
        <div className="readout">
          <h2 className="face-title">
            {phase === 'refused' ? 'No reading' : phase === 'error' ? 'Camera unavailable' : 'Take a moment.'}
          </h2>
          <div className="readout-side">Front camera</div>
        </div>
      )}

      {!scanning && phase !== 'done' && phase !== 'refused' && (
        <p className="face-capture-hint">
          Rest your phone at eye level. Find even light and let your breathing settle.
        </p>
      )}

      {scanning && phase !== 'starting' && (
        <div className="face-progress" aria-hidden="true">
          {STAGES.map((st, i) => {
            const from = STAGES.slice(0, i).reduce((a, b) => a + b.share, 0) * DURATION;
            const span = st.share * DURATION;
            const filled = Math.max(0, Math.min(1, (captured - from) / span));
            return (
              <span key={st.key} style={{ flexGrow: st.share * 10 }}>
                <i style={{ width: `${filled * 100}%` }} />
              </span>
            );
          })}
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

      {phase === 'done' && result && (
        <dl className="face-values">
          <div>
            <dt>Beat-to-beat</dt>
            <dd>
              {result.rmssd !== null && result.sdnn !== null
                ? `RMSSD ${Math.round(result.rmssd)} · SDNN ${Math.round(result.sdnn)} ms`
                : 'Beat timing unclear'}
            </dd>
          </div>
          <div>
            <dt>Breathing</dt>
            <dd>{result.breathsPerMin !== null ? `${Math.round(result.breathsPerMin)} a minute` : 'No clear pattern'}</dd>
          </div>
          <div>
            <dt>Signal</dt>
            <dd>{result.quality} / 100</dd>
          </div>
        </dl>
      )}

      {scanning && (
        <p className="face-capture-hint">
          {demo ? 'Demo scan: the preview stays empty because there is no camera feed.' : stuck ?? stage.copy}
        </p>
      )}

      <p className="disclaimer">
        {demo
          ? 'Demo scan: this trace is generated, not from your camera, so you can see how a scan looks.'
          : phase === 'refused' && result?.reason
            ? `${result.reason} ${FACE_COPY.notMedical}`
            : error ?? 'This is a wellness estimate. Pulse is not a medical device.'}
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

      <div className="checkins">
        <div className="checkins-head">
          <span className="meter-label">Check-ins</span>
          <span className="checkins-count">
            {accepted.length === 0 ? 'none yet' : `${accepted.length} saved`}
          </span>
        </div>
        {accepted.length === 0 ? (
          <p className="checkins-empty">
            Your check-ins collect here. One a day is enough for your own range to mean something.
          </p>
        ) : (
          <ul className="checkins-list">
            {accepted.slice(0, 6).map((c) => (
              <li key={c.at}>
                <span className="checkins-when">
                  {whenLabel(c.at)}
                  <em>
                    {usualBpm === null || accepted.length < 3
                      ? 'Building your reference'
                      : (c.bpm as number) > usualBpm * 1.05
                        ? 'Faster than usual'
                        : (c.bpm as number) < usualBpm * 0.95
                          ? 'Slower than usual'
                          : 'Close to your usual pulse'}
                  </em>
                </span>
                <span className="checkins-num">{c.bpm} bpm</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
