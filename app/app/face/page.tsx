'use client';

import AppHeader from '@/components/AppHeader';
import FaceScan from '@/components/FaceScan';

export default function FacePage() {
  return (
    <main className="shell">
      <AppHeader title="Face" subtitle="Front camera, 20 seconds" />
      <FaceScan />
      <div className="about">
        <p>
          The scan reads two different things from the same twenty seconds. The pulse comes from tiny
          colour changes in your skin, the same signal a fingertip reading uses. The rest is what the
          camera can see: shadow under the eyes, the colour of your skin in this light, how much your
          head moved.
        </p>
        <p>
          None of it is a diagnosis, and none of it has been checked against a medical device. It is a
          description of pixels, useful mainly compared against your own scans in similar light.
        </p>
      </div>
    </main>
  );
}
