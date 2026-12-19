'use client';

import AppHeader from '@/components/AppHeader';
import PulseMeter from '@/components/PulseMeter';
import StepsCard from '@/components/StepsCard';

export default function MeasurePage() {
  return (
    <main className="shell">
      <AppHeader title="Pulse" />
      <PulseMeter />
      <StepsCard />
    </main>
  );
}
