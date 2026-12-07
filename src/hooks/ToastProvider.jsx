import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Icon } from '../components/ui/Icon.jsx';

const ToastContext = createContext(() => {});
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState(''); const [on, setOn] = useState(false); const timer = useRef();
  const toast = useCallback((m) => { setMsg(m); setOn(true); clearTimeout(timer.current); timer.current = setTimeout(() => setOn(false), 2600); }, []);
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className={`toast${on ? ' s' : ''}`} role="status" aria-live="polite">{on && <><span className="save-check-pop"><Icon name="checkCircle" /></span> <span>{msg}</span></>}</div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);
