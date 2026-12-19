import type { ScanResult } from '@/lib/rppg';

export type CheckIn = {
  at: string;
  bpm: number | null;
  quality: number;
  rmssd: number | null;
  sdnn: number | null;
  breathsPerMin: number | null;
  accepted: boolean;
};

export type Summary = {
  /** Mono label above the sentence, e.g. "Your check-in · Today 17:52". */
  label: string;
  lead: string;
  note: string | null;
  /** How this check-in compares, for the history row. */
  short: string;
};

function median(values: number[]): number | null {
  const nums = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

function band(values: number[]): { centre: number; lower: number; upper: number } | null {
  const centre = median(values);
  if (centre === null) return null;
  const mad = median(values.map((v) => Math.abs(v - centre)));
  if (mad === null || mad === 0) return null;
  return { centre, lower: centre - 2 * mad, upper: centre + 2 * mad };
}

/** Morning, afternoon, evening or night, so like is compared with like. */
export function periodOf(iso: string): 'morning' | 'afternoon' | 'evening' | 'night' {
  const h = new Date(iso).getHours();
  if (h < 6) return 'night';
  if (h < 12) return 'morning';
  if (h < 18) return 'afternoon';
  return 'evening';
}

const PERIOD_WORD: Record<string, string> = {
  morning: 'morning',
  afternoon: 'afternoon',
  evening: 'evening',
  night: 'night',
};

const MIN_DAYS = 3;

/**
 * One plain sentence about how the check-in looks, then at most one supporting
 * sentence. Built only from this scan and the person's own earlier check-ins in
 * the same part of the day. No comparison with other people, no clinical norms,
 * no diagnosis, and no colour on faster or slower.
 */
export function summarise(scan: ScanResult, prior: CheckIn[], at: string = new Date().toISOString()): Summary {
  const label = `Your check-in · ${whenLabel(at)}`;

  if (scan.refused || scan.bpm === null) {
    return {
      label,
      lead: 'The signal was not clear enough for a reading.',
      note: 'Nothing was saved. Try again in even light, holding still.',
      short: 'Limited signal',
    };
  }

  const period = periodOf(at);
  const eligible = prior.filter((c) => c.accepted && c.bpm !== null && c.quality >= 60);
  const sameTime = eligible.filter((c) => periodOf(c.at) === period);
  const bpmBand = band(sameTime.map((c) => c.bpm as number));
  const days = new Set(sameTime.map((c) => c.at.slice(0, 10))).size;

  if (!eligible.length) {
    return {
      label,
      lead: 'This is your first check-in.',
      note: 'Future readings will give it context.',
      short: 'Building your reference',
    };
  }

  if (!bpmBand || days < MIN_DAYS) {
    return {
      label,
      lead: 'Your personal reference is still taking shape.',
      note:
        days === 0
          ? `This is your first ${PERIOD_WORD[period]} check-in. A few more ${PERIOD_WORD[period]}s will give it something to compare with.`
          : `${days} ${PERIOD_WORD[period]}${days === 1 ? '' : 's'} so far. A few more days and Pulse can describe what is usual for you.`,
      short: 'Building your reference',
    };
  }

  const bpm = scan.bpm;
  const rr = scan.breathsPerMin;
  const rrBand = band(sameTime.map((c) => c.breathsPerMin).filter((v): v is number => typeof v === 'number'));
  const rrDiff = rr !== null && rrBand ? (rr > rrBand.upper ? 'up' : rr < rrBand.lower ? 'down' : 'same') : 'unknown';

  const pulseDir = bpm > bpmBand.upper ? 'up' : bpm < bpmBand.lower ? 'down' : 'same';

  let lead: string;
  let short: string;
  if (pulseDir === 'same' && rrDiff === 'same') {
    lead = 'Your pulse and breathing are close to their usual levels for this time of day.';
    short = 'Close to your usual pulse';
  } else if (pulseDir === 'up') {
    lead = 'Your pulse is faster than in your recent check-ins around this time.';
    short = 'Faster than usual';
  } else if (pulseDir === 'down') {
    lead = 'Your pulse is slower than in your recent check-ins around this time.';
    short = 'Slower than usual';
  } else {
    lead = 'Your pulse is close to your usual level for this time of day.';
    short = 'Close to your usual pulse';
  }

  let note: string | null = null;
  if (rrDiff === 'up' || rrDiff === 'down') {
    note = `Your breathing was ${rrDiff === 'up' ? 'faster' : 'slower'} than in your recent check-ins.`;
  } else if (pulseDir !== 'same' || rrDiff === 'same') {
    // HRV only speaks when both measures point the same way.
    const rBand = band(sameTime.map((c) => c.rmssd).filter((v): v is number => typeof v === 'number'));
    const sBand = band(sameTime.map((c) => c.sdnn).filter((v): v is number => typeof v === 'number'));
    if (scan.rmssd !== null && scan.sdnn !== null && rBand && sBand) {
      const rDir = scan.rmssd > rBand.upper ? 'up' : scan.rmssd < rBand.lower ? 'down' : 'same';
      const sDir = scan.sdnn > sBand.upper ? 'up' : scan.sdnn < sBand.lower ? 'down' : 'same';
      if (rDir === sDir && rDir !== 'same') {
        note = `The time between beats varied ${rDir === 'up' ? 'more' : 'less'} than usual.`;
      }
    }
  }

  if (scan.quality < 60) {
    note = 'The signal was limited, so this reading is best viewed on its own.';
  }

  return { label, lead, note, short };
}

function whenLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const day = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return sameDay ? `Today ${time}` : `${day} ${time}`;
}
