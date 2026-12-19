'use client';

import Link from 'next/link';

export default function AppHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="app-head">
      <div>
        <h1>{title}</h1>
        <div className="date">{subtitle ?? new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
      </div>
      <Link href="/" className="btn btn-quiet" style={{ fontSize: 13 }}>
        About
      </Link>
    </header>
  );
}
