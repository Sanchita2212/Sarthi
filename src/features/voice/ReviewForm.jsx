import { Icon } from '../../components/ui/Icon.jsx';
import { Field } from '../../components/ui/Kit.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import BeneficiaryPicker from '../../components/ui/BeneficiaryPicker.jsx';
import { confidenceBand, isContactOutcome } from '../../domain/voiceLog.js';
import { fromDateInput, toDateInput } from '../../domain/dates.js';
import { FOLLOWUP, PROGRAMS, VOICE } from '../../config/constants.js';

const BAND_CLS = { high: 'Active', medium: 'Medium', low: 'High' };
export function ConfBadge({ value }) {
  const { t } = useT(); if (value == null) return null; const b = confidenceBand(value);
  return <span className={`badge ${BAND_CLS[b]}`}><Icon name={b === 'low' ? 'alertTriangle' : 'checkCircle'} /> {t('vl_conf' + b[0].toUpperCase() + b.slice(1))} · {Math.round(value * 100)}%</span>;
}
const Section = ({ title, include, onInclude, conf, children }) => {
  const { t } = useT();
  return (
    <section className="vl-sec" aria-label={title}>
      <div className="vl-head"><h3>{title}</h3>{onInclude && <label><input type="checkbox" checked={include} onChange={(e) => onInclude(e.target.checked)} />{t('vl_include')}</label>}</div>
      <div style={{ marginBottom: 6 }}><ConfBadge value={conf} /></div>
      {children}
    </section>
  );
};
const Sel = ({ value, onChange, options }) => <select value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;

export default function ReviewForm({ plan, setPlan, result, state }) {
  const { t, lang } = useT(); const { beneficiaries, communities, mobilizers, guardians = [] } = state;
  const up = (sec, patch) => setPlan((p) => ({ ...p, [sec]: { ...p[sec], ...patch } }));
  const commOpts = Object.entries(communities).map(([k, c]) => [k, c.n]);
  const bene = beneficiaries.find((b) => b.id === plan.beneficiaryId); const g = bene ? guardians.find((x) => x.bid === bene.id) : null;
  const v = plan.visit, f = plan.feedback, fu = plan.followup, r = plan.registration;
  const fmt = (ts) => new Date(ts).toLocaleDateString({ hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const needsChild = (v.include || f.include || fu.include) && plan.beneficiaryId == null;
  return (
    <>
      <Section title={t('vl_secWho')} conf={result.confidence.beneficiary}>
        <BeneficiaryPicker value={plan.beneficiaryId} onChange={(id) => setPlan((p) => ({ ...p, beneficiaryId: id, community: id != null ? (beneficiaries.find((b) => b.id === id)?.c ?? p.community) : p.community }))} candidates={result.beneficiary.candidates} beneficiaries={beneficiaries} communities={communities} />
        {needsChild && <p className="vl-warn"><Icon name="alertTriangle" /> {t('vl_err_beneficiary')}</p>}
        <div className="vl-grid">
          <Field label={t('vl_community')}><Sel value={plan.community} onChange={(c) => setPlan((p) => ({ ...p, community: c }))} options={commOpts} /></Field>
          <Field label={t('vl_mobilizer')}><Sel value={plan.mob} onChange={(m) => setPlan((p) => ({ ...p, mob: +m }))} options={mobilizers.map((m) => [m.i, m.n])} /></Field>
        </div>
        <p className="mut"><b>{t('vl_guardian')}:</b> {g ? `${g.n} (${result.guardian?.relation ?? g.rel})` : result.guardian ? result.guardian.relation : t('vl_notMatched')}</p>
      </Section>

      <Section title={t('vl_secVisit')} include={v.include} onInclude={(x) => up('visit', { include: x })} conf={result.confidence.visit}>
        <div className="vl-grid">
          <Field label={t('vl_visitType')}><Sel value={v.type} onChange={(x) => up('visit', { type: x })} options={VOICE.VISIT_TYPES.map((x) => [x, t('vl_type_' + x)])} /></Field>
          <Field label={t('vl_outcome')}><Sel value={v.outcome} onChange={(x) => up('visit', { outcome: x })} options={[['', t('vl_outChoose')], ...Object.keys(VOICE.OUTCOMES).map((o) => [o, t('vl_out_' + o)])]} /></Field>
        </div>
        {v.outcome && <p className="mut vl-note"><Icon name={isContactOutcome(v.outcome) ? 'checkCircle' : 'alertTriangle'} /> {t(isContactOutcome(v.outcome) ? 'vl_contactNote' : 'vl_attemptNote')}</p>}
        <Field label={t('vl_notes')}><textarea rows={2} value={v.notes} onChange={(e) => up('visit', { notes: e.target.value })} /></Field>
      </Section>

      <Section title={t('vl_secFeedback')} include={f.include} onInclude={(x) => up('feedback', { include: x })} conf={result.confidence.feedback}>
        <div className="vl-grid">
          <Field label={t('vl_category')}><Sel value={f.category} onChange={(x) => up('feedback', { category: x })} options={VOICE.CATEGORIES.map((c) => [c, t('fbTheme_' + c)])} /></Field>
          <Field label={t('vl_concern')}><input value={f.phrase} onChange={(e) => up('feedback', { phrase: e.target.value })} /></Field>
        </div>
        <Field label={t('vl_notes')}><textarea rows={2} value={f.note} onChange={(e) => up('feedback', { note: e.target.value })} /></Field>
      </Section>

      <Section title={t('vl_secFollowup')} include={fu.include} onInclude={(x) => up('followup', { include: x })} conf={result.confidence.followup}>
        <div className="vl-grid">
          <Field label={t('vl_reason')}><Sel value={fu.reason} onChange={(x) => up('followup', { reason: x })} options={FOLLOWUP.REASONS.map((x) => [x, t('fuReason_' + x)])} /></Field>
          <Field label={t('vl_priority')}><Sel value={fu.priority} onChange={(x) => up('followup', { priority: x })} options={FOLLOWUP.PRIORITIES.map((x) => [x, t('fuPrio' + x)])} /></Field>
          <Field label={t('vl_due')}><input type="date" value={toDateInput(fu.due)} onChange={(e) => { const d = fromDateInput(e.target.value); if (d != null) up('followup', { due: d }); }} /></Field>
        </div>
      </Section>

      {result.registration && (
        <Section title={t('vl_secRegistration')} include={r.include} onInclude={(x) => up('registration', { include: x })} conf={result.confidence.registration}>
          {r.duplicates.length > 0 && (
            <div className="vl-dup" role="group" aria-label={t('vl_dupFound')}>
              <p style={{ margin: '0 0 6px' }}><b><Icon name="alertTriangle" /> {t('vl_dupFound')}</b></p>
              {r.duplicates.map((d) => (
                <p key={d.id} className="mut" style={{ margin: '4px 0' }}>
                  <b>{d.name}</b> · {communities[d.c]?.n ?? d.c} · {t('vl_dupEnrolled')}: {fmt(d.en)} · {t('vl_dupGuardianLabel')}: {d.guardian ? `${d.guardian.name} (${d.guardian.rel}${d.guardian.ph ? ', ' + d.guardian.ph : ''})` : t('vl_dupNoGuardian')}
                </p>
              ))}
              <label className="vl-opt"><input type="radio" name="vl-dup" checked={r.decision === 'link'} onChange={() => up('registration', { decision: 'link', linkId: r.linkId ?? r.duplicates[0].id })} /> <span>{t('vl_dupLink')}</span></label>
              {r.decision === 'link' && r.duplicates.length > 1 && <Sel value={r.linkId} onChange={(x) => up('registration', { linkId: +x })} options={r.duplicates.map((d) => [d.id, `${d.name} (${communities[d.c]?.n ?? d.c})`])} />}
              <label className="vl-opt"><input type="radio" name="vl-dup" checked={r.decision === 'new'} onChange={() => up('registration', { decision: 'new' })} /> <span>{t('vl_dupNew')}</span></label>
              {r.decision === 'new' && <label className="vl-opt"><input type="checkbox" checked={r.confirmNew} onChange={(e) => up('registration', { confirmNew: e.target.checked })} /> <span>{t('vl_dupConfirm')}</span></label>}
            </div>
          )}
          {(r.decision === 'new' || !r.duplicates.length) && (
            <div className="vl-grid">
              <Field label={t('vl_regName')}><input value={r.name} onChange={(e) => up('registration', { name: e.target.value })} /></Field>
              <Field label={t('vl_community')}><Sel value={r.c} onChange={(x) => up('registration', { c: x })} options={commOpts} /></Field>
              <Field label={t('vl_regProgram')}><Sel value={r.p} onChange={(x) => up('registration', { p: x })} options={PROGRAMS.map((p) => [p, p])} /></Field>
              <Field label={t('vl_regLang')}><Sel value={r.lang} onChange={(x) => up('registration', { lang: x })} options={['hi', 'mr', 'en'].map((l) => [l, t('vl_lang_' + l)])} /></Field>
              <Field label={t('vl_regGuardian')}><input value={r.g} onChange={(e) => up('registration', { g: e.target.value })} /></Field>
              <Field label={t('vl_regPhone')}><input inputMode="tel" value={r.ph} onChange={(e) => up('registration', { ph: e.target.value })} /></Field>
            </div>
          )}
        </Section>
      )}
    </>
  );
}
