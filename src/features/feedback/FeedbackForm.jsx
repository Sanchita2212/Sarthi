import { useMemo, useState } from 'react';
import { Icon } from '../../components/ui/Icon.jsx';
import BeneficiaryPicker from '../../components/ui/BeneficiaryPicker.jsx';
import { Field, Modal } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { T } from '../../store/reducer.js';
import { applyFeedbackPatch, buildFeedbackRecord, categoryOf, feedbackFollowUpRules, sourceOf, validateFeedback } from '../../domain/feedback.js';
import { findOpenDuplicate } from '../../domain/followup.js';
import { fromDateInput, toDateInput } from '../../domain/dates.js';
import { FEEDBACK } from '../../config/constants.js';

/** Add / edit modal. All checks come from validateFeedback() (the reducer runs the same function), so the UI can never save what the reducer would reject. */
export default function FeedbackForm({ edit, onClose }) {
  const { state, dispatch } = useStore(); const { t } = useT(); const toast = useToast(); const now = Date.now();
  const comms = Object.keys(state.communities), B = state.beneficiaries;
  const [f, setF] = useState(() => edit
    ? { b: edit.b, c: edit.c, cat: categoryOf(edit), o: edit.o, note: edit.note || '', src: sourceOf(edit), mob: edit.mob, date: toDateInput(edit.ts), gn: edit.gn || '' }
    : { b: -1, c: comms[0], cat: '', o: '', note: '', src: 'visit', mob: state.mobilizers.find((m) => m.c === comms[0])?.i ?? 0, date: toDateInput(now), gn: '' });
  const [tried, setTried] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const kid = f.b >= 0 ? B.find((b) => b.id === f.b) : null, guardian = kid ? (state.guardians || []).find((g) => g.id === kid.gid) : null;
  const pick = (id) => { const b = id == null ? null : B.find((x) => x.id === id); setF((x) => (b ? { ...x, b: b.id, c: b.c, mob: b.mob ?? x.mob } : { ...x, b: -1 })); };
  const pickCommunity = (c) => setF((x) => ({ ...x, c, mob: state.mobilizers.find((m) => m.c === c)?.i ?? x.mob }));
  const payload = { b: f.b, c: kid ? kid.c : f.c, cat: f.cat, o: f.o, note: f.note, src: f.src, mob: f.mob, ts: fromDateInput(f.date), gn: f.gn };
  const errors = useMemo(() => validateFeedback(payload, state, { now, exceptFid: edit?.fid }), [payload.b, payload.c, payload.cat, payload.o, payload.note, payload.src, payload.mob, payload.ts, payload.gn]); // eslint-disable-line react-hooks/exhaustive-deps
  const visible = errors.filter((e) => tried || !['category', 'outcome'].includes(e));

  // Preview of the follow-up the explainable rules would create (shown BEFORE saving; the reducer applies the same rules).
  const preview = useMemo(() => {
    if (errors.length || payload.b < 0) return [];
    const rec = edit ? applyFeedbackPatch(edit, payload, state).record : buildFeedbackRecord(payload, state, now, '__new__');
    const list = [rec, ...(state.feedback || []).filter((x) => x.fid !== edit?.fid)];
    return feedbackFollowUpRules(list, payload.b, now).map((r) => ({ ...r, exists: !!findOpenDuplicate(state.followups || [], payload.b, r.reason) }));
  }, [errors.length, payload.b, payload.cat, payload.o, payload.ts]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    setTried(true); if (errors.length) return;
    if (edit) dispatch(T.UPDATE_FEEDBACK, { fid: edit.fid, patch: payload }); else dispatch(T.CREATE_FEEDBACK, payload);
    toast(t(edit ? 'fb_updated' : 'fb_saved')); onClose();
  };
  const dup = errors.includes('duplicate');
  return (
    <Modal onClose={onClose}>
      <h3>{t(edit ? 'fb_edit' : 'fb_add')}</h3>
      <BeneficiaryPicker value={f.b >= 0 ? f.b : null} onChange={pick} candidates={[]} beneficiaries={B} communities={state.communities} />
      {kid && guardian && <div className="card" style={{ margin: '6px 0', padding: 12 }} data-testid="fb-guardian"><b>{t('fb_guardianInfo')}: {guardian.n}</b><br /><span className="mut">{t('fb_relation')}: {guardian.rel} · {t('fb_phone')}: {guardian.ph || '—'} · {t('fb_language')}: {guardian.lang}</span></div>}
      {kid && !guardian && <p className="mut">{t('fb_guardianNone')}</p>}
      {!kid && <><p className="mut">{t('fb_noBeneficiary')}</p><Field label={t('fb_guardianName')}><input value={f.gn} onChange={(e) => set('gn', e.target.value)} /></Field></>}
      <Field label={t('fb_community')}><select value={kid ? kid.c : f.c} disabled={!!kid} onChange={(e) => pickCommunity(e.target.value)}>{comms.map((c) => <option key={c} value={c}>{state.communities[c].n}</option>)}</select></Field>
      {kid && <p className="mut" style={{ margin: 0, fontSize: 12 }}>{t('fb_communityLocked')}</p>}
      <div className="row">
        <Field label={t('fb_date')}><input type="date" value={f.date} max={toDateInput(now)} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label={t('fb_mobilizer')}><select value={f.mob} onChange={(e) => set('mob', +e.target.value)}>{state.mobilizers.map((m) => <option key={m.i} value={m.i}>{m.n}</option>)}</select></Field>
      </div>
      <Field label={t('fb_category')}><select value={f.cat} onChange={(e) => set('cat', e.target.value)}><option value="">—</option>{FEEDBACK.CATEGORIES.map((c) => <option key={c} value={c}>{t('fbCat_' + c)}</option>)}</select></Field>
      <Field label={t('fb_outcome')}><select value={f.o} onChange={(e) => set('o', e.target.value)}><option value="">—</option>{FEEDBACK.OUTCOMES.map((o) => <option key={o} value={o}>{t('fbOut_' + o)}</option>)}</select></Field>
      <Field label={t('fb_source')}>
        <select value={f.src} disabled={!!edit?.vlid} onChange={(e) => set('src', e.target.value)}>{(edit?.vlid ? FEEDBACK.SOURCES : FEEDBACK.MANUAL_SOURCES).map((s) => <option key={s} value={s}>{t('fbSrc_' + s)}</option>)}</select>
      </Field>
      {edit?.vlid && <p className="mut" style={{ margin: 0, fontSize: 12 }}>{t('fb_voiceLocked')}</p>}
      <Field label={t('fb_notes')}><textarea rows={3} value={f.note} maxLength={FEEDBACK.NOTE_MAX + 50} onChange={(e) => set('note', e.target.value)} /></Field>
      {visible.length > 0 && <div role="alert">{visible.map((e) => <p key={e} className="vl-warn"><Icon name="alertTriangle" /> {t('fbErr_' + e)}</p>)}</div>}
      {preview.map((r) => <p key={r.reason} className="mut" data-testid="fb-preview"><Icon name="calendar" /> {r.exists ? t('fb_willSkip', { reason: t('fuReason_' + r.reason) }) : t('fb_willCreate', { reason: t('fuReason_' + r.reason), priority: t('fuPrio' + r.priority) })}</p>)}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="g" onClick={onClose}>{t('cancel')}</button><button onClick={save} disabled={dup}><Icon name="checkCircle" /> {t(edit ? 'fb_saveChanges' : 'fb_save')}</button></div>
    </Modal>
  );
}
