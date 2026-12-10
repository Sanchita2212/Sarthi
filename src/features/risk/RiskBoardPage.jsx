import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { RiskBadge, StatusBadge } from '../../components/ui/Badges.jsx';
import { EmptyState, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { T } from '../../store/reducer.js';
import { assessRisk } from '../../domain/risk.js';
import { withFeedbackRisk } from '../../domain/feedback.js';
import { statusOf } from '../../domain/beneficiary.js';
import { STATUS } from '../../config/constants.js';

const mobilizerOf = (b, M) => (b.mob != null && M[b.mob]) || M.find((m) => m.c === b.c);

export default function RiskBoardPage() {
  const { state, dispatch } = useStore(); const { t, localizeName, localizeCommunity, localizeText } = useT(); const toast = useToast(); const [sel, setSel] = useState(null);
  const [category, setCategory] = useState('all'); const [community, setCommunity] = useState(''); const [mobilizer, setMobilizer] = useState('');
  const [query, setQuery] = useState(''); const [searchDraft, setSearchDraft] = useState('');
  const now = Date.now(); const { communities: C, mobilizers: M } = state, B = withFeedbackRisk(state, now); // risk reading includes the capped feedback signal, like the dashboard
  const categories = [
    ['all', 'riskFilterAll'], ['high', 'riskFilterHigh'], ['medium', 'riskFilterMedium'],
    ['reengaged', 'riskFilterReengaged'], ['dropped', 'riskFilterDropped'],
  ];
  const visible = useMemo(() => B.filter((b) => {
    const risk = assessRisk(b, now);
    const matchesCategory = category === 'all'
      || (category === 'high' && !b.d && risk.level === 'High')
      || (category === 'medium' && !b.d && risk.level === 'Medium')
      || (category === 'reengaged' && statusOf(b, now) === STATUS.REENGAGED)
      || (category === 'dropped' && !!b.d);
    const matchesName = !query || (b.n || '').toLocaleLowerCase().includes(query.toLocaleLowerCase()) || localizeName(b.n || '').toLocaleLowerCase().includes(query.toLocaleLowerCase());
    return matchesCategory && matchesName && (!community || String(b.c) === community)
      && (!mobilizer || String(mobilizerOf(b, M)?.i ?? '') === mobilizer);
  }).sort((a, b) => assessRisk(b, now).score - assessRisk(a, now).score), [B, category, community, mobilizer, query, now, M, localizeName]);
  const assign = (b, v) => { dispatch(T.ASSIGN_MOBILIZER, { id: b.id, mobilizer: +v }); toast(t('riskAssignedLocally')); };
  const current = sel != null ? B.find((b) => b.id === sel) : null;
  return (
    <>
      <ScreenHeader id="risk" title={t('navRisk')} />
      <p className="mut">{t('riskSubtitle')}</p>
      <section className="risk-controls card" aria-label={t('riskControls')}>
        <div className="risk-filter-tabs" role="tablist" aria-label={t('riskCategories')}>
          {categories.map(([value, key]) => <button
            type="button" role="tab" aria-selected={category === value} key={value}
            className={`g risk-filter-tab${category === value ? ' active' : ''}`}
            onClick={() => setCategory(value)}
          >{t(key)}</button>)}
        </div>
        <form className="risk-search" role="search" onSubmit={(e) => { e.preventDefault(); setQuery(searchDraft.trim()); }}>
          <label htmlFor="risk-person-search">{t('riskSearchLabel')}</label>
          <div className="risk-search-input">
            <input id="risk-person-search" type="search" value={searchDraft} onChange={(e) => setSearchDraft(e.target.value)} placeholder={t('riskSearchPlaceholder')} />
            <button type="submit"><Icon name="search" />{t('riskSearchButton')}</button>
          </div>
        </form>
        <div className="risk-select-filters">
          <label>{t('riskCommunityFilter')}
            <select value={community} onChange={(e) => setCommunity(e.target.value)}>
              <option value="">{t('riskAllCommunities')}</option>
              {Object.entries(C).map(([id, c]) => <option key={id} value={id}>{localizeCommunity(c.n)}</option>)}
            </select>
          </label>
          <label>{t('riskMobilizerFilter')}
            <select value={mobilizer} onChange={(e) => setMobilizer(e.target.value)}>
              <option value="">{t('riskAllMobilizers')}</option>
              {M.map((m) => <option key={m.i} value={String(m.i)}>{localizeName(m.n)}</option>)}
            </select>
          </label>
        </div>
      </section>
      <div className="risk-results-header"><h2>{t(categories.find(([value]) => value === category)?.[1] || 'riskFilterAll')}</h2><span className="badge Neutral">{t('riskPeopleCount', { count: visible.length })}</span></div>
      {visible.length ? <div className="risk-people-grid">
        {visible.map((b) => {
          const r = assessRisk(b, now), m = mobilizerOf(b, M);
          const riskClass = !b.d && r.level === 'High' ? 'high-risk-highlight' : '';
          return <article key={b.id} className={`card risk-person-card ${riskClass}`} data-testid="risk-person-card" data-risk-level={b.d ? 'Dropped' : r.level}>
            <div className="risk-person-heading">
              <div><h3>{localizeName(b.n)}</h3><span className="mut">{localizeCommunity(C[b.c]?.n ?? b.c)} · {m ? localizeName(m.n) : t('riskNoMobilizer')}</span></div>
              <span className={`badge ${b.d ? 'Dropped' : r.level}`}>{t(b.d ? 'droppedOut' : r.level === 'High' ? 'highRisk' : r.level === 'Medium' ? 'medRisk' : 'lowRisk')} · {t('riskScore', { score: r.score })}</span>
            </div>
            <div className="risk-reasons">
              <b>{r.reasons.length ? t('riskWhy') : t('riskNoIndicators')}</b>
              {r.reasons.length > 0 && <ul>{r.reasons.map((reason) => <li key={reason}><Icon name="alertTriangle" />{localizeText(reason)}</li>)}</ul>}
            </div>
            <button className="g sm" onClick={() => setSel(b.id)}><Icon name="users" /> {t('riskTakeAction')}</button>
          </article>;
        })}
      </div> : <EmptyState icon="checkCircle" title={t('riskNoMatches')}>{t('riskNoMatchesHint')}</EmptyState>}
      {current && <Modal onClose={() => setSel(null)} ariaLabel={localizeName(current.n)}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}><h2 style={{ margin: 0 }}>{localizeName(current.n)}</h2><button className="g sm" onClick={() => setSel(null)} aria-label={t('fuClose')}><Icon name="cross" /></button></div>
        <div style={{ marginBottom: 10 }}><StatusBadge status={statusOf(current, now)} /> <RiskBadge level={assessRisk(current, now).level} /></div>
        <p><b>{t('riskWhy')}</b></p><p className="mut">{assessRisk(current, now).reasons.map((x) => localizeText(x)).join('; ') || t('riskNoIndicators')}</p>
        <Link className="btn" style={{ width: '100%', margin: '12px 0 8px' }} to={`/messages?b=${current.id}`}><Icon name="chat" /> {t('btnMessage')}</Link>
        <Link className="btn g" style={{ width: '100%', margin: '0 0 8px' }} to={`/followups?b=${current.id}`}><Icon name="calendar" /> {t('fuNew')}</Link>
        <label>{t('riskAssignedMobilizer')}</label>
        <select value={mobilizerOf(current, M)?.i ?? 0} onChange={(e) => assign(current, e.target.value)}>{M.map((m) => <option key={m.i} value={m.i}>{localizeName(m.n)}</option>)}</select>
      </Modal>}
    </>
  );
}
