import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { initials } from '../../domain/beneficiary.js';

export const EmptyState = ({ icon, title, children }) => (
  <div className="empty-state"><Icon name={icon} /><h3>{title}</h3><p className="mut">{children}</p></div>
);
export const Avatar = ({ name }) => <div className="avatar" aria-hidden="true">{initials(name)}</div>;
export const Modal = ({ onClose, children, ariaLabel }) => {
  const { t } = useT();
  const dialogRef = useRef(null), onCloseRef = useRef(onClose);
  const headingId = useId();
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const heading = !ariaLabel ? dialog?.querySelector('h1,h2,h3') : null;
    if (heading) {
      if (!heading.id) heading.id = `${headingId}-title`;
      dialog.setAttribute('aria-labelledby', heading.id);
    }
    const focusable = () => Array.from(dialog?.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])') || [])
      .filter((element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true');
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) {
        event.preventDefault();
        dialog?.focus();
        return;
      }
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    dialog?.addEventListener('keydown', onKeyDown);
    (focusable()[0] || dialog)?.focus();
    return () => {
      dialog?.removeEventListener('keydown', onKeyDown);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [ariaLabel, headingId]);
  return (
    <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose?.(); }}>
      <div ref={dialogRef} className="card modal-card" role="dialog" aria-modal="true" aria-label={ariaLabel || t('dialog')} tabIndex={-1} style={{ maxWidth: 440, width: '100%', boxShadow: 'var(--sh-lg)', borderRadius: 16 }}>
        {children}
      </div>
    </div>
  );
};
export const AttendanceDots = ({ a = [], pct }) => (
  <span aria-label={`attendance ${pct} percent`} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
    {a.map((v, i) => <i key={i} className={`dot ${v ? '' : 'x'}`} />)} <span className="mut" style={{ fontSize: 12, marginLeft: 4 }}>{pct}%</span>
  </span>
);
/** Title + collapsible per-screen help (text from locale key help_<id>). */
export function ScreenHeader({ id, title }) {
  const { t } = useT(); const [open, setOpen] = useState(false);
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <h1 style={{ margin: 0 }}>{title}</h1>
        <button className="screen-help-btn" onClick={() => setOpen(!open)} aria-label={t('screenHelp')} aria-expanded={open} aria-controls={`screen-help-${id}`} title={t('learnAboutScreen')}><Icon name="helpCircle" /></button>
      </div>
      <div className="screen-help-card" id={`screen-help-${id}`} role="region" aria-label={t('screenHelp')} hidden={!open}>
        <b>{t('screenHelpTitle')}:</b> {t('help_' + id)} <button className="g sm" style={{ margin: '0 0 0 8px', padding: '4px 8px' }} onClick={() => setOpen(false)}>{t('gotIt')}</button>
      </div>
    </>
  );
}
/** Label wrapping its control, so the two are programmatically associated (screen readers announce the label). */
export const Field = ({ label, children }) => <label style={{ display: 'block' }}>{label}{children}</label>;
