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
  lead: string;
  note: string | null;
  tone: 'first' | 'steady' | 'up' | 'down' | 'none';
};

function median(values: number[]): number | null {
  const nums = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

const round = (n: number) => Math.round(n);

/**
 * One plain sentence about how the check-in looks, built only from the numbers
 * this scan produced and the person's own earlier check-ins. No comparison to
 * other people, no clinical norms, no diagnosis.
 */
export function summarise(scan: ScanResult, prior: CheckIn[]): Summary {
  if (scan.refused || scan.bpm === null) {
    return {
      lead: 'This check-in did not settle enough to read.',
      note: scan.reason
        ? `${scan.reason} Nothing was saved to your history.`
        : 'Nothing was saved to your history. Try again in even light, holding still.',
      tone: 'none',
    };
  }

  const bpm = scan.bpm;
  const rr = scan.breathsPerMin;
  const usable = prior.filter((c) => c.accepted && c.bpm !== null && c.quality >= 50);
  const baseBpm = median(usable.map((c) => c.bpm as number));

  if (baseBpm === null) {
    return {
      lead: `First check-in: ${round(bpm)} beats a minute${rr ? ` and about ${round(rr)} breaths a minute` : ''}.`,
      note: 'Nothing of yours to compare it with yet, so this is where your own range starts.',
      tone: 'first',
    };
  }

  const delta = bpm - baseBpm;
  let tone: Summary['tone'] = 'steady';
  let lead: string;
  if (Math.abs(delta) <= 4) {
    lead = 'Steady check-in. Your pulse landed where it usually does.';
  } else if (delta > 0) {
    tone = 'up';
    lead = `Your pulse came in about ${round(delta)} beats above your usual ${round(baseBpm)}.`;
  } else {
    tone = 'down';
    lead = `Your pulse came in about ${round(-delta)} beats below your usual ${round(baseBpm)}.`;
  }

  const parts: string[] = [];
  const baseRmssd = median(usable.map((c) => (c.rmssd ?? NaN)).filter((v) => Number.isFinite(v)));
  if (scan.rmssd !== null && baseRmssd !== null) {
    if (scan.rmssd < baseRmssd * 0.78) {
      parts.push('Beat-to-beat variation is under your own range, which tends to follow a short night or a hard day.');
    } else if (scan.rmssd > baseRmssd * 1.28) {
      parts.push('Beat-to-beat variation is above your own range.');
    }
  }
  const baseRr = median(usable.map((c) => (c.breathsPerMin ?? NaN)).filter((v) => Number.isFinite(v)));
  if (rr !== null && baseRr !== null && Math.abs(rr - baseRr) >= 3) {
    const d = Math.abs(rr - baseRr);
    parts.push(`Breathing ran ${rr > baseRr ? 'faster' : 'slower'} than usual, about ${round(d)} breaths a minute ${rr > baseRr ? 'more' : 'fewer'}.`);
  }
  if (!parts.length) parts.push('Heart rate variation and breathing are both in their usual range.');

  const note = scan.quality < 55
    ? `${parts.join(' ')} This one was a little unsteady, so read it as rough.`
    : parts.join(' ');

  return { lead, note, tone };
}
