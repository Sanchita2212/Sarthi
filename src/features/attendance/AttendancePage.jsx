import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { AttendanceDots, EmptyState, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { T } from '../../store/reducer.js';
import { attendancePct } from '../../domain/beneficiary.js';
import { enqueue } from '../../services/offlineQueue.js';

export default function AttendancePage() {
  const { state, dispatch } = useStore(); const { t } = useT(); const toast = useToast(); const nav = useNavigate();
  const { beneficiaries: B, communities: C } = state;
  const [comm, setComm] = useState(Object.keys(C)[0]);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [absent, setAbsent] = useState(() => new Set()); // default = everyone present (fast path from prototype)
  const [confirm, setConfirm] = useState(false);
  const list = B.filter((b) => b.c === comm && !b.d);
  const present = list.filter((b) => !absent.has(b.id)).length;
  const toggle = (id) => { const s = new Set(absent); s.has(id) ? s.delete(id) : s.add(id); setAbsent(s); };
  const save = () => {
    const entries = list.map((b) => ({ id: b.id, present: !absent.has(b.id) }));
    dispatch(T.SAVE_ATTENDANCE, { entries, date });
    if (!navigator.onLine) enqueue('attendance', { comm, date, entries });
    setConfirm(false); setAbsent(new Set()); toast('Saved locally (demo mode). Risk flags updated.');
  };
  const cls = present >= list.length * 0.7 ? 'Low' : present >= list.length * 0.4 ? 'Medium' : 'High';
  return (
    <>
      <ScreenHeader id="attendance" title={t('actAttendance')} />
      <p className="mut">Tap any card row to mark presence quickly with one hand.</p>
      <div className="card">
        <div className="row">
          <div><label>Community pocket</label><select value={comm} onChange={(e) => { setComm(e.target.value); setAbsent(new Set()); }}>{Object.entries(C).map(([k, c]) => <option key={k} value={k}>{c.n}</option>)}</select></div>
          <div><label>Session date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        {list.length ? (<>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '14px 0 8px', flexWrap: 'wrap', gap: 8 }}>
            <span className={`badge ${cls}`} style={{ fontSize: 13, padding: '6px 12px' }}>{t('runningCount', { x: present, total: list.length })}</span>
            <div><button className="g sm" onClick={() => setAbsent(new Set())}>{t('markAllPresent')}</button><button className="g sm" onClick={() => setAbsent(new Set(list.map((b) => b.id)))}>{t('clearAll')}</button></div>
          </div>
          <div className="att-list">
            {list.map((b) => { const on = !absent.has(b.id); return (
              <label key={b.id} className={`att-card ${on ? 'checked' : ''}`}>
                <input type="checkbox" checked={on} onChange={() => toggle(b.id)} />
                <div><span className="att-name">{b.n}</span><div className="att-meta"><AttendanceDots a={b.a} pct={attendancePct(b)} /></div></div>
                <span className="att-status-pill"><Icon name={on ? 'check' : 'cross'} /> {on ? t('present') : t('absent')}</span>
              </label>); })}
          </div>
          <button onClick={() => setConfirm(true)} style={{ width: '100%', minHeight: 50, fontSize: 16, marginTop: 14 }}><Icon name="checkCircle" /> {t('saveSession')}</button>
        </>) : <EmptyState icon="users" title={`No active beneficiaries in ${C[comm]?.n}`}>Enroll children or select another pocket.</EmptyState>}
      </div>
      {confirm && <Modal onClose={() => setConfirm(false)}>
        <h3>{t('attConfirmTitle')}</h3>
        <p style={{ margin: '12px 0 16px' }}>{t('attConfirmMsg', { comm: C[comm]?.n, date, present, absent: list.length - present })}</p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="g" onClick={() => setConfirm(false)}>{t('cancel')}</button><button onClick={save}><Icon name="checkCircle" /> {t('confirmAndSave')}</button></div>
      </Modal>}
      <button className="g" onClick={() => nav('/people')}><Icon name="users" /> {t('navPeople')}</button>
    </>
  );
}
