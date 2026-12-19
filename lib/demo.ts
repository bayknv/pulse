import type { Sample } from './ppg';

/**
 * A synthetic camera trace for the demo screen: the same shape a fingertip
 * produces (a strong fundamental plus a dicrotic notch and some breathing
 * wander), pushed through the identical analysis pipeline as a real recording.
 */
export function demoSignal(durationS = 30, bpm = 62, hz = 30): Sample[] {
  const out: Sample[] = [];
  const f = bpm / 60;
  let phase = 0;
  for (let i = 0; i < durationS * hz; i++) {
    const t = i / hz;
    phase += (2 * Math.PI * f) / hz;
    // Pulse shape: fundamental + second harmonic (dicrotic notch) + third.
    const pulse =
      0.62 * Math.sin(phase) +
      0.24 * Math.sin(2 * phase + 0.7) +
      0.08 * Math.sin(3 * phase + 1.2);
    const breathing = 0.1 * Math.sin(2 * Math.PI * 0.22 * t);
    const jitter = (Math.random() - 0.5) * 0.02;
    const light = 168 + 5.5 * (pulse + breathing) + jitter;
    out.push({ t, v: light });
  }
  return out;
}
