import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pulse — your phone can read your pulse',
  description:
    'A small personal health monitor: camera pulse, steps while the page is open, and a daily log of sleep, mood and workouts. Not a medical device.',
  applicationName: 'Pulse',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Pulse', statusBarStyle: 'default' },
  icons: { icon: [{ url: '/icon.svg', type: 'image/svg+xml' }], apple: '/icon-192.png' },
  openGraph: {
    title: 'Pulse',
    description: 'A camera pulse reader, a step counter, and a quiet daily log. Not a medical device.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: '#f3f1ea',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
