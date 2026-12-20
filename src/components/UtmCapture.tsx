'use client';

import { useEffect } from 'react';
import { captureUtm } from '@/lib/utm';

// Renders nothing. Placed in the root layout so the ad's utm_* values are
// saved on whichever page a visitor lands on.
export default function UtmCapture() {
  useEffect(() => {
    captureUtm();
  }, []);
  return null;
}
