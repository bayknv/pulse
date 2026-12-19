'use client';

import AppHeader from '@/components/AppHeader';
import LogForm from '@/components/LogForm';

export default function LogPage() {
  return (
    <main className="shell">
      <AppHeader title="Today" />
      <LogForm />
      <div className="about">
        <p>Four taps is the whole point. Sleep, mood, and what you did.</p>
        <p>You can come back and change today&rsquo;s entry as often as you like; it overwrites.</p>
      </div>
    </main>
  );
}
