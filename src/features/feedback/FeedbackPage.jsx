import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { EmptyState, Field, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { T } from '../../store/reducer.js';
import { categoryOf, concernState, feedbackAnalytics, feedbackFollowUpSuggestions, filterFeedback, isSafetyRelated, schedulingRecommendations, sortFeedback, sourceOf } from '../../domain/feedback.js';
import { fromDateInput } from '../../domain/dates.js';
import { FEEDBACK } from '../../config/constants.js';
import FeedbackOverview from './FeedbackOverview.jsx';
import FeedbackForm from './FeedbackForm.jsx';
import FeedbackDetails from './FeedbackDetails.jsx';
import { useFmt, STATE_CLS } from './format.js';

const PAGE = 25, SUGGEST_SHOWN = 8, EMPTY = { c: '', cat: '', o: '', mob: '', from: '', to: '', q: '' };

export default function FeedbackPage() {
  const { state, dispatch } = useStore(); const { t } = useT(); const toast = useToast(); const fmt = useFmt(); const [params] = useSearchParams(); const now = Date.now();
  const [flt, setFlt] = useState(EMPTY); const [shown, setShown] = useState(PAGE); const [form, setForm] = useState(null); const [view, setView] = useState(params.get('open')); const [moreSug, setMoreSug] = useState(false);
  const B = state.beneficiaries, list = state.feedback || [];
  const filters = { c: flt.c, cat: flt.cat, o: flt.o, mob: flt.mob, q: flt.q, from: flt.from ? fromDateInput(flt.from) : null, to: flt.to ? fromDateInput(flt.to) : null };
  const rows = useMemo(() => filterFeedback(sortFeedback(list), filters, { beneficiaries: B }), [list, B, flt]); // eslint-disable-line react-hooks/exhaustive-deps
  const a = useMemo(() => feedbackAnalytics(rows, state, now), [rows, state.communities, state.mobilizers]); // eslint-disable-line react-hooks/exhaustive-deps
  const suggestions = useMemo(() => feedbackFollowUpSuggestions(state, now), [state.feedback, state.followups, state.beneficiaries]); // eslint-disable-line react-hooks/exhaustive-deps
  const recs = useMemo(() => schedulingRecommendations(state, now), [state.feedback, state.communities]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, v) => { setFlt((x) => ({ ...x, [k]: v })); setShown(PAGE); };
  const nameOf = (id) => B.find((b) => b.id === id)?.n ?? '—';
  const createFU = (s) => { dispatch(T.CREATE_FOLLOWUP, { bid: s.bid, reason: s.reason, priority: s.priority, notes: `Feedback ${s.fid}`, fbid: s.fid }); toast(t('fb_createdFU')); };
  const filtered = Object.values(flt).some(Boolean);

  return (
    <>
      <ScreenHeader id="feedback" title={t('navFeedback')} />
      <div style={{ margin: '8px 0' }}><button onClick={() => setForm({})}><Icon name="plus" /> {t('fb_add')}</button></div>

      <details className="card" open>
        <summary><b>{t('fb_filters')}</b></summary>
        <div className="row">
          <Field label={t('fb_fSearch')}><input value={flt.q} onChange={(e) => set('q', e.target.value)} /></Field>
          <Field label={t('fb_fCommunity')}><select value={flt.c} onChange={(e) => set('c', e.target.value)}><option value="">{t('fb_all')}</option>{Object.entries(state.communities).map(([k, c]) => <option key={k} value={k}>{c.n}</option>)}</select></Field>
          <Field label={t('fb_fCategory')}><select value={flt.cat} onChange={(e) => set('cat', e.target.value)}><option value="">{t('fb_all')}</option>{FEEDBACK.CATEGORIES.map((c) => <option key={c} value={c}>{t('fbCat_' + c)}</option>)}</select></Field>
          <Field label={t('fb_fOutcome')}><select value={flt.o} onChange={(e) => set('o', e.target.value)}><option value="">{t('fb_all')}</option>{FEEDBACK.OUTCOMES.map((o) => <option key={o} value={o}>{t('fbOut_' + o)}</option>)}</select></Field>
          <Field label={t('fb_fMobilizer')}><select value={flt.mob} onChange={(e) => set('mob', e.target.value)}><option value="">{t('fb_all')}</option>{state.mobilizers.map((m) => <option key={m.i} value={m.i}>{m.n}</option>)}</select></Field>
          <Field label={t('fb_fFrom')}><input type="date" value={flt.from} onChange={(e) => set('from', e.target.value)} /></Field>
          <Field label={t('fb_fTo')}><input type="date" value={flt.to} onChange={(e) => set('to', e.target.value)} /></Field>
        </div>
        {filtered && <button className="g sm" onClick={() => { setFlt(EMPTY); setShown(PAGE); }}>{t('fb_clear')}</button>}
      </details>

      <FeedbackOverview a={a} beneficiaries={B} communities={state.communities} mobilizers={state.mobilizers} onChild={(n) => set('q', n)} />

      <div className="card"><h2>{t('fb_suggest')}</h2><p className="mut">{t('fb_suggestHint')}</p>
        {(moreSug ? suggestions : suggestions.slice(0, SUGGEST_SHOWN)).map((s) => (
          <div className="q" key={`${s.bid}${s.reason}`} data-testid="fb-suggestion">
            <div><b>{nameOf(s.bid)}</b><br /><span className="mut">{t('fb_why_' + s.why, { n: s.n })} · {t('fuReason_' + s.reason)} · {t('fuPrio' + s.priority)}</span></div>
            <button className="g sm" onClick={() => createFU(s)}><Icon name="calendar" /> {t('fb_createFU')}</button>
          </div>
        ))}
        {!suggestions.length && <p className="mut">{t('fb_noSuggest')}</p>}
        {!moreSug && suggestions.length > SUGGEST_SHOWN && <button className="g sm" onClick={() => setMoreSug(true)}>{t('fb_showMore', { n: suggestions.length - SUGGEST_SHOWN })}</button>}
        {recs.length > 0 && <><h3>{t('fb_recs')}</h3>{recs.map((r) => <p key={`${r.scope}${r.c || r.bid}`} className="mut" style={{ margin: '4px 0' }}>{r.scope === 'community' ? t('fb_rec_timingCommunity', { n: r.n, community: state.communities[r.c]?.n ?? r.c }) : t('fb_rec_timingChild', { n: r.n, name: nameOf(r.bid) })}</p>)}</>}
      </div>

      <div className="card"><h2>{t('fb_list')}</h2><p className="mut" data-testid="fb-count">{t('fb_shown', { n: rows.length })}</p>
        {!rows.length && <EmptyState icon="feedback" title={t('fb_noResults')}>{''}</EmptyState>}
        {rows.slice(0, shown).map((f) => {
          const st = concernState(f);
          return (
            <div className="q" key={f.fid} data-testid="fb-row">
              <div style={{ minWidth: 0 }}>
                <b style={{ overflowWrap: 'anywhere' }}>{f.b >= 0 ? nameOf(f.b) : (state.communities[f.c]?.n ?? f.c)}</b>{' '}
                <span className="badge Neutral">{t('fbCat_' + categoryOf(f))}</span>{' '}
                <span className={`badge ${st === 'open' && isSafetyRelated(f) ? 'High' : STATE_CLS[st]}`}>{t('fb_st_' + st)}</span>
                <br /><span className="mut">{fmt.date(f.ts)} · {t('fbOut_' + f.o)} · {state.communities[f.c]?.n} · {state.mobilizers[f.mob]?.n} · {t('fbSrc_' + sourceOf(f))}</span>
                {f.note && <p className="mut" style={{ margin: '4px 0 0', overflowWrap: 'anywhere' }}>{f.note}</p>}
              </div>
              <button className="g sm" onClick={() => setView(f.fid)}>{t('fb_details')}</button>
            </div>
          );
        })}
        {rows.length > shown && <button className="g" onClick={() => setShown(shown + PAGE)}>{t('fb_showMore', { n: rows.length - shown })}</button>}
      </div>

      {form && <FeedbackForm edit={form.edit} onClose={() => setForm(null)} />}
      {view && !form && <FeedbackDetails fid={view} onClose={() => setView(null)} onEdit={(f) => { setView(null); setForm({ edit: f }); }} onOpen={setView} />}
    </>
  );
}
