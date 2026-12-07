import { useEffect, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { Link } from 'react-router-dom';
import { ScreenHeader, Field, EmptyState } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { communityProfile } from '../../domain/community.js';
import { communityCoverage, filterFieldVisits, mobilizerProfile } from '../../domain/fieldCoverage.js';
import { followUpStatus } from '../../domain/followup.js';
import { syntheticActivityCoordinate } from '../../data/fieldCoordinates.js';
import { fromDateInput, toDateInput } from '../../domain/dates.js';
import { DAY, FIELD_MAP } from '../../config/constants.js';

const OUTCOME_KEY = { 'Met guardian': 'teamResultGuardian', 'Met child': 'teamResultChild', 'Phone answered': 'teamResultPhone', 'Not home': 'teamResultNotHome', 'No answer': 'teamResultNoAnswer' };
const localeFor = (lang) => ({ hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN');
const displayDate = (ts, lang) => new Date(ts).toLocaleDateString(localeFor(lang), { day: 'numeric', month: 'short', year: 'numeric' });

function MapResize() {
  const map = useMap();
  useEffect(() => {
    const node = map.getContainer();
    if (!window.ResizeObserver) return undefined;
    const observer = new window.ResizeObserver(() => map.invalidateSize());
    observer.observe(node);
    return () => observer.disconnect();
  }, [map]);
  return null;
}

function KeyboardCircleMarker({ ariaLabel, ...props }) {
  const attachKeyboard = (event) => {
    const marker = event.target;
    const element = marker.getElement();
    if (!element) return;
    element.setAttribute('tabindex', '0');
    element.setAttribute('role', 'button');
    element.setAttribute('aria-label', ariaLabel);
    const onKeyDown = (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      marker.fire('click', { originalEvent: event });
    };
    element.addEventListener('keydown', onKeyDown);
    marker.once('remove', () => element.removeEventListener('keydown', onKeyDown));
  };
  return <CircleMarker {...props} eventHandlers={{ ...props.eventHandlers, add: attachKeyboard }} />;
}

function CommunityPanel({ state, communityId, filters, now, onClose }) {
  const { t, lang } = useT();
  if (!communityId) return null;
  const profile = communityProfile(state, communityId, now);
  if (!profile) return null;
  const assigned = profile.mobilizers;
  const recent = filterFieldVisits(state, { ...filters, community: communityId }).slice(0, 4);
  const open = state.followups.filter((f) => f.state === 'open' && state.beneficiaries.find((b) => b.id === f.bid)?.c === communityId);
  const last = recent[0]?.visit.ts;
  return (
    <section className="card field-detail" aria-label={t('mapCommunityDetails')}>
      <div className="field-detail-head"><h2>{profile.info.n}</h2><button className="g sm" onClick={onClose}>{t('close')}</button></div>
      <p className="mut">{t('mapAssignedMobilizers')}: {assigned.map((m) => m.n).join(', ') || t('mapNoneAssigned')}</p>
      <div className="field-detail-stats">
        <span><b>{profile.total}</b>{t('mapBeneficiaries')}</span>
        <span><b>{profile.active}</b>{t('active')}</span>
        <span><b>{profile.atRisk}</b>{t('atRisk')}</span>
        <span><b>{profile.coverage}%</b>{t('mapBeneficiaryCoverage')}</span>
      </div>
      <p>{t('mapPendingFollowups')}: <b>{open.length}</b> · {t('mapLastActivity')}: <b>{last ? displayDate(last, lang) : t('mapNoActivity')}</b></p>
      <h3>{t('mapRecentVisits')}</h3>
      {!recent.length ? <p className="mut">{t('mapNoActivity')}</p> : recent.map(({ visit, beneficiary, mobilizer }) => (
        <p className="mut" key={visit.vid}>{displayDate(visit.ts, lang)} · {beneficiary?.n} · {mobilizer?.n} · {t(OUTCOME_KEY[visit.res] || 'teamResultOther')}</p>
      ))}
      <Link className="btn sm g" to={`/team?community=${communityId}`}>{t('teamManageAssignments')}</Link>
    </section>
  );
}

function MobilizerPanel({ state, mobId, now, onClose }) {
  const { t, lang } = useT();
  if (mobId == null) return null;
  const profile = mobilizerProfile(state, mobId, now);
  if (!profile) return null;
  return (
    <section className="card field-detail" aria-label={t('mapMobilizerDetails')}>
      <div className="field-detail-head"><h2>{profile.mobilizer.n}</h2><button className="g sm" onClick={onClose}>{t('close')}</button></div>
      <p className="mut">{t('teamMobilizerId')}: {profile.mobilizer.id || `M-${String(profile.mobilizer.i + 1).padStart(3, '0')}`}</p>
      <p>{t('teamAssignedCommunities')}: {profile.communities.map((x) => x.community?.n).join(', ') || t('mapNoneAssigned')}</p>
      <div className="field-detail-stats">
        <span><b>{profile.totalVisits}</b>{t('teamTotalVisits')}</span>
        <span><b>{profile.completedFollowups.length}</b>{t('teamCompletedFollowups')}</span>
        <span><b>{profile.pendingFollowups}</b>{t('teamPendingFollowups')}</span>
      </div>
      <p>{t('mapLastActivity')}: <b>{profile.lastActivity ? displayDate(profile.lastActivity, lang) : t('mapNoActivity')}</b></p>
      <h3>{t('mapRecentVisits')}</h3>
      {profile.recentVisits.slice(0, 4).map((visit) => <p className="mut" key={visit.vid}>{displayDate(visit.ts, lang)} · {state.beneficiaries.find((b) => b.id === visit.bid)?.n} · {t(OUTCOME_KEY[visit.res] || 'teamResultOther')}</p>)}
      <Link className="btn sm g" to={`/team?mob=${profile.mobilizer.i}`}>{t('teamViewProfile')}</Link>
    </section>
  );
}

export default function FieldMapPage() {
  const { state } = useStore(); const { t, lang } = useT();
  const now = Date.now(), today = toDateInput(now);
  const [filters, setFilters] = useState({ community: '', mob: '', from: toDateInput(now - (FIELD_MAP.RECENT_VISIT_DAYS - 1) * DAY), to: today, status: '' });
  const [selectedCommunity, setSelectedCommunity] = useState(null), [selectedMob, setSelectedMob] = useState(null);
  const selected = (key) => (event) => { setFilters((prev) => ({ ...prev, [key]: event.target.value })); setSelectedCommunity(null); setSelectedMob(null); };
  const query = { ...filters, from: fromDateInput(filters.from) ?? undefined, to: fromDateInput(filters.to) ?? undefined };
  const activity = filterFieldVisits(state, query).slice(0, FIELD_MAP.MAP_VISIT_LIMIT);
  const coverage = communityCoverage(state, query, now);
  const centerCommunity = (state.communities[filters.community]?.mapLocation ? state.communities[filters.community] : null) || Object.values(state.communities).find((c) => c.mapLocation);
  if (!centerCommunity) return <EmptyState icon="map" title={t('mapNoActivity')}>{t('mapSelectHelp')}</EmptyState>;
  const center = [centerCommunity.mapLocation.lat, centerCommunity.mapLocation.lng];
  const assignments = (state.mobilizerAssignments || []).filter((a) => !a.endedAt && (!filters.community || a.community === filters.community) && (filters.mob === '' || a.mob === Number(filters.mob)));
  const overdue = state.followups.filter((f) => {
    if (followUpStatus(f, now) !== 'Overdue' || (filters.mob !== '' && f.mob !== Number(filters.mob))) return false;
    const child = state.beneficiaries.find((b) => b.id === f.bid);
    return (!filters.community || child?.c === filters.community)
      && (query.from == null || f.due >= query.from) && (query.to == null || f.due <= query.to + DAY);
  }).slice(0, 8);
  const recentResults = activity.map(({ visit }) => visit.vid);
  return (
    <>
      <ScreenHeader id="map" title={t('navMap')} />
      <div className="map-disclaimer" role="note">{t('mapDisclaimer')}</div>
      <div className="card map-filters">
        <Field label={t('mapCommunityFilter')}><select value={filters.community} onChange={selected('community')} aria-label={t('mapCommunityFilter')}><option value="">{t('fuAllCommunities')}</option>{Object.entries(state.communities).map(([id, c]) => <option key={id} value={id}>{c.n}</option>)}</select></Field>
        <Field label={t('mapMobilizerFilter')}><select value={filters.mob} onChange={selected('mob')} aria-label={t('mapMobilizerFilter')}><option value="">{t('fuAllMobilizers')}</option>{state.mobilizers.map((m) => <option key={m.i} value={m.i}>{m.n}</option>)}</select></Field>
        <Field label={t('mapFrom')}><input type="date" value={filters.from} onChange={selected('from')} aria-label={t('mapFrom')} /></Field>
        <Field label={t('mapTo')}><input type="date" value={filters.to} onChange={selected('to')} aria-label={t('mapTo')} /></Field>
        <Field label={t('mapVisitStatus')}><select value={filters.status} onChange={selected('status')} aria-label={t('mapVisitStatus')}><option value="">{t('mapAllVisitStatuses')}</option><option value="completed">{t('mapCompletedVisits')}</option><option value="attempted">{t('mapUnsuccessfulVisits')}</option></select></Field>
      </div>
      <div className="grid field-summary">
        <div className="card"><b>{coverage.assignedCoverage}%</b><span>{t('mapAssignedCoverage')}</span></div>
        <div className="card"><b>{coverage.visitCoverage}%</b><span>{t('mapVisitCoverage')}</span></div>
        <div className="card"><b>{coverage.totalVisits}</b><span>{t('teamTotalVisits')}</span></div>
        <div className="card"><b>{coverage.overdueFollowups}</b><span>{t('teamOverdueFollowups')}</span></div>
      </div>
      <div className="fieldmap-layout">
        <div className="fieldmap-main">
          <div className="card field-map-frame" data-testid="field-map">
            <MapContainer key={filters.community || 'all'} center={center} zoom={14} scrollWheelZoom={false} aria-label={t('mapCanvas')}>
              <MapResize />
              <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              {Object.entries(state.communities).filter(([id, c]) => c.mapLocation && (!filters.community || filters.community === id)).map(([id, c]) => (
                <KeyboardCircleMarker key={`community-${id}`} ariaLabel={`${c.n}: ${t('mapLegendCommunity')}`} center={[c.mapLocation.lat, c.mapLocation.lng]} radius={11} pathOptions={{ color: '#155e75', fillColor: '#22d3ee', fillOpacity: 0.9, weight: 3 }} eventHandlers={{ click: () => { setSelectedCommunity(id); setSelectedMob(null); } }}>
                  <Popup><b>{c.n}</b><br />{t('mapCommunityMarker')}</Popup>
                </KeyboardCircleMarker>
              ))}
              {assignments.map((a) => {
                const point = syntheticActivityCoordinate(state.communities, a.community, `mobilizer-${a.mob}`);
                if (!point) return null;
                const mob = state.mobilizers.find((m) => m.i === a.mob);
                return <KeyboardCircleMarker key={`mob-${a.id}`} ariaLabel={`${mob?.n || t('mapLegendMobilizer')}: ${t('mapLegendMobilizer')}`} center={[point.lat, point.lng]} radius={8} pathOptions={{ color: '#1d4ed8', fillColor: '#60a5fa', fillOpacity: 1 }} eventHandlers={{ click: () => { setSelectedMob(a.mob); setSelectedCommunity(null); } }}><Popup>{mob?.n}</Popup></KeyboardCircleMarker>;
              })}
              {activity.map(({ visit, beneficiary }) => {
                const point = visit.location || syntheticActivityCoordinate(state.communities, beneficiary?.c, visit.vid);
                if (!point) return null;
                const attempted = ['Not home', 'No answer'].includes(visit.res);
                return <KeyboardCircleMarker key={visit.vid} ariaLabel={`${beneficiary?.n || ''}: ${displayDate(visit.ts, lang)} · ${t('mapLegendVisit')}`} center={[point.lat, point.lng]} radius={5} pathOptions={{ color: attempted ? '#b45309' : '#15803d', fillColor: attempted ? '#fbbf24' : '#4ade80', fillOpacity: 0.95 }} eventHandlers={{ click: () => { setSelectedMob(visit.mob); setSelectedCommunity(null); } }}><Popup>{beneficiary?.n} · {displayDate(visit.ts, lang)}</Popup></KeyboardCircleMarker>;
              })}
              {overdue.map((f) => {
                const b = state.beneficiaries.find((x) => x.id === f.bid), point = syntheticActivityCoordinate(state.communities, b?.c, `followup-${f.id}`);
                if (!point) return null;
                return <KeyboardCircleMarker key={`fu-${f.id}`} ariaLabel={`${t('teamOverdueFollowups')}: ${b?.n || ''}`} center={[point.lat, point.lng]} radius={7} pathOptions={{ color: '#9a3412', fillColor: '#fb923c', fillOpacity: 0.9 }}><Popup>{t('teamOverdueFollowups')}: {b?.n}</Popup></KeyboardCircleMarker>;
              })}
            </MapContainer>
          </div>
          <div className="map-legend card"><b>{t('mapLegend')}</b><span><i className="legend-dot community-dot" />{t('mapLegendCommunity')}</span><span><i className="legend-dot mobilizer-dot" />{t('mapLegendMobilizer')}</span><span><i className="legend-dot visit-dot" />{t('mapLegendVisit')}</span><span><i className="legend-dot followup-dot" />{t('mapLegendOverdue')}</span></div>
          <div className="map-community-picks">
            {Object.entries(state.communities).filter(([id]) => !filters.community || filters.community === id).map(([id, c]) => <button className="g sm" key={id} onClick={() => { setSelectedCommunity(id); setSelectedMob(null); }} aria-label={`${t('mapSelectCommunity')}: ${c.n}`}>{c.n}</button>)}
          </div>
          <p className="mut">{t('mapActivityShown', { count: recentResults.length })}</p>
        </div>
        <aside className="fieldmap-side">
          {selectedCommunity && <CommunityPanel state={state} communityId={selectedCommunity} filters={query} now={now} onClose={() => setSelectedCommunity(null)} />}
          {selectedMob != null && <MobilizerPanel state={state} mobId={selectedMob} now={now} onClose={() => setSelectedMob(null)} />}
          {!selectedCommunity && selectedMob == null && <EmptyState icon="map" title={t('mapSelectTitle')}>{t('mapSelectHelp')}</EmptyState>}
          <div className="card"><h3>{t('mapActivitySummary')}</h3><p>{t('mapCommunitiesCovered')}: <b>{coverage.visitCoveredCommunities}/{coverage.totalCommunities}</b></p><p>{t('mapCommunitiesWithoutVisits')}: <b>{coverage.communitiesWithoutRecentVisits}</b></p><p>{t('teamUnassignedFollowups')}: <b>{coverage.unassignedFollowups}</b></p><Link to="/team" className="btn sm g">{t('navTeam')}</Link></div>
        </aside>
      </div>
    </>
  );
}
