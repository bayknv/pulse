# Pulse

A personal health monitor that runs in a phone browser with no wearable.

Live: https://pulse-sigma-one.vercel.app (updated on deploy)
Landing page at `/`, the app itself at `/app`.

## What it does

- **Pulse from the camera.** Finger on the rear lens with the torch on; the page samples the red
  channel at about 30 Hz for 30 seconds, detrends it, band-passes 0.7–3.5 Hz, finds the beats with
  sub-sample peak interpolation, and reports beats per minute plus a signal-quality score. When the
  signal is bad it refuses to give a number and says which part of it failed.
- **Steps** from the phone's motion sensor while the page is open (a browser cannot read the sensor
  in the background, and the app says so).
- **A daily log**: sleep, how you feel, any workout.
- **Trends**: resting pulse and sleep over the last two weeks, with a plain read on drift.

It is not a medical device. It does not diagnose anything and gives no medical advice.

## Stack

Next.js 15 (App Router) on Vercel, Postgres on Neon, no UI framework — hand-written CSS.

## Signal pipeline

`lib/ppg.ts`

1. `resample` — camera frames arrive at uneven intervals; interpolate onto a uniform 30 Hz grid.
2. `detrend` — subtract a 1.2 s moving average to kill breathing drift and pressure changes.
3. `bandpass` — RBJ biquads, 0.7 Hz high-pass and 3.5 Hz low-pass.
4. `findPeaks` — local maxima against a 2.4 s local reference, minimum 0.33 s apart, then a parabola
   through each maximum for a sub-sample position.
5. Rate = 60 / mean RR (trimmed); quality combines spectral purity in the pulse band, RR stability
   and beat coverage. Below 55/100 it refuses.

`lib/demo.ts` generates a synthetic trace that goes through the same pipeline, for the demo screen.

## Data

Two tables: `readings` (pulse and step snapshots) and `daily_log`. Rows are scoped to a device id
kept in `localStorage`; there is no account and no login.

## Local

```bash
npm install
echo "DATABASE_URL=postgres://..." > .env.local
npm run db:init
npm run dev
```
