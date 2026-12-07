import { useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState, Field, Modal } from '../../components/ui/Kit.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { T } from '../../store/reducer.js';

const CATEGORIES = ['attendance', 'guardian_contact', 'feedback_resolution', 'followup_intervention', 'community_intervention', 'mobilizer_workload'];
const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];
const STATUSES = ['New', 'Reviewed', 'Accepted', 'Dismissed', 'Completed'];
const PRIORITY_ORDER = { Critical: 0, High: 1, Medium: 2, Low: 3 };
const OUTCOME_KEY = { 'Met guardian': 'teamResultGuardian', 'Met child': 'teamResultChild', 'Phone answered': 'teamResultPhone', 'Not home': 'teamResultNotHome', 'No answer': 'teamResultNoAnswer' };
const FOLLOWUP_STATUS_KEY = { Overdue: 'overdue', Pending: 'pending', 'Due today': 'dueToday', Rescheduled: 'rescheduled', Completed: 'completed' };
const EMPTY_RECOMMENDATIONS = [];
const INITIAL_RECOMMENDATIONS = 8;
const localeFor = (lang) => ({ hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN');
const formatDate = (timestamp, lang) => Number.isFinite(timestamp)
  ? new Date(timestamp).toLocaleDateString(localeFor(lang), { day: 'numeric', month: 'short', year: 'numeric' })
  : null;
const formatDateTime = (timestamp, lang) => Number.isFinite(timestamp)
  ? new Date(timestamp).toLocaleString(localeFor(lang), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  : null;

function relatedName(state, recommendation, t) {
  if (recommendation.beneficiaryId != null) return state.beneficiaries?.find((item) => item.id === recommendation.beneficiaryId)?.n || t('recUnknownRelated');
  if (recommendation.communityId != null) return state.communities?.[recommendation.communityId]?.n || t('recUnknownRelated');
  if (recommendation.mobilizerId != null) return state.mobilizers?.find((item) => item.i === recommendation.mobilizerId)?.n || t('recUnknownRelated');
  return t('recUnknownRelated');
}

function evidenceSourceAvailable(state, evidence) {
  if (!evidence || evidence.id == null) return false;
  const records = {
    attendance: state.attendanceRecords,
    visit: state.visits,
    feedback: state.feedback,
    followup: state.followups,
    assignment: state.mobilizerAssignments,
    beneficiary: state.beneficiaries,
  }[evidence.type];
  if (!Array.isArray(records)) return false;
  const idKey = { attendance: 'rid', visit: 'vid', feedback: 'fid', followup: 'id', assignment: 'id', beneficiary: 'id' }[evidence.type];
  return records.some((record) => record?.[idKey] === evidence.id);
}

function evidenceText(state, evidence, t, lang) {
  if (evidence.id == null) return t('recEvidenceReferenceUnavailable');
  const date = formatDate(evidence.timestamp, lang) || t('recDateUnavailable');
  if (evidence.type === 'attendance') {
    return t('recEvidence_attendance', { id: evidence.id, date, status: t(evidence.present ? 'present' : 'absent') });
  }
  if (evidence.type === 'visit') {
    return t('recEvidence_visit', { id: evidence.id, date, outcome: t(OUTCOME_KEY[evidence.outcome] || 'teamResultOther') });
  }
  if (evidence.type === 'feedback') {
    return t('recEvidence_feedback', { id: evidence.id, date, category: t(`fbCat_${evidence.category}`), status: t('recEvidenceStatus_open') });
  }
  if (evidence.type === 'followup') {
    return t('recEvidence_followup', {
      id: evidence.id,
      date: formatDate(evidence.due, lang) || t('recDateUnavailable'),
      reason: t(`fuReason_${evidence.reason}`),
      status: t(`recEvidenceStatus_${FOLLOWUP_STATUS_KEY[evidence.status] || 'pending'}`),
      beneficiary: state.beneficiaries?.find((item) => item.id === evidence.beneficiaryId)?.n || t('recUnknownRelated'),
      mobilizer: state.mobilizers?.find((item) => item.i === evidence.mobilizerId)?.n || t('recUnknownRelated'),
    });
  }
  if (evidence.type === 'assignment') {
    const community = state.communities?.[evidence.communityId]?.n || t('recUnknownRelated');
    const mobilizer = state.mobilizers?.find((item) => item.i === evidence.mobilizerId)?.n || t('recUnknownRelated');
    return t('recEvidence_assignment', { id: evidence.id, community, mobilizer, date: formatDate(evidence.timestamp, lang) || t('recDateUnavailable') });
  }
  return t('recEvidence_beneficiary', { id: evidence.id });
}

function EvidenceDialog({ state, recommendation, t, lang, onClose }) {
  const evidence = Array.isArray(recommendation.evidence)
    ? recommendation.evidence.filter((item) => item && typeof item === 'object')
    : [];
  const messageParams = recommendation.messageParams || {};
  return (
    <Modal onClose={onClose} ariaLabel={t('recEvidenceTitle')}>
      <div className="intelligence-detail-head">
        <div>
          <h2>{t(recommendation.titleKey)}</h2>
          <p className="mut">{relatedName(state, recommendation, t)}</p>
        </div>
        <button className="g sm" onClick={onClose}>{t('close')}</button>
      </div>
      <p>{t(recommendation.explanationKey, { ...messageParams, category: messageParams.category ? t(`fbCat_${messageParams.category}`) : '' })}</p>
      <div className="intelligence-evidence-list">
        {evidence.length
          ? evidence.map((item) => <div className="intelligence-evidence-row" key={`${item.type}:${item.id}`}>
            {evidenceText(state, item, t, lang)}
            {!evidenceSourceAvailable(state, item) && <p className="mut">{t('recSourceUnavailable')}</p>}
          </div>)
          : <p className="mut">{t('recEvidenceUnavailable')}</p>}
      </div>
      <p className="mut">{t('recSuggestedAction')}: {t(recommendation.suggestedActionKey)}</p>
      {recommendation.supersedes && <p className="mut">{t('recSupersedes', { id: recommendation.supersedes })}</p>}
    </Modal>
  );
}

function HistoryDialog({ recommendation, t, lang, onClose }) {
  const history = Array.isArray(recommendation.reviewHistory) ? recommendation.reviewHistory : [];
  return (
    <Modal onClose={onClose} ariaLabel={t('recReviewHistory')}>
      <div className="intelligence-detail-head">
        <h2>{t('recReviewHistory')}</h2>
        <button className="g sm" onClick={onClose}>{t('close')}</button>
      </div>
      {!history.length
        ? <p className="mut">{t('recNoHistory')}</p>
        : <ol className="recommendation-history">
          {history.map((entry, index) => <li key={`${entry.ts}-${index}`}>
            <b>{t(`recAction_${entry.action}`)}</b>
            <span>{t(`recStatus_${entry.previousStatus}`)} → {t(`recStatus_${entry.newStatus}`)}</span>
            <time dateTime={Number.isFinite(entry.ts) ? new Date(entry.ts).toISOString() : undefined}>
              {formatDateTime(entry.ts, lang) || t('recDateUnavailable')}
            </time>
            {entry.reason && <p>{entry.reason}</p>}
          </li>)}
        </ol>}
    </Modal>
  );
}

export default function RecommendationSection() {
  const { state, dispatch } = useStore();
  const { t, lang } = useT();
  const generatedOnMount = useRef(false);
  const [priorityFilter, setPriorityFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [evidenceId, setEvidenceId] = useState(null);
  const [historyId, setHistoryId] = useState(null);
  const [dismissId, setDismissId] = useState(null);
  const [dismissReason, setDismissReason] = useState('');

  useEffect(() => {
    if (generatedOnMount.current) return;
    generatedOnMount.current = true;
    dispatch(T.GENERATE_RECOMMENDATIONS, {});
  }, [dispatch]);

  const recommendations = state.recommendations || EMPTY_RECOMMENDATIONS;
  const visible = useMemo(() => recommendations
    .filter((item) => (!priorityFilter || item.priority === priorityFilter)
      && (!categoryFilter || item.category === categoryFilter)
      && (!statusFilter || item.status === statusFilter))
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || b.createdAt - a.createdAt || String(a.id ?? '').localeCompare(String(b.id ?? ''))),
  [recommendations, priorityFilter, categoryFilter, statusFilter]);
  const displayed = showAll ? visible : visible.slice(0, INITIAL_RECOMMENDATIONS);
  const selectedEvidence = evidenceId == null ? null : recommendations.find((item) => item.id === evidenceId);
  const selectedHistory = historyId == null ? null : recommendations.find((item) => item.id === historyId);
  const dismissal = dismissId == null ? null : recommendations.find((item) => item.id === dismissId);
  const freshCount = recommendations.filter((item) => item.status === 'New').length;
  const urgentCount = recommendations.filter((item) => ['High', 'Critical'].includes(item.priority) && !['Dismissed', 'Completed'].includes(item.status)).length;

  const act = (type, recommendation) => dispatch(type, { id: recommendation.id });
  const dismiss = () => {
    if (!dismissal || !dismissReason.trim()) return;
    dispatch(T.DISMISS_RECOMMENDATION, { id: dismissal.id, reason: dismissReason });
    setDismissId(null);
    setDismissReason('');
  };

  return (
    <section className="card recommendation-section">
      <div className="recommendation-heading">
        <div>
          <h2>{t('recSection')}</h2>
          <p className="mut">{t('recCounts', { fresh: freshCount, urgent: urgentCount })}</p>
          <p className="mut">{t('recAcceptanceNote')}</p>
        </div>
      </div>
      <div className="intelligence-filters recommendation-filters">
        <Field label={t('recFilterPriority')}>
          <select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)} aria-label={t('recFilterPriority')}>
            <option value="">{t('recAllPriorities')}</option>
            {PRIORITIES.map((priority) => <option key={priority} value={priority}>{t(`recPriority_${priority}`)}</option>)}
          </select>
        </Field>
        <Field label={t('recFilterCategory')}>
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} aria-label={t('recFilterCategory')}>
            <option value="">{t('recAllCategories')}</option>
            {CATEGORIES.map((category) => <option key={category} value={category}>{t(`recCategory_${category}`)}</option>)}
          </select>
        </Field>
        <Field label={t('recFilterStatus')}>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label={t('recFilterStatus')}>
            <option value="">{t('recAllStatuses')}</option>
            {STATUSES.map((status) => <option key={status} value={status}>{t(`recStatus_${status}`)}</option>)}
          </select>
        </Field>
      </div>
      {!visible.length
        ? <EmptyState icon="sparkles" title={recommendations.length ? t('recNoFilterMatches') : t('recEmpty')} />
        : <div className="recommendation-list">
          {displayed.map((item) => {
            const needsReview = ['New', 'Reviewed'].includes(item.status);
            return <article className="recommendation-card" key={item.id} data-testid="recommendation-card" data-recommendation-id={item.id} data-category={item.category} data-status={item.status}>
              <div className="recommendation-card-head">
                <div>
                  <h3>{t(item.titleKey)}</h3>
                  <p className="mut">{t('recRelatedTo')}: {relatedName(state, item, t)}</p>
                </div>
                <div className="recommendation-badges">
                  <span className={`recommendation-priority ${item.priority.toLowerCase()}`}>{t(`recPriority_${item.priority}`)}</span>
                  <span className="recommendation-status">{t(`recStatus_${item.status}`)}</span>
                </div>
              </div>
              <span className="recommendation-category">{t(`recCategory_${item.category}`)}</span>
              <p>{t(item.explanationKey, { ...item.messageParams, category: item.messageParams.category ? t(`fbCat_${item.messageParams.category}`) : '' })}</p>
              <div className="recommendation-actions">
                <button className="g sm" onClick={() => setEvidenceId(item.id)}>{t('recViewEvidence')}</button>
                <button className="g sm" onClick={() => setHistoryId(item.id)}>{t('recViewHistory')}</button>
                {item.status === 'New' && <button className="g sm" onClick={() => act(T.MARK_RECOMMENDATION_REVIEWED, item)}>{t('recMarkReviewed')}</button>}
                {item.status === 'Reviewed' && <button className="p sm" onClick={() => act(T.ACCEPT_RECOMMENDATION, item)}>{t('recAccept')}</button>}
                {needsReview && <button className="danger sm" onClick={() => { setDismissId(item.id); setDismissReason(''); }}>{t('recDismiss')}</button>}
                {item.status === 'Accepted' && <button className="p sm" onClick={() => act(T.COMPLETE_RECOMMENDATION, item)}>{t('recComplete')}</button>}
              </div>
            </article>;
          })}
        </div>}
      {visible.length > INITIAL_RECOMMENDATIONS && <div className="recommendation-list-controls">
        <span className="mut">{t('recShowing', { shown: displayed.length, total: visible.length })}</span>
        <button className="g sm" onClick={() => setShowAll((value) => !value)}>{t(showAll ? 'recShowLess' : 'recShowAll', { count: visible.length })}</button>
      </div>}
      {selectedEvidence && <EvidenceDialog state={state} recommendation={selectedEvidence} t={t} lang={lang} onClose={() => setEvidenceId(null)} />}
      {selectedHistory && <HistoryDialog recommendation={selectedHistory} t={t} lang={lang} onClose={() => setHistoryId(null)} />}
      {dismissal && <Modal onClose={() => setDismissId(null)} ariaLabel={t('recDismissReason')}>
        <h2>{t('recDismissReason')}</h2>
        <Field label={t('recDismissReasonLabel')}>
          <textarea value={dismissReason} onChange={(event) => setDismissReason(event.target.value)} aria-label={t('recDismissReasonLabel')} />
        </Field>
        <p className="mut">{t('recDismissReasonHint')}</p>
        <div className="recommendation-actions">
          <button className="g" onClick={() => setDismissId(null)}>{t('cancel')}</button>
          <button className="danger-btn" disabled={!dismissReason.trim()} onClick={dismiss}>{t('recDismiss')}</button>
        </div>
      </Modal>}
    </section>
  );
}
