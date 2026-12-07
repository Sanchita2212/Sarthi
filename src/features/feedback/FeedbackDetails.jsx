import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { Field, Modal } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { T } from '../../store/reducer.js';
import { categoryOf, concernState, engagementOf, isOpenConcern, sortFeedback, sourceOf } from '../../domain/feedback.js';
import { followUpStatus } from '../../domain/followup.js';
import { useFmt, STATE_CLS } from './format.js';

const FIELD_KEY = { b: 'fb_child', c: 'fb_community', cat: 'fb_category', o: 'fb_outcome', note: 'fb_notes', src: 'fb_source', mob: 'fb_mobilizer', ts: 'fb_date', gn: 'fb_guardianName' };

export default function FeedbackDetails({ fid, onClose, onEdit, onOpen }) {
  const { state, dispatch } = useStore(); const { t } = useT(); const toast = useToast(); const fmt = useFmt(); const now = Date.now();
  const [mode, setMode] = useState(null); const [resNote, setResNote] = useState('');
  const f = (state.feedback || []).find((x) => x.fid === fid);
  if (!f) return null;
  const kid = f.b >= 0 ? state.beneficiaries.find((b) => b.id === f.b) : null, guardian = kid ? (state.guardians || []).find((g) => g.id === kid.gid) : null;
  const st = concernState(f), cat = categoryOf(f), vl = f.vlid ? (state.voiceLogs || []).find((l) => l.id === f.vlid) : null;
  const fus = (state.followups || []).filter((x) => x.fbid === f.fid);
  const audit = (state.audit || []).filter((a) => a.entity === 'feedback' && a.entityId === f.fid).sort((a, b) => a.ts - b.ts);
  const others = kid ? sortFeedback(state.feedback.filter((x) => x.b === f.b && x.fid !== f.fid)).slice(0, 5) : [];
  const fieldsOf = (a) => Object.keys(a.next || {}).filter((k) => FIELD_KEY[k]).map((k) => t(FIELD_KEY[k])).join(', ');
  const histLine = (a) => (a.action === 'feedback.created' ? t('fb_hist_created', { by: a.user }) : a.action === 'feedback.resolved' ? t('fb_hist_resolved', { by: a.user }) : t('fb_hist_updated', { by: a.user, fields: fieldsOf(a) }));

  const resolve = () => { dispatch(T.RESOLVE_FEEDBACK, { fid: f.fid, note: resNote }); toast(t('fb_resolvedToast')); onClose(); };
  const remove = () => { dispatch(T.DELETE_FEEDBACK, { fid: f.fid }); toast(t('fb_deleted')); onClose(); };
  return (
    <Modal onClose={onClose}>
      <h3>{t('fb_details')} · {f.fid}</h3>
      <p style={{ margin: '4px 0' }}><span className={`badge ${STATE_CLS[st]}`}>{t('fb_st_' + st)}</span> <span className="badge Neutral">{t('fbCat_' + cat)}</span> <span className="badge Neutral">{t('fbOut_' + f.o)}</span></p>
      <p className="mut" style={{ margin: '4px 0' }}>{t('fb_child')}: <b>{kid ? kid.n : t('fb_noChild')}</b> · {t('fb_community')}: {state.communities[f.c]?.n ?? f.c}</p>
      {kid && guardian && <p className="mut" style={{ margin: '4px 0' }} data-testid="fb-guardian">{t('fb_guardianInfo')}: {guardian.n} ({guardian.rel}) · {guardian.ph || '—'} · {guardian.lang}</p>}
      {!kid && f.gn && <p className="mut" style={{ margin: '4px 0' }}>{t('fb_guardianInfo')}: {f.gn}</p>}
      <p className="mut" style={{ margin: '4px 0' }}>{t('fb_date')}: {fmt.date(f.ts)} · {t('fb_mobilizer')}: {state.mobilizers[f.mob]?.n ?? '—'} · {t('fb_source')}: {t('fbSrc_' + sourceOf(f))}</p>
      {f.note && <p style={{ overflowWrap: 'anywhere' }}>{f.note}</p>}
      {kid && <p className="mut" style={{ margin: '4px 0' }}>{t('fb_engagement', { n: engagementOf(state.feedback, kid.id, now) })}</p>}
      {f.vlid && (vl ? <p><Link to={`/field?log=${f.vlid}`} className="btn g sm" data-testid="fb-open-voice"><Icon name="mic" /> {t('fb_openVoice')} ({f.vlid})</Link></p> : <p className="mut">{t('fb_voiceMissing')}</p>)}
      <h4>{t('fb_linkedFU')}</h4>
      {fus.length ? fus.map((x) => <p key={x.id} className="mut" style={{ margin: '2px 0' }}>{x.id} · {t('fuReason_' + x.reason)} · {t('fuPrio' + x.priority)} · {followUpStatus(x, now)}</p>) : <p className="mut" style={{ margin: '2px 0' }}>{t('fb_noLinkedFU')}</p>}
      <h4>{t('fb_history')}</h4>
      {!audit.some((a) => a.action === 'feedback.created') && <p className="mut" style={{ margin: '2px 0' }}>{fmt.date(f.ts)} · {t('fb_histOlder')}</p>}
      {audit.map((a) => <p key={a.id} className="mut" style={{ margin: '2px 0' }} data-testid="fb-history">{fmt.date(a.ts)} · {histLine(a)}</p>)}
      {others.length > 0 && <><h4>{t('fb_histOther')}</h4>{others.map((x) => <p key={x.fid} style={{ margin: '2px 0' }}><button className="g sm" onClick={() => onOpen(x.fid)}>{fmt.date(x.ts)} · {t('fbCat_' + categoryOf(x))} · {t('fbOut_' + x.o)}</button></p>)}</>}

      {mode === 'resolve' && <div style={{ marginTop: 10 }}><Field label={t('fb_resolveNote')}><textarea rows={2} value={resNote} onChange={(e) => setResNote(e.target.value)} /></Field><button onClick={resolve}><Icon name="checkCircle" /> {t('fb_resolve')}</button></div>}
      {mode === 'delete' && <div role="alert" style={{ marginTop: 10 }}><p className="vl-warn"><Icon name="alertTriangle" /> {t('fb_deleteConfirm')}</p><button onClick={remove}>{t('fb_delete')}</button> <button className="g" onClick={() => setMode(null)}>{t('cancel')}</button></div>}
      {f.vlid && <p className="mut" style={{ fontSize: 12 }}>{t('fb_deleteLocked')}</p>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        {isOpenConcern(f) && <button className="g" onClick={() => setMode('resolve')}><Icon name="checkCircle" /> {t('fb_resolve')}</button>}
        <button className="g" onClick={() => onEdit(f)}>{t('fb_edit')}</button>
        {!f.vlid && <button className="g" onClick={() => setMode('delete')}>{t('fb_delete')}</button>}
        <button onClick={onClose}>{t('fb_close')}</button>
      </div>
    </Modal>
  );
}
