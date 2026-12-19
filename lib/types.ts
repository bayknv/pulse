export type DayRow = {
  day: string; // YYYY-MM-DD
  pulse: number | null; // lowest clean reading of the day
  pulseCount: number;
  steps: number | null;
  sleep: number | null;
  feel: number | null;
  workout: string | null;
};

export type Trends = {
  days: DayRow[];
  today: {
    pulse: number | null;
    steps: number | null;
    sleep: number | null;
    feel: number | null;
    workout: string | null;
  };
  lastPulse: { bpm: number; quality: number; at: string } | null;
};
