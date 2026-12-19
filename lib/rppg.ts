// Remote photoplethysmography (rPPG) over a face.
//
// The camera sees the face; with every heartbeat the blood under the skin
// changes colour very slightly. Averaging the green/red/blue channels over a
// patch of skin turns that into a waveform. The pipeline follows POS (Wang et
// al. 2017): combine the channels so that motion and lighting changes cancel,
// then band-pass, find the beats, and read the rate and the beat-to-beat
// variability off them.

export type RGB = { r: number; g: number; b: number };
export type Frame = { t: number; rgb: RGB; regions: Regions };
export type Regions = {
  forehead: number; // mean luminance 0-255
  eyes: number;
  underEye: number;
  cheeks: number;
  skinHex: string;
  motion: number;
};

export type Refusal = 'too_short' | 'weak_signal' | 'unstable' | 'too_few_beats' | null;

export type ScanResult = {
  bpm: number | null;
  quality: number;
  refused: Refusal;
  reason: string | null;
  beats: number;
  rmssd: number | null;
  sdnn: number | null;
  breathsPerMin: number | null;
  trace: number[];
  peaks: number[];
  hz: number;
  duration: number;
  visuals: {
    underEyeShadow: number; // 0 = none, 1 = dark
    skinHex: string;
    skinLuma: number; // 0-100
    blinkRate: number | null; // per minute
    motion: number; // 0-100, how much the head moved
    steadiness: number; // 0-100
  };
};

export const HZ = 30;

export const REFUSAL_COPY: Record<string, string> = {
  too_short: 'The scan needs about 20 seconds of a steady face. Keep still for the whole time.',
  weak_signal: 'Too little colour change reached the camera. Face a window or a lamp so your face is evenly lit, and try again.',
  unstable: 'The beats were too uneven to read. Sit still, breathe normally, and keep your head inside the guide.',
  too_few_beats: 'Not enough clean beats in the scan. Better light and less movement will fix it.',
};

function mean(a: number[]): number {
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
}

function stdev(a: number[]): number {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(mean(a.map((v) => (v - m) * (v - m))));
}

function median(a: number[]): number {
  if (!a.length) return 0;
  const s = [...a].sort((p, q) => p - q);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Uniform grid over uneven frame times. */
export function resample(values: number[], times: number[], hz = HZ): number[] {
  if (values.length < 8) return [];
  const t0 = times[0];
  const t1 = times[times.length - 1];
  const n = Math.floor((t1 - t0) * hz);
  if (n < 30) return [];
  const out = new Array<number>(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + i / hz;
    while (j < times.length - 2 && times[j + 1] < t) j++;
    const span = times[j + 1] - times[j];
    const f = span > 0 ? Math.min(1, Math.max(0, (t - times[j]) / span)) : 0;
    out[i] = values[j] + (values[j + 1] - values[j]) * f;
  }
  return out;
}

function detrend(x: number[], hz = HZ): number[] {
  const w = Math.max(3, Math.round(hz * 1.2));
  const out = new Array<number>(x.length);
  let sum = 0;
  for (let i = 0; i < x.length; i++) {
    sum += x[i];
    if (i >= w) sum -= x[i - w];
    out[i] = x[i] - sum / Math.min(i + 1, w);
  }
  return out;
}

type Coeffs = { b0: number; b1: number; b2: number; a1: number; a2: number };

function highpass(fc: number, hz = HZ, q = 0.7071): Coeffs {
  const w0 = (2 * Math.PI * fc) / hz;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: ((1 + cos) / 2) / a0,
    b1: (-(1 + cos)) / a0,
    b2: ((1 + cos) / 2) / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
}

function lowpass(fc: number, hz = HZ, q = 0.7071): Coeffs {
  const w0 = (2 * Math.PI * fc) / hz;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: ((1 - cos) / 2) / a0,
    b1: (1 - cos) / a0,
    b2: ((1 - cos) / 2) / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
}

function biquad(x: number[], c: Coeffs): number[] {
  const y = new Array<number>(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

function bandpass(x: number[], hz = HZ): number[] {
  return biquad(biquad(x, highpass(0.7, hz)), lowpass(3.5, hz));
}

function smooth3(x: number[]): number[] {
  const y = new Array<number>(x.length);
  for (let i = 0; i < x.length; i++) {
    const a = x[i - 1] ?? x[i];
    const b = x[i];
    const c = x[i + 1] ?? x[i];
    y[i] = (a + 2 * b + c) / 4;
  }
  return y;
}

function findPeaks(x: number[], hz = HZ, refractoryS = 0.33): number[] {
  const n = x.length;
  if (n < 12) return [];
  const minDist = Math.max(2, Math.round(refractoryS * hz));
  const win = Math.round(0.9 * hz);
  const cand: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (!(x[i] > x[i - 1] && x[i] >= x[i + 1])) continue;
    let localMax = 0;
    for (let j = Math.max(0, i - win); j < Math.min(n, i + win); j++) {
      if (x[j] > localMax) localMax = x[j];
    }
    if (localMax > 0 && x[i] >= 0.5 * localMax) cand.push(i);
  }
  const out: number[] = [];
  for (const i of cand) {
    const last = out[out.length - 1];
    if (last !== undefined && i - last < minDist) {
      if (x[i] > x[last]) out[out.length - 1] = i;
    } else out.push(i);
  }
  return out;
}

/**
 * How much of the signal's power sits at the heart rate (and its first
 * harmonic) rather than in noise. Rate-relative, so a slow pulse is judged on
 * its own terms instead of falling off a fixed band edge.
 */
function purity(x: number[], hz = HZ, f0 = 1): number {
  const nfft = 1024;
  const n = Math.min(x.length, nfft);
  const buf = new Array<number>(nfft).fill(0);
  const start = Math.max(0, Math.floor((x.length - n) / 2));
  const m = mean(x.slice(start, start + n));
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, n - 1));
    buf[i] = (x[start + i] - m) * w;
  }
  let band = 0;
  let total = 0;
  for (let k = 1; k < nfft / 2; k++) {
    const f = (k * hz) / nfft;
    if (f < 0.4 || f > 5) continue;
    let re = 0;
    let im = 0;
    const step = (2 * Math.PI * k) / nfft;
    for (let i = 0; i < nfft; i++) {
      re += buf[i] * Math.cos(step * i);
      im -= buf[i] * Math.sin(step * i);
    }
    const p = re * re + im * im;
    total += p;
    if (Math.abs(f - f0) <= 0.22 || Math.abs(f - 2 * f0) <= 0.2) band += p;
  }
  return total > 0 ? band / total : 0;
}

/**
 * The dominant repeat period of the waveform, by autocorrelation. Much steadier
 * than counting peaks when the pulse has a dicrotic notch.
 */
function dominantPeriod(x: number[], hz = HZ): number {
  const n = x.length;
  if (n < hz * 4) return 0;
  const m = mean(x);
  const v = x.map((a) => a - m);
  const minLag = Math.max(2, Math.round(0.3 * hz));
  const maxLag = Math.min(n - 2, Math.round(2 * hz));
  const scores: number[] = [];
  let best = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < n; i++) sum += v[i] * v[i + lag];
    const score = sum / (n - lag);
    scores[lag] = score;
    if (score > best) best = score;
  }
  // Prefer the shortest lag that is nearly as strong as the best one: a pulse
  // correlates with itself at twice its period too, and that is not the rate.
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (scores[lag] >= best * 0.9) return lag / hz;
  }
  return 0;
}

/**
 * POS: project the normalised RGB traces onto a plane that cancels specular
 * light and head motion, which is what makes a face readable at all.
 */
export function posSignal(frames: Frame[]): { values: number[]; times: number[] } {
  const times = frames.map((f) => f.t);
  const R = frames.map((f) => f.rgb.r);
  const G = frames.map((f) => f.rgb.g);
  const B = frames.map((f) => f.rgb.b);
  const mR = mean(R) || 1;
  const mG = mean(G) || 1;
  const mB = mean(B) || 1;
  const s1: number[] = [];
  const s2: number[] = [];
  for (let i = 0; i < frames.length; i++) {
    const r = R[i] / mR;
    const g = G[i] / mG;
    const b = B[i] / mB;
    s1.push(g - b);
    s2.push(-2 * r + g + b);
  }
  const sd2 = stdev(s2) || 1;
  const alpha = stdev(s1) / sd2;
  const h = s1.map((v, i) => v + alpha * s2[i]);
  return { values: h, times };
}

/**
 * Breathing, from the same waveform. Each breath swells and fades the whole
 * pulse signal, so a slow band (0.1-0.5 Hz) carries the respiratory rate.
 */
export function breathRate(x: number[], hz = HZ): number | null {
  if (x.length < hz * 10) return null;
  const slow = biquad(biquad(x, highpass(0.1, hz, 0.9)), lowpass(0.5, hz, 0.9));
  const n = slow.length;
  const m = mean(slow);
  const v = slow.map((a) => a - m);
  const minLag = Math.max(3, Math.round(2 * hz)); // 30 breaths/min
  const maxLag = Math.min(n - 2, Math.round(10 * hz)); // 6 breaths/min
  if (maxLag <= minLag) return null;
  const scores: number[] = [];
  let best = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < n; i++) sum += v[i] * v[i + lag];
    const score = sum / (n - lag);
    scores[lag] = score;
    if (score > best) best = score;
  }
  if (!(best > 0)) return null;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (scores[lag] >= best * 0.9) {
      const rate = 60 / (lag / hz);
      if (rate < 4 || rate > 40) return null;
      return Math.round(rate);
    }
  }
  return null;
}

export function analyzeFace(frames: Frame[], hz = HZ): ScanResult {
  const duration = frames.length ? frames[frames.length - 1].t - frames[0].t : 0;
  const visuals = visualRead(frames);

  const empty: ScanResult = {
    bpm: null, quality: 0, refused: 'too_short', reason: REFUSAL_COPY.too_short,
    beats: 0, rmssd: null, sdnn: null, breathsPerMin: null, trace: [], peaks: [], hz, duration, visuals,
  };
  if (duration < 12 || frames.length < 240) return empty;

  const { values, times } = posSignal(frames);
  const grid = resample(values, times, hz);
  if (grid.length < hz * 10) return empty;
  const trace = smooth3(bandpass(detrend(grid, hz), hz));

  const period = dominantPeriod(trace, hz);
  if (!period) return empty;
  const peaks = findPeaks(trace, hz, Math.max(0.33, period * 0.62));
  const pos = peaks.map((i) => {
    const a = trace[i - 1] ?? trace[i];
    const b = trace[i];
    const c = trace[i + 1] ?? trace[i];
    const denom = a - 2 * b + c;
    const off = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
    return i + Math.max(-0.5, Math.min(0.5, off));
  });

  const rr: number[] = [];
  for (let i = 1; i < pos.length; i++) {
    const d = (pos[i] - pos[i - 1]) / hz;
    if (d >= 0.3 && d <= 2) rr.push(d);
  }
  const med = median(rr);
  const steady = rr.filter((r) => r >= med * 0.62 && r <= med * 1.55);
  const cv = med > 0 ? (1.4826 * median(steady.map((r) => Math.abs(r - med)))) / med : 1;
  const bpm = steady.length ? Math.round(60 / mean(steady)) : period ? Math.round(60 / period) : null;

  // HRV from beat-to-beat gaps. Short windows make this a rough number, so it
  // is reported as such.
  let rmssd: number | null = null;
  let sdnn: number | null = null;
  if (steady.length >= 12 && cv < 0.1) {
    const diffs: number[] = [];
    for (let i = 1; i < steady.length; i++) diffs.push((steady[i] - steady[i - 1]) * 1000);
    const meanRrMs = mean(steady) * 1000;
    const candidateRmssd = Math.sqrt(mean(diffs.map((d) => d * d)));
    const candidateSdnn = stdev(steady.map((r) => r * 1000));
    // Plausibility: variation beyond a third of the mean gap is beat timing
    // noise, not a heart rhythm. Better to say nothing than to print it.
    if (candidateRmssd < meanRrMs * 0.18 && candidateSdnn < meanRrMs * 0.25) {
      rmssd = Math.round(candidateRmssd);
      sdnn = Math.round(candidateSdnn);
    }
  }

  const breathsPerMin = breathRate(detrend(grid, hz), hz);
  const p = purity(trace, hz, bpm ? bpm / 60 : med > 0 ? 1 / med : 1);
  const coverage = Math.min(1, peaks.length / Math.max(1, duration * 1.05));
  const q = Math.round(100 * (0.5 * Math.min(1, Math.max(0, (p - 0.3) / 0.5)) + 0.3 * Math.min(1, Math.max(0, (0.25 - cv) / 0.2)) + 0.2 * coverage));

  let refused: Refusal = null;
  if (p < 0.4) refused = 'weak_signal';
  else if (peaks.length < 10) refused = 'too_few_beats';
  else if (cv > 0.25) refused = 'unstable';
  else if (q < 50) refused = 'too_few_beats';
  else if (bpm !== null && (bpm < 40 || bpm > 180)) refused = 'unstable';

  return {
    bpm: refused ? null : bpm,
    quality: q,
    refused,
    reason: refused ? REFUSAL_COPY[refused] : null,
    beats: peaks.length,
    rmssd: refused ? null : rmssd,
    sdnn: refused ? null : sdnn,
    breathsPerMin: refused ? null : breathsPerMin,
    trace,
    peaks,
    hz,
    duration,
    visuals,
  };
}

/** What the pixels show, under this light, in this frame. */
export function visualRead(frames: Frame[]): ScanResult['visuals'] {
  const tail = frames.slice(Math.floor(frames.length * 0.25));
  const use = tail.length ? tail : frames;
  const underEye = mean(use.map((f) => f.regions.underEye));
  const cheeks = mean(use.map((f) => f.regions.cheeks)) || 1;
  const shadow = Math.max(0, Math.min(1, (cheeks - underEye) / cheeks));

  const skin = use.length ? use[use.length - 1].regions.skinHex : '#000000';
  const luma = (cheeks / 255) * 100;

  const eyeSeries = use.map((f) => f.regions.eyes);
  const eyeMean = mean(eyeSeries) || 1;
  let blinks = 0;
  let below = false;
  for (const v of eyeSeries) {
    const dip = (eyeMean - v) / eyeMean;
    if (!below && dip > 0.035) {
      blinks += 1;
      below = true;
    } else if (below && dip < 0.02) {
      below = false;
    }
  }
  const span = use.length > 1 ? use[use.length - 1].t - use[0].t : 0;
  const blinkRate = span > 4 ? Math.round((blinks / span) * 60) : null;

  const motion = mean(use.map((f) => f.regions.motion));
  return {
    underEyeShadow: Math.round(shadow * 100) / 100,
    skinHex: skin,
    skinLuma: Math.round(luma),
    blinkRate,
    motion: Math.round(Math.min(100, motion * 100)),
    steadiness: Math.round(Math.max(0, 100 - Math.min(100, motion * 140))),
  };
}

export const FACE_COPY = {
  notMedical: 'A face scan reads pixels. It is not a diagnosis and it cannot tell you whether you are healthy, ill or tired.',
  lighting: 'Everything the visual part reports changes with the light, the angle and the camera. It is only worth comparing against your own scans in similar light.',
};

/** Synthetic face frames for the demo: same shape the camera produces. */
export function demoFrames(durationS = 20, bpm = 64, hz = HZ): Frame[] {
  const out: Frame[] = [];
  const f = bpm / 60;
  for (let i = 0; i < durationS * hz; i++) {
    const t = i / hz;
    const phase = 2 * Math.PI * f * t;
    // Blood volume: green dips as the pulse arrives.
    const pulse = -1.05 * Math.sin(phase) - 0.18 * Math.sin(2 * phase + 0.5);
    const breath = 0.35 * Math.sin(2 * Math.PI * 0.23 * t);
    const jitter = () => (Math.random() - 0.5) * 0.18;
    const g = 138 + pulse + breath + jitter();
    const r = 176 + 0.4 * pulse + breath + jitter();
    const b = 132 + 0.2 * pulse + breath + jitter();
    const cheek = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const blink = Math.random() < 0.004 ? 9 : 0;
    out.push({
      t,
      rgb: { r, g, b },
      regions: {
        forehead: cheek + 9,
        eyes: cheek + 4 - blink,
        underEye: cheek - 14,
        cheeks: cheek,
        skinHex: `#${Math.round(r).toString(16).padStart(2, '0')}${Math.round(g).toString(16).padStart(2, '0')}${Math.round(b).toString(16).padStart(2, '0')}`,
        motion: 0.06 + Math.random() * 0.05,
      },
    });
  }
  return out;
}
