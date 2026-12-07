import { useEffect, useState } from 'react';
import { flush, queueSize } from '../services/offlineQueue.js';

export function useOnlineStatus() {
  const [online, setOnline] = useState(navigator.onLine); const [synced, setSynced] = useState(0);
  useEffect(() => {
    const up = () => { setOnline(true); const n = flush(); if (n) { setSynced(n); setTimeout(() => setSynced(0), 4000); } };
    const down = () => setOnline(false);
    addEventListener('online', up); addEventListener('offline', down);
    return () => { removeEventListener('online', up); removeEventListener('offline', down); };
  }, []);
  return { online, synced, queued: queueSize() };
}
