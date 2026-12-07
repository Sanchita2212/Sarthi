// Only module allowed to touch localStorage. Swap internals for Supabase later; keep the signatures.
export const load = (key, fallback = null) => {
  try { const raw = localStorage.getItem(key); return raw == null ? fallback : JSON.parse(raw); } catch { return fallback; }
};
export const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
export const remove = (key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } };
export const loadRaw = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
export const saveRaw = (key, v) => { try { localStorage.setItem(key, v); } catch { /* ignore */ } };
