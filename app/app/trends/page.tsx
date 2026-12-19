'use client';

import AppHeader from '@/components/AppHeader';
import TrendsView from '@/components/TrendsView';

export default function TrendsPage() {
  return (
    <main className="shell">
      <AppHeader title="Trends" subtitle="Last two weeks" />
      <TrendsView />
    </main>
  );
}
