import { useMemo, useState } from 'react';
import { BarList, Columns } from '../../components/ui/Charts.jsx';
import { EmptyState, Field, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { buildReportData, reportRowsToCsv } from '../../domain/reports.js';

const headers = (t) => ({
  overview: [t('rpName'), t('rpValue')],
  beneficiaries: [t('rpCommunity'), t('rpEnrolled'), t('rpActive'), t('rpAtRisk'), t('rpDropped')],
  attendance: [t('rpMetric'), t('rpValue')],
  sessions: [t('rpCommunity'), t('rpTotal'), t('rpCompleted')],
  communities: [t('rpCommunity'), t('rpBeneficiaries'), t('rpOpenFollowups'), t('rpOverdue'), t('rpFeedback'), t('rpCompletedSessions')],
  mobilizers: [t('rpMobilizer'), t('rpBeneficiaries'), t('rpVisits'), t('rpSuccessfulVisits'), t('rpSessions'), t('rpCompletedSessions')],
  risk: [t('rpMetric'), t('rpValue')],
});

function downloadCsv(filename, csv) {
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function MetricCards({ cards }) {
  return (
    <div className="grid reports-summary">
      {cards.map((card) => (
        <div className="card" key={card.label}><b>{card.value}</b><span>{card.label}</span></div>
      ))}
    </div>
  );
}

function SimpleTable({ headers: tableHeaders, rows, caption, emptyText }) {
  return (
    <div className="reports-table-wrap">
      <table className="reports-table">
        {caption && <caption>{caption}</caption>}
        <thead><tr>{tableHeaders.map((header) => <th scope="col" key={header}>{header}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((row, index) => (
            <tr key={`${row[0]}-${index}`}>{row.map((value, column) => <td key={column}>{value}</td>)}</tr>
          )) : (
            <tr><td colSpan={tableHeaders.length}>{emptyText}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function ReportsPage() {
  const { state } = useStore();
  const { t, lang } = useT();
  const [category, setCategory] = useState('overview');
  const [filters, setFilters] = useState({ from: '', to: '', community: '', mobilizer: '' });

  const report = useMemo(
    () => buildReportData(state, filters, Date.now()),
    [state, filters],
  );

  const categoryOptions = [
    ['overview', 'rpOverview'],
    ['beneficiaries', 'rpBeneficiaries'],
    ['attendance', 'rpAttendance'],
    ['sessions', 'rpSessions'],
    ['communities', 'rpCommunities'],
    ['mobilizers', 'rpMobilizers'],
    ['risk', 'rpRiskFollowups'],
  ];

  const filterSummary = [
    filters.community ? state.communities[filters.community]?.n : t('rpAllCommunities'),
    filters.mobilizer !== '' ? state.mobilizers.find((mobilizer) => mobilizer.i === Number(filters.mobilizer))?.n : t('rpAllMobilizers'),
    filters.from ? filters.from : t('rpNoFromDate'),
    filters.to ? filters.to : t('rpNoToDate'),
  ].join(' · ');

  const generated = new Date().toLocaleString(lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN');

  const overviewCards = [
    { label: t('rpEnrolled'), value: report.beneficiaries.total },
    { label: t('rpActive'), value: report.beneficiaries.active },
    { label: t('rpAtRisk'), value: report.beneficiaries.atRisk },
    { label: t('rpDropped'), value: report.beneficiaries.dropped },
    { label: t('rpCommunities'), value: report.communities.length },
    { label: t('rpMobilizers'), value: report.mobilizers.length },
    { label: t('rpTotalSessions'), value: report.sessions.total },
    { label: t('rpCompletedSessions'), value: report.sessions.completed },
  ];

  const beneficiaryRows = report.beneficiaries.communityRows.map((row) => [
    row.name,
    row.total,
    row.active,
    row.atRisk,
    row.dropped,
  ]);

  const attendanceRows = [
    [t('rpValidRecords'), report.attendance.denominator],
    [t('rpPresent'), report.attendance.present],
    [t('rpAbsent'), report.attendance.absent],
    [t('rpAttendanceRate'), report.attendance.rate == null ? t('rpUnavailable') : `${report.attendance.rate}%`],
  ];

  const sessionRows = report.sessions.communityRows.map((row) => [row.name, row.total, row.completed]);
  const communityRows = report.communities.map((row) => [
    row.name,
    row.beneficiaries,
    row.openFollowups,
    row.overdueFollowups,
    row.feedback,
    row.completedSessions,
  ]);
  const mobilizerRows = report.mobilizers.map((row) => [
    row.name,
    row.beneficiaries,
    row.visits,
    row.successfulVisits,
    row.sessions,
    row.completedSessions,
  ]);
  const riskRows = [
    ...report.riskFollowups.riskRows.map((row) => [row.label, row.value]),
    [t('rpOpenFollowups'), report.riskFollowups.open],
    [t('rpOverdue'), report.riskFollowups.overdue],
    [t('rpSafetyConcerns'), report.riskFollowups.safetyConcerns],
  ];

  const clearFilters = () => setFilters({ from: '', to: '', community: '', mobilizer: '' });

  const exportCsv = () => {
    const tableHeaders = headers(t)[category] || headers(t).overview;
    let rows = [];
    if (category === 'overview') rows = overviewCards.map((card) => [card.label, card.value]);
    if (category === 'beneficiaries') rows = beneficiaryRows;
    if (category === 'attendance') rows = attendanceRows;
    if (category === 'sessions') rows = sessionRows;
    if (category === 'communities') rows = communityRows;
    if (category === 'mobilizers') rows = mobilizerRows;
    if (category === 'risk') rows = riskRows;
    const csv = reportRowsToCsv(tableHeaders, rows);
    downloadCsv(`sarthi-${category}-report.csv`, csv);
  };

  const printReport = () => window.print();

  return (
    <div className="reports-page">
      <ScreenHeader id="reports" title={t('navReports')} />

      <div className="status-banner demo-banner" data-testid="reports-demo-indicator">
        <div className="demo-copy"><b>{t('rpSyntheticLabel')}</b><span>{t('rpSyntheticNotice')}</span></div>
      </div>

      <section className="card reports-controls" aria-label={t('rpFilters')}>
        <div className="row">
          <Field label={t('rpCategory')}>
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              {categoryOptions.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
          </Field>
          <Field label={t('rpFrom')}>
            <input type="date" value={filters.from} onChange={(event) => setFilters((previous) => ({ ...previous, from: event.target.value }))} />
          </Field>
          <Field label={t('rpTo')}>
            <input type="date" value={filters.to} onChange={(event) => setFilters((previous) => ({ ...previous, to: event.target.value }))} />
          </Field>
          <Field label={t('rpCommunity')}>
            <select value={filters.community} onChange={(event) => setFilters((previous) => ({ ...previous, community: event.target.value }))}>
              <option value="">{t('rpAllCommunities')}</option>
              {Object.entries(state.communities).map(([id, community]) => <option key={id} value={id}>{community.n}</option>)}
            </select>
          </Field>
          <Field label={t('rpMobilizer')}>
            <select value={filters.mobilizer} onChange={(event) => setFilters((previous) => ({ ...previous, mobilizer: event.target.value }))}>
              <option value="">{t('rpAllMobilizers')}</option>
              {state.mobilizers.map((mobilizer) => <option key={mobilizer.i} value={mobilizer.i}>{mobilizer.n}</option>)}
            </select>
          </Field>
        </div>
        <div className="reports-actions">
          <button type="button" className="g" onClick={clearFilters}>{t('rpClearFilters')}</button>
          <button type="button" className="g" onClick={exportCsv}>{t('rpExportCsv')}</button>
          <button type="button" onClick={printReport}>{t('rpPrint')}</button>
        </div>
        <p className="mut reports-filter-summary">{t('rpAppliedFilters')}: {filterSummary}</p>
        <p className="mut reports-generation">{t('rpGenerated')}: {generated}</p>
        {(filters.from || filters.to) && <p className="mut reports-history-note">{t('rpSnapshotNotice')}</p>}
      </section>

      {category === 'overview' && (
        <>
          <MetricCards cards={overviewCards} />
          <div className="card"><h2>{t('rpEnrolmentDistribution')}</h2><BarList data={[
            { label: t('rpActive'), value: report.beneficiaries.active },
            { label: t('rpAtRisk'), value: report.beneficiaries.atRisk },
            { label: t('rpReEngaged'), value: report.beneficiaries.reEngaged },
            { label: t('rpDropped'), value: report.beneficiaries.dropped },
          ]} ariaLabel={t('rpEnrolmentDistribution')} /></div>
          <SimpleTable headers={headers(t).overview} rows={overviewCards.map((card) => [card.label, card.value])} caption={t('rpOverview')} emptyText={t('rpNoRows')} />
        </>
      )}

      {category === 'beneficiaries' && (
        <>
          <MetricCards cards={[
            { label: t('rpEnrolled'), value: report.beneficiaries.total },
            { label: t('rpActive'), value: report.beneficiaries.active },
            { label: t('rpAtRisk'), value: report.beneficiaries.atRisk },
            { label: t('rpDropped'), value: report.beneficiaries.dropped },
          ]} />
          {report.beneficiaries.invariant
            ? <p className="status-banner" role="status">{t('rpInvariantPassed')}</p>
            : <p className="status-banner offline-banner" role="alert">{t('rpInvariantFailed')}</p>}
          <div className="card"><h2>{t('rpCommunityDistribution')}</h2><BarList data={report.beneficiaries.communityRows.map((row) => ({ label: row.name, value: row.total }))} ariaLabel={t('rpCommunityDistribution')} /></div>
          <SimpleTable headers={headers(t).beneficiaries} rows={beneficiaryRows} caption={t('rpBeneficiaries')} emptyText={t('rpNoRows')} />
        </>
      )}

      {category === 'attendance' && (
        <>
          <MetricCards cards={[
            { label: t('rpValidRecords'), value: report.attendance.denominator },
            { label: t('rpPresent'), value: report.attendance.present },
            { label: t('rpAbsent'), value: report.attendance.absent },
            { label: t('rpAttendanceRate'), value: report.attendance.rate == null ? t('rpUnavailable') : `${report.attendance.rate}%` },
          ]} />
          {report.attendance.denominator === 0 && <p className="mut">{t('rpNoValidAttendance')}</p>}
          {report.attendanceTrend.length > 0
            ? <div className="card"><h2>{t('rpAttendanceTrend')}</h2><Columns data={report.attendanceTrend.map((row) => ({ label: row.label, value: row.value ?? 0 }))} ariaLabel={t('rpAttendanceTrend')} unit="%" /></div>
            : <EmptyState icon="calendar" title={t('rpNoTrendTitle')}>{t('rpNoTrendHint')}</EmptyState>}
          <SimpleTable headers={headers(t).attendance} rows={attendanceRows} caption={t('rpAttendance')} emptyText={t('rpNoRows')} />
        </>
      )}

      {category === 'sessions' && (
        <>
          <MetricCards cards={[
            { label: t('rpTotalSessions'), value: report.sessions.total },
            { label: t('rpScheduledSessions'), value: report.sessions.scheduled },
            { label: t('rpCompletedSessions'), value: report.sessions.completed },
            { label: t('rpCancelledSessions'), value: report.sessions.cancelled },
            { label: t('rpExpectedAttendance'), value: report.sessions.expected },
            { label: t('rpActualAttendance'), value: report.sessions.actual },
          ]} />
          <div className="card"><h2>{t('rpSessionFormats')}</h2><BarList data={report.sessions.formatRows.map((row) => ({ label: row.label, value: row.total }))} ariaLabel={t('rpSessionFormats')} /></div>
          <SimpleTable headers={headers(t).sessions} rows={sessionRows} caption={t('rpCommunitySessionActivity')} emptyText={t('rpNoRows')} />
        </>
      )}

      {category === 'communities' && (
        <>
          <SimpleTable headers={headers(t).communities} rows={communityRows} caption={t('rpCommunities')} emptyText={t('rpNoRows')} />
        </>
      )}

      {category === 'mobilizers' && (
        <>
          <SimpleTable headers={headers(t).mobilizers} rows={mobilizerRows} caption={t('rpMobilizers')} emptyText={t('rpNoRows')} />
        </>
      )}

      {category === 'risk' && (
        <>
          <MetricCards cards={[
            { label: t('rpOpenFollowups'), value: report.riskFollowups.open },
            { label: t('rpOverdue'), value: report.riskFollowups.overdue },
            { label: t('rpSafetyConcerns'), value: report.riskFollowups.safetyConcerns },
          ]} />
          <SimpleTable headers={headers(t).risk} rows={riskRows} caption={t('rpRiskFollowups')} emptyText={t('rpNoRows')} />
        </>
      )}
    </div>
  );
}
