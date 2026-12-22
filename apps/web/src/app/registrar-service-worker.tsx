'use client';

import { useEffect } from 'react';

/** Registra el service worker (necesario para que la PWA sea instalable). */
export function RegistrarServiceWorker(): null {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);

  return null;
}
