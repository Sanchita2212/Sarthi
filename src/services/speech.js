// Browser SpeechRecognition wrapper. Optional everywhere: callers must keep working when this is unsupported or denied.
export const speechSupported = () => typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
const speechConstructor = () => typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
export const speechOnDeviceSupported = () => {
  const S = speechConstructor();
  return !!(S && typeof S.available === 'function' && typeof S.install === 'function');
};
const ERRORS = { 'not-allowed': 'denied', 'service-not-allowed': 'denied', 'audio-capture': 'noMic', 'no-speech': 'noSpeech', 'language-not-supported': 'onDeviceUnavailable', network: 'network', aborted: null };

/** Ensures this language's on-device dictation pack is ready, installing it only after an explicit user action. */
export async function prepareOnDeviceSpeech(lang) {
  const S = speechConstructor();
  if (!S || typeof S.available !== 'function' || typeof S.install !== 'function') return false;
  const options = { langs: [lang], quality: 'dictation', processLocally: true };
  const availability = await S.available(options);
  if (availability === 'available') return true;
  if (availability === 'downloading') return 'downloading';
  if (availability !== 'downloadable') return false;
  const installed = await S.install({ langs: [lang], quality: 'dictation' });
  if (!installed) return false;
  return (await S.available(options)) === 'available';
}

/** Returns { start, stop }. onFinal(text) gets each finalised phrase; onInterim(text) the live partial; onState('listening'|'idle'); onError(code). */
export function createSpeech({ lang, onFinal, onInterim, onState, onError, processLocally = false }) {
  const S = speechConstructor();
  if (!S) { onError?.('unsupported'); return { start() {}, stop() {} }; }
  let rec = null;
  return {
    start() {
      try {
        rec = new S(); rec.lang = lang; rec.continuous = true; rec.interimResults = true;
        if (processLocally) rec.processLocally = true;
        rec.onresult = (e) => { let interim = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) onFinal?.(r[0].transcript.trim()); else interim += r[0].transcript; } onInterim?.(interim); };
        rec.onerror = (e) => { const c = ERRORS[e.error] === undefined ? 'failed' : ERRORS[e.error]; if (c) onError?.(c); };
        rec.onend = () => { onInterim?.(''); onState?.('idle'); };
        rec.start(); onState?.('listening');
      } catch { onError?.('failed'); onState?.('idle'); }
    },
    stop() { try { rec?.stop(); } catch { /* already stopped */ } },
  };
}
