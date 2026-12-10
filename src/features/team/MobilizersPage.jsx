import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ScreenHeader } from '../../components/ui/Kit.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { filterMobilizers, mobilizerProfile } from '../../domain/fieldCoverage.js';

export default function MobilizersPage() {
  const { state } = useStore();
  const { t, lang, localizeName, localizeCommunity, localizeText } = useT();
  const [search, setSearch] = useState('');
  const [communityFilter, setCommunityFilter] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const now = Date.now();

  const mobilizers = useMemo(
    () => filterMobilizers(state, { query: search, community: communityFilter }, now),
    [state, search, communityFilter, now],
  );

  const selectedProfile = useMemo(
    () => (selectedId != null ? mobilizerProfile(state, selectedId, now) : null),
    [state, selectedId, now],
  );

  const locale = { hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN';
  const formatDate = (ts) => new Date(ts).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <>
      <ScreenHeader id="mobilizers" title={t('navMobilizers')} sub={t('mobOverviewSub')} />

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 12, alignItems: 'flex-end' }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <label htmlFor="mob-search">{t('mobSearchLabel')}</label>
            <input
              id="mob-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('mobSearchPlaceholder')}
            />
          </div>
          <div style={{ minWidth: 180 }}>
            <label htmlFor="mob-comm">{t('riskCommunityFilter')}</label>
            <select id="mob-comm" value={communityFilter} onChange={(e) => setCommunityFilter(e.target.value)}>
              <option value="">{t('riskAllCommunities')}</option>
              {Object.entries(state.communities).map(([id, c]) => (
                <option key={id} value={id}>{localizeCommunity(c.n)}</option>
              ))}
            </select>
          </div>
          <Link to="/team" className="btn g sm">
            <Icon name="users" /> {t('navTeam')}
          </Link>
        </div>
      </div>

      {selectedProfile && (
        <section className="card team-detail" style={{ marginBottom: 16 }} aria-label={t('teamProfileDetails')}>
          <div className="field-detail-head">
            <div>
              <h2>{localizeName(selectedProfile.mobilizer.n)}</h2>
              <p className="mut">
                {selectedProfile.mobilizer.id} · {localizeCommunity(state.communities[selectedProfile.mobilizer.c]?.n || '')}
                {selectedProfile.mobilizer.pk ? ` · ${localizeText(selectedProfile.mobilizer.pk)}` : ''}
              </p>
            </div>
            <button type="button" className="g sm" onClick={() => setSelectedId(null)}>{t('close')}</button>
          </div>
          <div className="grid" style={{ marginTop: 12 }}>
            <div className="card"><b>{selectedProfile.totalVisits}</b><span className="mut">{t('mobTotalVisits')}</span></div>
            <div className="card"><b>{selectedProfile.recentVisits.length}</b><span className="mut">{t('mobRecentVisits')}</span></div>
            <div className="card"><b>{selectedProfile.pendingFollowups}</b><span className="mut">{t('mobOpenFollowups')}</span></div>
            <div className="card"><b>{selectedProfile.completedFollowups.length}</b><span className="mut">{t('mobCompletedFollowups')}</span></div>
          </div>
          <h3 style={{ marginTop: 14 }}>{t('mobRecentReports')}</h3>
          {selectedProfile.recentVisits.length ? (
            selectedProfile.recentVisits.slice(0, 5).map((v) => {
              const ben = state.beneficiaries.find((b) => b.id === v.bid);
              return (
                <div className="q" key={v.id || `${v.bid}-${v.ts}`}>
                  <div>
                    <b>{localizeName(ben?.n || '')}</b>
                    <div className="mut">{localizeText(v.res)} · {localizeText(v.note || '')}</div>
                  </div>
                  <span className="mut">{formatDate(v.ts)}</span>
                </div>
              );
            })
          ) : (
            <p className="mut">{t('mobNoRecentVisits')}</p>
          )}
        </section>
      )}

      {mobilizers.length ? (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
          {mobilizers.map((p) => {
            const m = p.mobilizer;
            return (
              <div className="card" key={m.id || m.i}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 16 }}>{localizeName(m.n)}</h2>
                    <p className="mut" style={{ margin: '2px 0 8px' }}>
                      {localizeCommunity(state.communities[m.c]?.n || '')} · {localizeText(m.pk || '')}
                    </p>
                  </div>
                  <span className="pill">{m.id}</span>
                </div>
                <div className="mut" style={{ fontSize: 13, display: 'grid', gap: 4, marginBottom: 10 }}>
                  <span>{t('mobTotalVisits')}: <b>{p.totalVisits}</b></span>
                  <span>{t('mobOpenFollowups')}: <b>{p.pendingFollowups}</b></span>
                  <span>{t('mobCompletedFollowups')}: <b>{p.completedFollowups.length}</b></span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="g sm" onClick={() => setSelectedId(m.i)}>
                    {t('mobInspectActivity')}
                  </button>
                  <Link to={`/planner?mob=${m.i}`} className="btn g sm">
                    <Icon name="calendar" /> {t('mobViewCalendar')}
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState icon="users" title={t('mobNoMatches')}>{t('mobNoMatchesSub')}</EmptyState>
      )}
    </>
  );
}
