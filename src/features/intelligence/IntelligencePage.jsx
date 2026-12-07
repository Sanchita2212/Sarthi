import { useMemo, useState } from 'react';
import { BarList } from '../../components/ui/Charts.jsx';
import { EmptyState, Field, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { assessBeneficiaryEngagement, communityEngagementIndicators } from '../../domain/engagementIntelligence.js';
import { communityOperationalIntelligence, mobilizerOperationsDistribution } from '../../domain/operationalIntelligence.js';
import RecommendationSection from './RecommendationSection.jsx';
import OperationalEvidenceDialog from './OperationalEvidenceDialog.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useStore } from '../../store/StoreProvider.jsx';

const LEVELS = ['Stable', 'Watch', 'Declining', 'Critical'];
const LEVEL_ORDER = { Critical: 0, Declining: 1, Watch: 2, Stable: 3 };
const RISK_KEY = { High: 'highRisk', Medium: 'medRisk', Low: 'lowRisk' };
const OUTCOME_KEY = { 'Met guardian': 'teamResultGuardian', 'Met child': 'teamResultChild', 'Phone answered': 'teamResultPhone', 'Not home': 'teamResultNotHome', 'No answer': 'teamResultNoAnswer' };
const localeFor = (lang) => ({ hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN');
const displayDate = (ts, lang) => Number.isFinite(ts)
  ? new Date(ts).toLocaleDateString(localeFor(lang), { day: 'numeric', month: 'short', year: 'numeric' })
  : null;
const refsFor = (assessment, types) => assessment.reasons.flatMap((reason) => reason.evidence || [])
  .filter((ref) => types.includes(ref.type));

function reasonText(reason, assessment, t) {
  const signals = assessment.signals;
  const vars = {
    rate: signals.attendance.attendanceRate ?? 0,
    count: signals.attendance.recentSessions,
    absences: signals.attendance.absenceStreak,
    days: signals.attendance.attendanceGapDays ?? 0,
    concerns: signals.unresolvedConcerns,
    safety: signals.unresolvedSafetyConcerns,
    overdue: signals.overdueFollowups,
    score: signals.existingRisk.score,
    visits: signals.recentVisits,
    contacts: signals.successfulGuardianContacts,
  };
  return t(`intelReason_${reason.code}`, vars);
}

function EngagementBadge({ level, t }) {
  return <span className={`engagement-badge ${level.toLowerCase()}`}>{t(`intelLevel_${level}`)}</span>;
}

function Metric({ value, label, level }) {
  return <div className={`card intelligence-metric ${level || ''}`} data-testid={`intel-metric-${level || 'total'}`}><b>{value}</b><span>{label}</span></div>;
}

function EvidenceRows({ rows, emptyText, children }) {
  return rows.length
    ? <div className="intelligence-evidence-list">{rows.map((row, index) => <div className="intelligence-evidence-row" key={`${row.key || row.id || row.code || 'evidence'}-${index}`}>{children(row)}</div>)}</div>
    : <p className="mut">{emptyText}</p>;
}

function comparisonPeriod(operations, lang) {
  const periods = operations.periods;
  if (!periods) return { periodTextKey: 'opComparedPeriodsUnavailable', periodParams: {} };
  const range = (period) => `${displayDate(period.start, lang)} – ${displayDate(period.end - 1, lang)}`;
  return {
    periodTextKey: 'opComparedPeriods',
    periodParams: {
      previousRange: range(periods.previous),
      currentRange: range(periods.current),
    },
  };
}

function communityEvidenceSections(operations, t, lang) {
  const trend = operations.participation.trend;
  const groups = operations.unresolvedConcerns.groups;
  const followupTrend = operations.followups.trend;
  return [
    {
      key: 'participation',
      titleKey: 'opSectionParticipation',
      summaryKey: `opParticipation_${trend.direction}`,
      ...comparisonPeriod(operations, lang),
      params: {
        previous: trend.previous?.rate ?? 0,
        current: trend.current?.rate ?? 0,
        change: trend.changePercentagePoints ?? 0,
        previousSessions: trend.previous?.sessions ?? 0,
        currentSessions: trend.current?.sessions ?? 0,
      },
      items: trend.evidence,
    },
    {
      key: 'attendance-gaps',
      titleKey: 'opSectionAttendanceGaps',
      summaryKey: 'opAttendanceGapsSummary',
      params: { count: operations.attendanceGaps.affectedBeneficiaries, pattern: t(`opPattern_${operations.attendanceGaps.pattern}`) },
      items: operations.attendanceGaps.evidence,
    },
    ...groups.map((group) => ({
      key: `concern-${group.category}`,
      titleKey: 'opSectionConcerns',
      summaryKey: 'opConcernGroupSummary',
      params: { category: t(`fbCat_${group.category}`), count: group.count, days: group.oldestDaysOpen ?? 0 },
      items: group.evidence,
    })),
    {
      key: 'concern-trend',
      titleKey: 'opSectionConcernTrend',
      summaryKey: `opConcernTrend_${operations.unresolvedConcerns.trend.direction}`,
      ...comparisonPeriod(operations, lang),
      params: { previous: operations.unresolvedConcerns.trend.previousCount ?? 0, current: operations.unresolvedConcerns.trend.currentCount ?? 0 },
      items: operations.unresolvedConcerns.trend.evidence,
    },
    {
      key: 'followups',
      titleKey: 'opSectionFollowups',
      summaryKey: 'opFollowupsSummary',
      params: { pending: operations.followups.pending, overdue: operations.followups.overdue, completed: operations.followups.completed },
      items: [...operations.followups.evidence.current, ...operations.followups.evidence.completed],
    },
    {
      key: 'followup-trend',
      titleKey: 'opSectionFollowupTrend',
      summaryKey: `opFollowupTrend_${followupTrend.direction}`,
      ...comparisonPeriod(operations, lang),
      params: { previous: followupTrend.previousCount ?? 0, current: followupTrend.currentCount ?? 0, change: followupTrend.change ?? 0 },
      items: followupTrend.evidence,
    },
    ...operations.reasons.map((reason, index) => ({
      key: `health-reason-${reason.code}-${index}`,
      titleKey: 'opSectionHealthBasis',
      summaryKey: `opHealthReason_${reason.code}`,
      params: { ...reason.params, ...(reason.params.category ? { category: t(`fbCat_${reason.params.category}`) } : {}) },
      items: reason.evidence,
    })),
    ...(operations.dataCoverageWarnings.length ? [{
      key: 'coverage',
      titleKey: 'opCommunityWarnings',
      warningKeys: operations.dataCoverageWarnings,
      items: [],
    }] : []),
  ];
}

function mobilizerEvidenceSections(operations, t, lang) {
  const balance = operations.workloadBalance;
  return [
    {
      key: 'assignment-coverage',
      titleKey: 'opSectionAssignmentCoverage',
      summaryKey: 'opAssignmentCoverageSummary',
      params: {
        assigned: operations.assignmentCoverage.assignedBeneficiaries,
        visited: operations.assignmentCoverage.visitedBeneficiaries,
        unvisited: operations.assignmentCoverage.unvisitedBeneficiaries,
        rate: operations.assignmentCoverage.visitCoverageRate == null
          ? t('opRateUnavailable')
          : `${operations.assignmentCoverage.visitCoverageRate}%`,
        communities: operations.assignmentCoverage.communities.length,
      },
      items: operations.assignmentCoverage.evidence,
    },
    {
      key: 'field-activity',
      titleKey: 'opSectionFieldActivity',
      summaryKey: `opVisitTrend_${operations.fieldActivity.trend.direction}`,
      ...comparisonPeriod(operations, lang),
      additionalSummaryKey: 'opVisitOutcomeSummary',
      additionalParams: {
        visits: operations.fieldActivity.visits,
        successfulVisits: operations.fieldActivity.successfulVisits,
        contacts: operations.fieldActivity.successfulContacts,
        attempts: operations.fieldActivity.unsuccessfulAttempts,
      },
      params: {
        previous: operations.fieldActivity.trend.previousCount ?? 0,
        current: operations.fieldActivity.trend.currentCount ?? 0,
        visits: operations.fieldActivity.visits,
        contacts: operations.fieldActivity.successfulContacts,
        attempts: operations.fieldActivity.unsuccessfulAttempts,
        days: operations.fieldActivity.daysSinceVisit ?? 0,
      },
      items: [...operations.fieldActivity.trend.evidence, ...operations.fieldActivity.evidence],
    },
    {
      key: 'followup-execution',
      titleKey: 'opSectionFollowups',
      summaryKey: 'opFollowupsSummary',
      params: {
        pending: operations.followupExecution.pending,
        overdue: operations.followupExecution.overdue,
        completed: operations.followupExecution.completed,
      },
      items: [
        ...operations.followupExecution.evidence.pending,
        ...operations.followupExecution.evidence.completed,
      ],
    },
    {
      key: 'followup-trend',
      titleKey: 'opSectionFollowupTrend',
      summaryKey: `opCompletionTrend_${operations.followupExecution.completionTrend.direction}`,
      ...comparisonPeriod(operations, lang),
      params: {
        previous: operations.followupExecution.completionTrend.previousCount ?? 0,
        current: operations.followupExecution.completionTrend.currentCount ?? 0,
      },
      items: operations.followupExecution.completionTrend.evidence,
    },
    {
      key: 'workload-balance',
      titleKey: 'opSectionWorkloadBalance',
      summaryKey: balance.available
        ? balance.pendingImbalance || balance.overdueImbalance ? 'opWorkloadImbalance' : 'opWorkloadBalanced'
        : 'opWorkloadComparisonUnavailable',
      params: {
        pending: balance.pendingPerBeneficiary ?? 0,
        pendingMedian: balance.pendingPeerMedian ?? 0,
        overdue: balance.overduePerBeneficiary ?? 0,
        overdueMedian: balance.overduePeerMedian ?? 0,
        peers: balance.comparableMobilizers,
      },
      items: balance.evidence,
    },
    ...(operations.dataCoverageWarnings.length ? [{
      key: 'coverage',
      titleKey: 'opMobilizerWarnings',
      warningKeys: operations.dataCoverageWarnings,
      items: [],
    }] : []),
  ];
}

function BeneficiaryEvidence({ state, beneficiary, assessment, t, lang, onClose }) {
  const sessionById = new Map((state.attendanceSessions || []).map((session) => [session.id, session]));
  const normalizedAttendance = (state.attendanceRecords || [])
    .filter((record) => record.bid === beneficiary.id)
    .map((record) => ({
      key: record.rid || `${record.sid}-${record.bid}`,
      id: record.rid,
      sessionId: record.sid,
      ts: sessionById.get(record.sid)?.d,
      present: record.present === true || record.present === 1,
    }))
    .filter((record) => Number.isFinite(record.ts))
    .sort((a, b) => b.ts - a.ts);
  const cachedAttendance = (beneficiary.hs || [])
    .filter((entry) => Number.isFinite(entry.d) && (entry.v === 0 || entry.v === 1 || typeof entry.v === 'boolean'))
    .map((entry, index) => ({ key: `history-${index}-${entry.d}`, ts: entry.d, present: entry.v === 1 || entry.v === true }))
    .sort((a, b) => b.ts - a.ts);
  const attendance = (normalizedAttendance.length ? normalizedAttendance : cachedAttendance).slice(0, 12);

  const allVisits = (state.visits || []).filter((visit) => visit.bid === beneficiary.id)
    .sort((a, b) => b.ts - a.ts);
  const visits = allVisits.slice(0, 12);
  const contacts = allVisits.filter((visit) => ['Met guardian', 'Phone answered'].includes(visit.res)).slice(0, 12);
  const followupRefs = new Set(refsFor(assessment, ['followup']).map((ref) => ref.id));
  const overdueFollowups = (state.followups || []).filter((followup) => followup.bid === beneficiary.id && followupRefs.has(followup.id));
  const feedbackRefs = new Set(refsFor(assessment, ['feedback']).map((ref) => ref.id));
  const concerns = (state.feedback || []).filter((feedback) => feedback.b === beneficiary.id && feedbackRefs.has(feedback.fid));

  return (
    <Modal onClose={onClose} ariaLabel={t('intelEvidenceTitle')}>
      <div className="intelligence-detail-head">
        <div>
          <h2>{beneficiary.n}</h2>
          <p className="mut">{state.communities?.[beneficiary.c]?.n || t('intelUnknownCommunity')}</p>
        </div>
        <button className="g sm" onClick={onClose}>{t('close')}</button>
      </div>
      <div className="intelligence-detail-level">
        <span>{t('intelEngagementClassification')}: <EngagementBadge level={assessment.level} t={t} /></span>
        <span>{t('intelRiskContext', { level: t(RISK_KEY[assessment.signals.existingRisk.level]), score: assessment.signals.existingRisk.score })}</span>
      </div>
      <section className="intelligence-detail-section">
        <h3>{t('intelWhy')}</h3>
        <EvidenceRows rows={assessment.reasons} emptyText={t('intelEvidenceUnavailable')}>
          {(reason) => <div className="intelligence-reason"><b>{reasonText(reason, assessment, t)}</b></div>}
        </EvidenceRows>
      </section>
      <section className="intelligence-detail-section">
        <h3>{t('intelAttendanceEvidence')}</h3>
        <EvidenceRows rows={attendance} emptyText={t('intelEvidenceUnavailable')}>
          {(record) => <span>{displayDate(record.ts, lang) || t('intelDateUnavailable')} · {record.present ? t('present') : t('absent')} · {record.id ? t('intelRecordReference', { id: record.id, session: record.sessionId || t('intelEvidenceUnavailable') }) : t('intelCachedAttendance')}</span>}
        </EvidenceRows>
      </section>
      <section className="intelligence-detail-section">
        <h3>{t('intelSuccessfulContacts')}</h3>
        {assessment.signals.successfulGuardianContacts === 0
          ? <p className="mut">{t('intelNoSuccessfulContacts')}</p>
          : <EvidenceRows rows={contacts} emptyText={t('intelEvidenceUnavailable')}>
            {(visit) => <span>{displayDate(visit.ts, lang) || t('intelDateUnavailable')} · {t(OUTCOME_KEY[visit.res] || 'teamResultOther')} · {visit.vid || t('intelEvidenceUnavailable')}</span>}
          </EvidenceRows>}
      </section>
      <section className="intelligence-detail-section">
        <h3>{t('intelRelatedVisits')}</h3>
        <EvidenceRows rows={visits} emptyText={t('intelNoRelatedVisits')}>
          {(visit) => <span>{displayDate(visit.ts, lang) || t('intelDateUnavailable')} · {t(OUTCOME_KEY[visit.res] || 'teamResultOther')} · {visit.vid || t('intelEvidenceUnavailable')}</span>}
        </EvidenceRows>
      </section>
      <section className="intelligence-detail-section">
        <h3>{t('intelOverdueFollowups')}</h3>
        {assessment.signals.overdueFollowups === 0
          ? <p className="mut">{t('intelNoOverdueFollowups')}</p>
          : <EvidenceRows rows={overdueFollowups} emptyText={t('intelEvidenceUnavailable')}>
            {(followup) => <span>{followup.id || t('intelEvidenceUnavailable')} · {t(`fuReason_${followup.reason}`)} · {displayDate(followup.due, lang) || t('intelDateUnavailable')}</span>}
          </EvidenceRows>}
      </section>
      <section className="intelligence-detail-section">
        <h3>{t('intelUnresolvedConcerns')}</h3>
        {assessment.signals.unresolvedConcerns === 0
          ? <p className="mut">{t('intelNoUnresolvedConcerns')}</p>
          : <EvidenceRows rows={concerns} emptyText={t('intelEvidenceUnavailable')}>
            {(feedback) => <span>{feedback.fid || t('intelEvidenceUnavailable')} · {t(`fbCat_${feedback.cat || 'other'}`)} · {displayDate(feedback.ts, lang) || t('intelDateUnavailable')}{feedback.note ? ` · ${feedback.note}` : ''}</span>}
          </EvidenceRows>}
      </section>
    </Modal>
  );
}

export default function IntelligencePage() {
  const { state } = useStore();
  const { t, lang } = useT();
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [communityFilter, setCommunityFilter] = useState('');
  const [communityHealthFilter, setCommunityHealthFilter] = useState('');
  const [mobilizerFilter, setMobilizerFilter] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [operationalSelection, setOperationalSelection] = useState(null);
  const [now] = useState(() => Date.now());

  const assessments = useMemo(() => (state.beneficiaries || [])
    .map((beneficiary) => ({ beneficiary, assessment: assessBeneficiaryEngagement(state, beneficiary.id, now) }))
    .filter((row) => row.assessment), [state, now]);
  const counts = useMemo(() => assessments.reduce((totals, row) => {
    totals[row.assessment.level]++;
    return totals;
  }, { Stable: 0, Watch: 0, Declining: 0, Critical: 0 }), [assessments]);
  const visibleRows = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return assessments.filter(({ beneficiary, assessment }) =>
      (!search || String(beneficiary.n || '').toLocaleLowerCase().includes(search))
      && (!levelFilter || assessment.level === levelFilter)
      && (!communityFilter || beneficiary.c === communityFilter))
      .sort((a, b) => LEVEL_ORDER[a.assessment.level] - LEVEL_ORDER[b.assessment.level]
        || String(a.beneficiary.n || '').localeCompare(String(b.beneficiary.n || ''), lang));
  }, [assessments, query, levelFilter, communityFilter, lang]);
  const communities = useMemo(() => Object.entries(state.communities || {}).map(([id, community]) => ({
    id,
    community,
    indicators: communityEngagementIndicators(state, id, now),
    operations: communityOperationalIntelligence(state, id, now),
  })), [state, now]);
  const workload = useMemo(() => ({ mobilizers: mobilizerOperationsDistribution(state, now) }), [state, now]);
  const visibleOperationalCommunities = communities.filter(({ id }) => !communityHealthFilter || id === communityHealthFilter);
  const visibleMobilizers = workload.mobilizers.filter((item) => !mobilizerFilter || String(item.mobilizerId) === mobilizerFilter);
  const selected = selectedId == null ? null : assessments.find(({ beneficiary }) => beneficiary.id === selectedId);
  const selectedCommunity = operationalSelection?.type === 'community'
    ? communities.find((item) => item.id === operationalSelection.id)
    : null;
  const selectedMobilizer = operationalSelection?.type === 'mobilizer'
    ? workload.mobilizers.find((item) => item.mobilizerId === operationalSelection.id)
    : null;
  const communityName = (id) => state.communities?.[id]?.n || t('intelUnknownCommunity');

  return (
    <>
      <ScreenHeader id="intelligence" title={t('navIntelligence')} />
      <p className="mut intelligence-intro">{t('intelIntro')}</p>
      <div className="grid intelligence-overview" data-testid="intelligence-overview">
        <Metric value={(state.beneficiaries || []).length} label={t('intelTotalEnrolled')} />
        {LEVELS.map((level) => <Metric key={level} value={counts[level]} label={t(`intelLevel_${level}`)} level={level.toLowerCase()} />)}
      </div>

      <section className="card">
        <h2>{t('intelBeneficiaryEngagement')}</h2>
        <div className="intelligence-filters">
          <Field label={t('intelSearchBeneficiary')}>
            <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t('intelSearchBeneficiary')} />
          </Field>
          <Field label={t('intelFilterLevel')}>
            <select value={levelFilter} onChange={(event) => setLevelFilter(event.target.value)} aria-label={t('intelFilterLevel')}>
              <option value="">{t('intelAllLevels')}</option>
              {LEVELS.map((level) => <option key={level} value={level}>{t(`intelLevel_${level}`)}</option>)}
            </select>
          </Field>
          <Field label={t('intelFilterCommunity')}>
            <select value={communityFilter} onChange={(event) => setCommunityFilter(event.target.value)} aria-label={t('intelFilterCommunity')}>
              <option value="">{t('fuAllCommunities')}</option>
              {(state.communities ? Object.entries(state.communities) : []).map(([id, community]) => <option key={id} value={id}>{community.n}</option>)}
            </select>
          </Field>
        </div>
        {!visibleRows.length
          ? <EmptyState icon="users" title={t('intelNoBeneficiaries')}>{t('intelAdjustFilters')}</EmptyState>
          : <div className="intelligence-table-wrap">
            <table className="intelligence-table">
              <thead><tr>
                <th>{t('intelBeneficiary')}</th><th>{t('intelCommunity')}</th><th>{t('intelEngagement')}</th>
                <th>{t('intelMainReason')}</th><th>{t('intelAttendance')}</th><th>{t('intelFollowups')}</th><th>{t('intelEvidence')}</th>
              </tr></thead>
              <tbody>
                {visibleRows.map(({ beneficiary, assessment }) => {
                  const mainReason = assessment.reasons.find((reason) => reason.points > 0) || assessment.reasons[0];
                  const openFollowups = (state.followups || []).filter((followup) => followup.bid === beneficiary.id && followup.state !== 'completed');
                  return <tr key={beneficiary.id} data-testid="intelligence-row" data-engagement={assessment.level} data-community={beneficiary.c}>
                    <td data-label={t('intelBeneficiary')}><b>{beneficiary.n || t('intelUnknownBeneficiary')}</b></td>
                    <td data-label={t('intelCommunity')}>{communityName(beneficiary.c)}</td>
                    <td data-label={t('intelEngagement')}><EngagementBadge level={assessment.level} t={t} /></td>
                    <td data-label={t('intelMainReason')} className="intelligence-reason-cell">{reasonText(mainReason, assessment, t)}</td>
                    <td data-label={t('intelAttendance')}>{assessment.signals.attendance.attendanceRate == null
                      ? t('intelEvidenceUnavailable')
                      : t('intelAttendanceSummary', { rate: assessment.signals.attendance.attendanceRate, count: assessment.signals.attendance.recentSessions })}</td>
                    <td data-label={t('intelFollowups')}>{openFollowups.length
                      ? t('intelFollowupSummary', { count: openFollowups.length, overdue: assessment.signals.overdueFollowups })
                      : t('intelNoOverdueFollowups')}</td>
                    <td data-label={t('intelEvidence')}><button className="g sm" onClick={() => setSelectedId(beneficiary.id)}>{t('intelInspectEvidence')} <Icon name="arrowRight" /></button></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>}
        <p className="mut intelligence-count">{t('intelShowingCount', { shown: visibleRows.length, total: assessments.length })}</p>
      </section>

      <RecommendationSection />

      <section className="card">
        <div className="intelligence-section-heading">
          <h2>{t('opCommunityHealthTitle')}</h2>
          <label className="op-filter">{t('opFilterCommunity')}
            <select value={communityHealthFilter} onChange={(event) => setCommunityHealthFilter(event.target.value)} aria-label={t('opFilterCommunity')}>
              <option value="">{t('fuAllCommunities')}</option>
              {communities.map(({ id, community }) => <option key={id} value={id}>{community.n || t('intelUnknownCommunity')}</option>)}
            </select>
          </label>
        </div>
        {!visibleOperationalCommunities.length
          ? <EmptyState icon="community" title={t('intelNoCommunities')}>{t('intelNoCommunityData')}</EmptyState>
          : <div className="intelligence-community-grid">
            {visibleOperationalCommunities.map(({ id, community, indicators, operations }) => {
              const trend = indicators.attendanceDecline;
              const operationalTrend = operations.participation.trend;
              const topConcern = operations.unresolvedConcerns.groups[0];
              return <article className="intelligence-community-card" key={id}>
                <div className="intelligence-operational-card-head">
                  <h3>{community.n || t('intelUnknownCommunity')}</h3>
                  <span className={`community-health-badge ${operations.status.toLowerCase().replaceAll(' ', '-')}`}>{t(`opHealth_${operations.status.replaceAll(' ', '_')}`)}</span>
                </div>
                <p className="mut intelligence-trend">{operationalTrend.direction === 'insufficient_data'
                  ? t('opParticipation_insufficient_data', {
                    previousSessions: operationalTrend.previous?.sessions ?? 0,
                    currentSessions: operationalTrend.current?.sessions ?? 0,
                  })
                  : t(`opParticipation_${operationalTrend.direction}`, {
                    previous: operationalTrend.previous.rate,
                    current: operationalTrend.current.rate,
                    change: operationalTrend.changePercentagePoints,
                    previousSessions: operationalTrend.previous.sessions,
                    currentSessions: operationalTrend.current.sessions,
                  })}</p>
                <div className="intelligence-operational-summary">
                  <span>{t('opAffectedAttendanceGaps')}: <b>{operations.attendanceGaps.affectedBeneficiaries}</b></span>
                  <span>{t('opOverdueFollowups')}: <b>{operations.followups.overdue}</b></span>
                  <span>{t('opOpenConcerns')}: <b>{operations.unresolvedConcerns.count}</b></span>
                  {topConcern && <span>{t('opMainConcern')}: <b>{t(`fbCat_${topConcern.category}`)} · {topConcern.count}</b></span>}
                </div>
                {operations.dataCoverageWarnings.length > 0 && <div className="mut intelligence-coverage-warning">
                  <b>{t('opDataCoverageWarnings', { count: operations.dataCoverageWarnings.length })}</b>
                  {operations.dataCoverageWarnings.map((warning) => <span key={warning}>{t(`opWarning_${warning}`)}</span>)}
                </div>}
                <button className="g sm" data-testid="operational-community-evidence" onClick={() => setOperationalSelection({ type: 'community', id })}>
                  {t('opInspectCommunity', { name: community.n || t('intelUnknownCommunity') })}
                </button>
                <div className="intelligence-community-stats">
                  <span>{t('intelTotalEnrolled')}: <b>{indicators.totalEnrolled}</b></span>
                  <span>{t('intelParticipation')}: <b>{indicators.activeParticipation.beneficiaries}/{indicators.totalEnrolled} · {indicators.activeParticipation.rate}%</b></span>
                  <span>{t('intelRepeatedAbsences')}: <b>{indicators.repeatedAbsences.beneficiaries}</b></span>
                  <span>{t('intelUnresolvedConcerns')}: <b>{indicators.unresolvedConcerns.count}</b></span>
                  <span>{t('intelOverdueFollowups')}: <b>{indicators.overdueFollowups.count}</b></span>
                </div>
                <p className="mut intelligence-trend">{trend.direction === 'insufficient_data'
                  ? t('intelTrendUnavailable')
                  : t('intelTrendSummary', { direction: t(`intelTrend_${trend.direction}`), recent: trend.recentRate, previous: trend.previousRate })}</p>
                <BarList ariaLabel={t('intelEngagementDistribution')} data={LEVELS.map((level) => ({
                  label: t(`intelLevel_${level}`),
                  value: indicators.engagementLevels[level],
                  color: `var(--${{ Stable: 'lo', Watch: 'me', Declining: 'drop', Critical: 'hi' }[level]})`,
                }))} />
              </article>;
            })}
          </div>}
      </section>

      <section className="card">
        <div className="intelligence-section-heading">
          <h2>{t('opMobilizerOperationsTitle')}</h2>
          <label className="op-filter">{t('opFilterMobilizer')}
            <select value={mobilizerFilter} onChange={(event) => setMobilizerFilter(event.target.value)} aria-label={t('opFilterMobilizer')}>
              <option value="">{t('opAllMobilizers')}</option>
              {workload.mobilizers.map((item) => {
                const mobilizer = (state.mobilizers || []).find((candidate) => candidate.i === item.mobilizerId);
                return <option key={item.mobilizerId} value={item.mobilizerId}>{mobilizer?.n || t('intelUnknownMobilizer')}</option>;
              })}
            </select>
          </label>
        </div>
        {!visibleMobilizers.length
          ? <EmptyState icon="users" title={t('intelNoMobilizers')}>{t('intelNoMobilizerData')}</EmptyState>
          : <div className="intelligence-mobilizer-list">
            {visibleMobilizers.map((item) => {
              const mobilizer = (state.mobilizers || []).find((candidate) => candidate.i === item.mobilizerId);
              const operations = item;
              const communitiesCovered = operations.baselineWorkload?.communityCoverage?.map((coverage) => communityName(coverage.communityId))
                || operations.assignmentCoverage.communities.map(communityName);
              return <article className="intelligence-mobilizer-row" key={item.mobilizerId}>
                <div className="intelligence-mobilizer-name"><b>{mobilizer?.n || t('intelUnknownMobilizer')}</b><span className="mut">{t('intelCommunityCoverage')}: {communitiesCovered.length
                  ? communitiesCovered.join(', ')
                  : t('intelNoAssignedCommunities')}</span></div>
                <div className="intelligence-mobilizer-stats">
                  <span><b>{operations.baselineWorkload?.assignedBeneficiaries ?? operations.assignmentCoverage.assignedBeneficiaries}</b>{t('intelAssignedBeneficiaries')}</span>
                  <span><b>{operations.baselineWorkload?.completedVisits ?? '—'}</b>{t('intelCompletedVisits')}</span>
                  <span><b>{operations.baselineWorkload?.pendingFollowups ?? operations.followupExecution.pending}</b>{t('intelPendingFollowups')}</span>
                  <span><b>{operations.baselineWorkload?.overdueFollowups ?? operations.followupExecution.overdue}</b>{t('intelOverdueFollowups')}</span>
                  <span><b>{operations.fieldActivity.visits}</b>{t('opVisitsCurrentPeriod')}</span>
                  <span><b>{operations.fieldActivity.successfulVisits}</b>{t('opSuccessfulVisits')}</span>
                  <span><b>{operations.assignmentCoverage.unvisitedBeneficiaries}</b>{t('opUnvisitedAssigned')}</span>
                  <span><b>{operations.assignmentCoverage.visitCoverageRate == null ? '—' : `${operations.assignmentCoverage.visitCoverageRate}%`}</b>{t('opVisitCoverage')}</span>
                  <span><b>{operations.followupExecution.completed}</b>{t('opCompletedFollowups')}</span>
                  <span><b>{operations.fieldActivity.successfulContacts}</b>{t('opSuccessfulContacts')}</span>
                  <span><b>{operations.fieldActivity.unsuccessfulAttempts}</b>{t('opUnsuccessfulAttempts')}</span>
                  <span><b>{t(`opVisitTrendLabel_${operations.fieldActivity.trend.direction}`)}</b>{t('opVisitActivityTrend')}</span>
                  <span><b>{t(`opInactivity_${operations.fieldActivity.inactivity}`)}</b>{t('opFieldActivityStatus')}</span>
                  <span><b>{operations.workloadBalance.available
                    ? t(operations.workloadBalance.pendingImbalance || operations.workloadBalance.overdueImbalance ? 'opPotentialImbalance' : 'opNoImbalance')
                    : t('opComparisonUnavailable')}</b>{t('opWorkloadBalance')}</span>
                </div>
                {operations.dataCoverageWarnings.length > 0 && <div className="mut intelligence-coverage-warning">
                  <b>{t('opDataCoverageWarnings', { count: operations.dataCoverageWarnings.length })}</b>
                  {operations.dataCoverageWarnings.map((warning) => <span key={warning}>{t(`opWarning_${warning}`)}</span>)}
                </div>}
                <button className="g sm" data-testid="operational-mobilizer-evidence" onClick={() => setOperationalSelection({ type: 'mobilizer', id: item.mobilizerId })}>
                  {t('opInspectMobilizer', { name: mobilizer?.n || t('intelUnknownMobilizer') })}
                </button>
              </article>;
            })}
          </div>}
      </section>

      {selected && <BeneficiaryEvidence state={state} beneficiary={selected.beneficiary} assessment={selected.assessment} t={t} lang={lang} onClose={() => setSelectedId(null)} />}
      {selectedCommunity && <OperationalEvidenceDialog
        state={state}
        title={t('opCommunityEvidenceTitle', { name: selectedCommunity.community.n || t('intelUnknownCommunity') })}
        sections={communityEvidenceSections(selectedCommunity.operations, t, lang)}
        t={t}
        lang={lang}
        onClose={() => setOperationalSelection(null)}
      />}
      {selectedMobilizer && <OperationalEvidenceDialog
        state={state}
        title={t('opMobilizerEvidenceTitle', { name: (state.mobilizers || []).find((candidate) => candidate.i === selectedMobilizer.mobilizerId)?.n || t('intelUnknownMobilizer') })}
        sections={mobilizerEvidenceSections(selectedMobilizer, t, lang)}
        t={t}
        lang={lang}
        onClose={() => setOperationalSelection(null)}
      />}
    </>
  );
}
