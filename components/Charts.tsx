type Series = (number | null)[];

const W = 320;
const H = 96;
const PAD = 6;

function extent(values: Series, fallback: [number, number]): [number, number] {
  const nums = values.filter((v): v is number => typeof v === 'number');
  if (!nums.length) return fallback;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  if (min === max) return [min - 1, max + 1];
  return [min, max];
}

export function LineChart({
  values,
  color = '#0e5f4a',
  unit = '',
  floorPad = 0.15,
  range,
}: {
  values: Series;
  color?: string;
  unit?: string;
  floorPad?: number;
  range?: [number, number];
}) {
  const n = Math.max(values.length, 2);
  const [lo, hi] = range ?? extent(values, [0, 1]);
  const pad = range ? 0 : (hi - lo) * floorPad;
  const min = lo - pad;
  const max = hi + pad;
  const x = (i: number) => PAD + (i / (n - 1)) * (W - PAD * 2);
  const y = (v: number) => H - PAD - ((v - min) / (max - min)) * (H - PAD * 2);

  const segments: string[] = [];
  let current: string[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (current.length > 1) segments.push(current.join(' '));
      current = [];
      return;
    }
    current.push(`${current.length === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`);
  });
  if (current.length > 1) segments.push(current.join(' '));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Trend, ${unit}`}>
      <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke="#e2ded3" strokeWidth="1" />
      <line x1={PAD} y1={PAD} x2={PAD} y2={H - PAD} stroke="#e2ded3" strokeWidth="1" />
      {segments.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {values.map((v, i) =>
        v === null ? null : <circle key={i} cx={x(i)} cy={y(v)} r="2.4" fill={color} />,
      )}
    </svg>
  );
}

export function BarChart({
  values,
  color = '#0e5f4a',
  min = 0,
  max,
}: {
  values: Series;
  color?: string;
  min?: number;
  max: number;
}) {
  const n = Math.max(values.length, 1);
  const slot = (W - PAD * 2) / n;
  const barW = Math.max(3, Math.min(14, slot * 0.6));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Bars">
      <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke="#e2ded3" strokeWidth="1" />
      {values.map((v, i) => {
        if (v === null) return null;
        const h = Math.max(1.5, ((v - min) / (max - min)) * (H - PAD * 2));
        const x = PAD + i * slot + (slot - barW) / 2;
        return <rect key={i} x={x} y={H - PAD - h} width={barW} height={h} rx={Math.min(3, barW / 2)} fill={color} opacity={0.9} />;
      })}
    </svg>
  );
}

export function Sparkline({ values, color = '#a8453b' }: { values: Series; color?: string }) {
  return <LineChart values={values} color={color} floorPad={0.2} />;
}
