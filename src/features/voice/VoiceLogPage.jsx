import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { Field, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition.js';
import { T } from '../../store/reducer.js';
import { aiAvailable, aiText } from '../../services/aiClient.js';
import { buildVoicePlan, extractVoiceLog, planToPayload, redactForAi, validateVoiceLog } from '../../domain/voiceLog.js';
import { findOpenDuplicate } from '../../domain/followup.js';
import { VOICE } from '../../config/constants.js';
import ReviewForm from './ReviewForm.jsx';
import VoiceHistory from './VoiceHistory.jsx';

const newSubmissionId = () => `vl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const SPEECH_FOR_UI = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' };

export default function VoiceLogPage() {
  const { state, dispatch } = useStore(); const { t, lang: ui } = useT(); const toast = useToast();
  const [text, setText] = useState(''); const [speechLang, setSpeechLang] = useState(SPEECH_FOR_UI[ui] || 'en-IN');
  const [result, setResult] = useState(null); const [plan, setPlan] = useState(null);
  const [errors, setErrors] = useState([]); const [confirm, setConfirm] = useState(null); const [msg, setMsg] = useState('');
  const [aiAsk, setAiAsk] = useState(false); const [aiOut, setAiOut] = useState(null);
  const submission = useRef(null); const saving = useRef(false); const [params] = useSearchParams();
  const speech = useSpeechRecognition({ lang: speechLang, onFinal: (s) => setText((x) => (x ? `${x} ${s}` : s)) });
  const ctx = { beneficiaries: state.beneficiaries, guardians: state.guardians || [], communities: state.communities, mobilizers: state.mobilizers };

  const extract = () => {
    setMsg(''); setErrors([]); setAiOut(null);
    if (!text.trim()) return setMsg(t('vl_emptyText'));
    const now = Date.now(), r = extractVoiceLog(text, ctx, now, speechLang);
    setResult(r); setPlan(buildVoicePlan(r, state, now)); submission.current = newSubmissionId(); // one id per extraction => a double click can never save twice
  };
  const reset = () => { setText(''); setResult(null); setPlan(null); setErrors([]); setConfirm(null); setMsg(''); setAiOut(null); submission.current = null; };

  const review = () => {
    const payload = planToPayload(plan, submission.current, text, speechLang), errs = validateVoiceLog(payload, state);
    setErrors(errs); if (!errs.length) setConfirm(payload);
  };
  const nameOf = (bid) => (bid === 'new' ? plan.registration.name : state.beneficiaries.find((b) => b.id === bid)?.n ?? '');
  const lines = (p) => {
    const L = []; const d = (ts) => new Date(ts).toLocaleDateString({ hi: 'hi-IN', mr: 'mr-IN' }[ui] || 'en-IN', { day: 'numeric', month: 'short' });
    if (p.registration?.mode === 'new') L.push(t('vl_sumRegNew', { name: p.registration.name }));
    if (p.registration?.mode === 'link') L.push(t('vl_sumRegLink', { name: nameOf(p.registration.id) }));
    if (p.visit) L.push(t('vl_sumVisit', { name: nameOf(p.visit.bid), outcome: t('vl_out_' + p.visit.outcome) }));
    if (p.attempt) L.push(t('vl_sumAttempt', { name: nameOf(p.attempt.bid) }));
    if (p.note) L.push(t('vl_sumNote', { name: nameOf(p.note.bid) }));
    if (p.feedback) L.push(t('vl_sumFeedback', { category: t('fbTheme_' + p.feedback.t), phrase: plan.feedback.phrase }).trim());
    if (p.followup) L.push(t('vl_sumFollowup', { name: nameOf(p.followup.bid), reason: t('fuReason_' + p.followup.reason), date: d(p.followup.due) }));
    return L;
  };
  const save = () => {
    if (saving.current || !confirm) return; saving.current = true;
    const p = confirm, skip = p.followup && findOpenDuplicate(state.followups || [], p.followup.bid, p.followup.reason);
    dispatch(T.SAVE_VOICE_LOG, p);
    toast(t('vl_saved') + (skip ? ` · ${t('vl_followupSkipped')}` : '')); saving.current = false; reset();
  };
  const askAi = async () => {
    setAiAsk(false); const safe = redactForAi(text, state.beneficiaries, state.guardians || []);
    const out = await aiText(`Summarise the guardian concern in this field note in one short sentence (max 20 words). Names are masked.\n\n${safe}`);
    out ? setAiOut(out) : toast(t('vl_aiFailed'));
  };

  const speechMsg = speech.error ? t('vl_speech_' + speech.error) : !speech.supported ? t('vl_speech_unsupported') : '';
  return (
    <>
      <ScreenHeader id="field" title={t('navVoice')} />
      <p className="mut">{t('vl_intro')}</p>
      <div className="card">
        <Field label={t('vl_textLabel')}><textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('vl_textPlaceholder')} /></Field>
        {speech.interim && <p className="mut" aria-live="polite" style={{ fontStyle: 'italic' }}>{speech.interim}</p>}
        <div className="row">
          <Field label={t('vl_speechLang')}><select value={speechLang} onChange={(e) => setSpeechLang(e.target.value)}>{VOICE.SPEECH_LANGS.map((l) => <option key={l} value={l}>{t('vl_lang_' + l.slice(0, 2))}</option>)}</select></Field>
        </div>
        <div className="wave on-wrap" aria-hidden="true" style={{ display: speech.listening ? 'flex' : 'none' }}><i /><i /><i /><i /><i /></div>
        {speech.listening && <p role="status" style={{ color: 'var(--hi)', fontWeight: 600 }}><Icon name="mic" /> {t('vl_listening')}</p>}
        {speechMsg && <p className="vl-warn" role="alert"><Icon name="alertTriangle" /> {speechMsg}</p>}
        {speech.error === 'network' && speech.onDeviceSupported && <button className="g" type="button" onClick={speech.startOnDevice} disabled={speech.preparingOnDevice}>
          <Icon name="mic" />{t(speech.preparingOnDevice ? 'vl_speech_onDevicePreparing' : 'vl_speech_useOnDevice')}
        </button>}
        {msg && <p className="vl-warn" role="alert"><Icon name="alertTriangle" /> {msg}</p>}
        <div className="vl-actions">
          {speech.listening ? <button className="g" onClick={speech.stop}><Icon name="cross" /> {t('vl_stop')}</button> : <button className="g" onClick={speech.start} disabled={!speech.supported}><Icon name="mic" /> {t('vl_record')}</button>}
          <button onClick={extract}><Icon name="sparkles" /> {t('vl_extract')}</button>
          {(text || result) && <button className="g" onClick={reset}>{t('vl_clear')}</button>}
          {aiAvailable() && text.trim() && <button className="g" onClick={() => setAiAsk(true)}><Icon name="sparkles" /> {t('vl_ai')}</button>}
        </div>
        {aiOut && <p className="vl-note"><i>{aiOut}</i>{plan && <button className="g sm" style={{ marginLeft: 8 }} onClick={() => { setPlan((p) => ({ ...p, visit: { ...p.visit, notes: aiOut } })); setAiOut(null); }}>{t('vl_aiUse')}</button>}</p>}
      </div>

      {result && plan && (
        <div className="card">
          <h2>{t('vl_reviewTitle')}</h2><p className="mut">{t('vl_reviewHint')}</p>
          {result.warnings.filter((w) => w.code !== 'registrationDuplicate').map((w, i) => <p key={i} className="vl-warn"><Icon name="alertTriangle" /> {t('vl_warn_' + w.code)}</p>)}
          <ReviewForm plan={plan} setPlan={setPlan} result={result} state={state} />
          {errors.length > 0 && <div role="alert">{errors.map((e) => <p key={e} className="vl-warn"><Icon name="alertTriangle" /> {t('vl_err_' + e)}</p>)}</div>}
          <button onClick={review} style={{ width: '100%', minHeight: 50 }}><Icon name="checkCircle" /> {t('vl_review')}</button>
        </div>
      )}
      <VoiceHistory logs={state.voiceLogs || []} beneficiaries={state.beneficiaries} mobilizers={state.mobilizers} feedback={state.feedback || []} focus={params.get('log')} />

      {confirm && (
        <Modal onClose={() => setConfirm(null)}>
          <h3>{t('vl_confirmTitle')}</h3><p className="mut">{t('vl_confirmIntro')}</p>
          <ul style={{ paddingLeft: 18, overflowWrap: 'anywhere' }}>{lines(confirm).map((l, i) => <li key={i}>{l}</li>)}</ul>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}><button className="g" onClick={() => setConfirm(null)}>{t('cancel')}</button><button onClick={save}><Icon name="checkCircle" /> {t('vl_confirmBtn')}</button></div>
        </Modal>
      )}
      {aiAsk && <Modal onClose={() => setAiAsk(false)}><p>{t('vl_aiNotice')}</p><div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="g" onClick={() => setAiAsk(false)}>{t('cancel')}</button><button onClick={askAi}>{t('vl_aiSend')}</button></div></Modal>}
    </>
  );
}
