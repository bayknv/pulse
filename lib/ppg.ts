// Camera photoplethysmography (PPG) analysis.
//
// Input is a series of (time, red-channel) samples taken from the camera while a
// fingertip covers the lens with the torch on. The blood volume under the skin
// changes with every beat, so the red channel rises and falls at the heart rate.
// The pipeline: resample -> detrend -> bandpass -> find peaks -> rate + quality.

export type Sample = { t: number; v: number };

export type Refusal =
  | 'too_short'
  | 'weak_signal'
  | 'unstable'
  | 'too_few_beats'
  | null;

export type Analysis = {
  bpm: number | null;
  quality: number;
  refused: Refusal;
  reason: string | null;
  peaks: number[];
  trace: number[];
  hz: number;
  beats: number;
  rrCv: number;
  purity: number;
  duration: number;
};

export const REFUSAL_COPY: Record<string, string> = {
  too_short: 'Only a few seconds of signal came through. Keep your finger on the lens for the whole 30 seconds.',
  weak_signal: 'The camera barely saw a pulse. Cover the lens completely with your fingertip and press a little harder.',
  unstable: 'The beats were too uneven to read. Hold still, keep your finger steady, and try again.',
  too_few_beats: 'Not enough clean beats in 30 seconds. Cover the lens fully and keep still.',
};

export const HZ = 30;

function clamp01(x: number) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Linear-interpolate uneven camera timestamps onto a uniform grid. */
export function resample(samples: Sample[], hz = HZ): number[] {
  if (samples.length < 8) return [];
  const t0 = samples[0].t;
  const t1 = samples[samples.length - 1].t;
  const n = Math.floor((t1 - t0) * hz);
  if (n < 30) return [];
  const out = new Array<number>(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + i / hz;
    while (j < samples.length - 2 && samples[j + 1].t < t) j++;
    const a = samples[j];
    const b = samples[j + 1] ?? a;
    const span = b.t - a.t;
    const f = span > 0 ? clamp01((t - a.t) / span) : 0;
    out[i] = a.v + (b.v - a.v) * f;
  }
  return out;
}

/** Remove slow drift (breathing, hand pressure, ambient light) with a moving average. */
export function detrend(x: number[], hz = HZ): number[] {
  const w = Math.max(3, Math.round(hz * 1.2));
  const half = Math.floor(w / 2);
  const out = new Array<number>(x.length);
  let sum = 0;
  for (let i = 0; i < x.length; i++) {
    sum += x[i];
    if (i >= w) sum -= x[i - w];
    const count = Math.min(i + 1, w);
    const ma = sum / count;
    out[i] = x[i] - ma;
  }
  return out;
}

type Coeffs = { b0: number; b1: number; b2: number; a1: number; a2: number };

export function lowpass(fc: number, hz = HZ, q = 0.7071): Coeffs {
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

export function highpass(fc: number, hz = HZ, q = 0.7071): Coeffs {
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

function applyBiquad(x: number[], c: Coeffs): number[] {
  const y = new Array<number>(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = x[i];
    y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

/** Keep the 0.7-3.5 Hz band: 42-210 bpm, plus room for a fast pulse. */
export function bandpass(x: number[], hz = HZ): number[] {
  const hp = highpass(0.7, hz);
  const lp = lowpass(3.5, hz);
  return applyBiquad(applyBiquad(x, hp), lp);
}

/** Peak picking with a local reference so a drifting amplitude still reads. */
export function findPeaks(x: number[], hz = HZ): number[] {
  const n = x.length;
  if (n < 12) return [];
  const minDist = Math.max(2, Math.round(0.33 * hz)); // 180 bpm ceiling
  const win = Math.round(1.2 * hz);
  const cand: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (!(x[i] > x[i - 1] && x[i] >= x[i + 1])) continue;
    let localMax = 0;
    for (let j = Math.max(0, i - win); j < Math.min(n, i + win); j++) {
      if (x[j] > localMax) localMax = x[j];
    }
    if (localMax > 0 && x[i] >= 0.4 * localMax) cand.push(i);
  }
  const out: number[] = [];
  for (const i of cand) {
    const last = out[out.length - 1];
    if (last !== undefined && i - last < minDist) {
      if (x[i] > x[last]) out[out.length - 1] = i;
    } else {
      out.push(i);
    }
  }
  return out;
}

function median(a: number[]): number {
  if (!a.length) return 0;
  const s = [...a].sort((p, q) => p - q);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Power spectrum by DFT on a Hann-windowed, zero-padded slice. */
export function spectrum(x: number[], hz = HZ, nfft = 1024) {
  const n = Math.min(x.length, nfft);
  const buf = new Array<number>(nfft).fill(0);
  const start = Math.max(0, Math.floor((x.length - n) / 2));
  let mean = 0;
  for (let i = 0; i < n; i++) mean += x[start + i];
  mean /= Math.max(1, n);
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    buf[i] = (x[start + i] - mean) * w;
  }
  const bins = nfft / 2;
  const power = new Array<number>(bins).fill(0);
  const freqs = new Array<number>(bins).fill(0);
  for (let k = 0; k < bins; k++) {
    let re = 0, im = 0;
    const step = (2 * Math.PI * k) / nfft;
    for (let i = 0; i < nfft; i++) {
      const a = step * i;
      re += buf[i] * Math.cos(a);
      im -= buf[i] * Math.sin(a);
    }
    power[k] = re * re + im * im;
    freqs[k] = (k * hz) / nfft;
  }
  return { freqs, power };
}

export function analyze(samples: Sample[], opts: { minSeconds?: number } = {}): Analysis {
  const duration = samples.length ? samples[samples.length - 1].t - samples[0].t : 0;
  const empty: Analysis = {
    bpm: null, quality: 0, refused: 'too_short', reason: REFUSAL_COPY.too_short,
    peaks: [], trace: [], hz: HZ, beats: 0, rrCv: 1, purity: 0, duration,
  };
  if (duration < (opts.minSeconds ?? 12) || samples.length < 120) return empty;

  const raw = resample(samples, HZ);
  if (raw.length < HZ * 10) return empty;
  const trace = bandpass(detrend(raw, HZ), HZ);

  const peaks = findPeaks(trace, HZ);
  // Sub-sample peak position: a parabola through the three points around each
  // maximum removes most of the 1/30 s quantisation from the rate.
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
    const d = (pos[i] - pos[i - 1]) / HZ;
    if (d >= 0.3 && d <= 2.0) rr.push(d);
  }
  const med = median(rr);
  const absDev = rr.map((r) => Math.abs(r - med));
  const mad = median(absDev);
  const rrCv = med > 0 ? (1.4826 * mad) / med : 1;
  const steady = rr.filter((r) => r >= med * 0.6 && r <= med * 1.6);
  const meanRr = steady.length ? steady.reduce((x, y) => x + y, 0) / steady.length : med;

  const { freqs, power } = spectrum(trace, HZ);
  let band = 0, total = 0;
  for (let k = 0; k < power.length; k++) {
    const f = freqs[k];
    if (f >= 0.5 && f <= 5) {
      total += power[k];
      if (f >= 0.8 && f <= 2.6) band += power[k];
    }
  }
  const purity = total > 0 ? band / total : 0;

  let amp = 0;
  for (const p of peaks) amp += Math.abs(trace[p]);
  amp = peaks.length ? amp / peaks.length : 0;
  let noise = 0;
  for (const v of trace) noise += v * v;
  noise = Math.sqrt(noise / Math.max(1, trace.length));

  const beats = peaks.length;
  const coverage = clamp01(beats / Math.max(1, duration * 1.05));
  const qPurity = clamp01((purity - 0.35) / 0.45);
  const qRhythm = clamp01((0.22 - rrCv) / 0.18);
  const qCoverage = clamp01(coverage / 0.85);
  const quality = Math.round(100 * (0.45 * qPurity + 0.3 * qRhythm + 0.25 * qCoverage));

  const bpm = meanRr > 0 ? Math.round(60 / meanRr) : null;

  let refused: Refusal = null;
  if (amp < 1e-4 || noise < 1e-6) refused = 'weak_signal';
  else if (purity < 0.45) refused = 'weak_signal';
  else if (beats < 10) refused = 'too_few_beats';
  else if (rrCv > 0.22) refused = 'unstable';
  else if (quality < 55) refused = 'too_few_beats';
  else if (bpm !== null && (bpm < 40 || bpm > 180)) refused = 'unstable';

  return {
    bpm: refused ? null : bpm,
    quality,
    refused,
    reason: refused ? REFUSAL_COPY[refused] : null,
    peaks,
    trace,
    hz: HZ,
    beats,
    rrCv,
    purity,
    duration,
  };
}
