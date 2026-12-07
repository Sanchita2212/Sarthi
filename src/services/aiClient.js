// Optional AI gateway. Returns null when not configured so callers use rule-based fallbacks.
// Rule: the browser never holds provider keys; VITE_AI_PROXY_URL points to your backend.
const URL_ = import.meta.env.VITE_AI_PROXY_URL;
export const aiAvailable = () => Boolean(URL_) && navigator.onLine;
export async function aiText(prompt) {
  if (!aiAvailable()) return null;
  try {
    const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt }) });
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j.text === 'string' ? j.text.trim() : null;
  } catch { return null; }
}
