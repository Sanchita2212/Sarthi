import { useCallback, useEffect, useRef, useState } from 'react';
import { createSpeech, prepareOnDeviceSpeech, speechOnDeviceSupported, speechSupported } from '../services/speech.js';

/** error: null | 'unsupported' | 'denied' | 'noMic' | 'noSpeech' | 'network' | 'failed' (each has a vl_speech_* message). */
export function useSpeechRecognition({ lang, onFinal }) {
  const [listening, setListening] = useState(false); const [interim, setInterim] = useState(''); const [error, setError] = useState(null);
  const [preparingOnDevice, setPreparingOnDevice] = useState(false);
  const ref = useRef(null); const cb = useRef(onFinal); cb.current = onFinal;
  const stop = useCallback(() => ref.current?.stop(), []);
  const startWithMode = useCallback((processLocally) => {
    ref.current?.stop();
    ref.current = createSpeech({ lang, processLocally, onFinal: (t) => t && cb.current?.(t), onInterim: setInterim, onState: (s) => setListening(s === 'listening'), onError: setError });
    ref.current.start();
  }, [lang]);
  const start = useCallback(() => {
    setError(null);
    if (!speechSupported()) return setError('unsupported');
    startWithMode(false);
  }, [startWithMode]);
  const startOnDevice = useCallback(async () => {
    setError(null); setPreparingOnDevice(true);
    try {
      const ready = await prepareOnDeviceSpeech(lang);
      if (ready === 'downloading') { setError('onDeviceDownloading'); return; }
      if (!ready) { setError('onDeviceUnavailable'); return; }
      startWithMode(true);
    } catch {
      setError('onDeviceUnavailable');
    } finally {
      setPreparingOnDevice(false);
    }
  }, [lang, startWithMode]);
  useEffect(() => () => ref.current?.stop(), []);
  return { supported: speechSupported(), onDeviceSupported: speechOnDeviceSupported(), preparingOnDevice, listening, interim, error, start, startOnDevice, stop };
}
