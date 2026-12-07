import { Modal } from '../../components/ui/Kit.jsx';

const TYPE_KEYS = {
  attendance: 'opRecord_attendance',
  feedback: 'opRecord_feedback',
  followup: 'opRecord_followup',
  visit: 'opRecord_visit',
  assignment: 'opRecord_assignment',
  beneficiary: 'opRecord_beneficiary',
};
const OUTCOME_KEYS = {
  'Met guardian': 'teamResultGuardian',
  'Met child': 'teamResultChild',
  'Phone answered': 'teamResultPhone',
  'Not home': 'teamResultNotHome',
  'No answer': 'teamResultNoAnswer',
};
const STATUS_KEYS = { Overdue: 'overdue', Pending: 'pending', 'Due today': 'dueToday', Rescheduled: 'rescheduled', Completed: 'completed' };
const localeFor = (lang) => ({ hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN');
const formatDate = (timestamp, lang) => Number.isFinite(timestamp)
  ? new Date(timestamp).toLocaleDateString(localeFor(lang), { day: 'numeric', month: 'short', year: 'numeric' })
  : null;

function relatedNames(state, item, t) {
  const beneficiary = item.beneficiaryName
    || state.beneficiaries?.find((record) => record.id === item.beneficiaryId)?.n;
  const community = item.communityId == null ? null : state.communities?.[item.communityId]?.n;
  const mobilizer = item.mobilizerId == null ? null : state.mobilizers?.find((record) => record.i === item.mobilizerId)?.n;
  return [
    beneficiary && t('opRelatedBeneficiary', { name: beneficiary }),
    community && t('opRelatedCommunity', { name: community }),
    mobilizer && t('opRelatedMobilizer', { name: mobilizer }),
  ].filter(Boolean);
}

function recordDetails(item, t) {
  const details = [];
  if (item.sessionId) details.push(t('opEvidenceSession', { id: item.sessionId }));
  if (item.present != null) details.push(t(item.present ? 'present' : 'absent'));
  if (item.category) details.push(t(`fbCat_${item.category}`));
  if (item.reason) details.push(t(`fuReason_${item.reason}`));
  if (item.outcome) details.push(t(OUTCOME_KEYS[item.outcome] || 'teamResultOther'));
  if (item.status) details.push(t(`recEvidenceStatus_${STATUS_KEYS[item.status] || 'pending'}`));
  if (item.daysOpen != null) details.push(t('opEvidenceDaysOpen', { days: item.daysOpen }));
  if (item.daysOverdue > 0) details.push(t('opEvidenceDaysOverdue', { days: item.daysOverdue }));
  if (item.periodKey) details.push(t(`opPeriod_${item.periodKey}`));
  return details;
}

export default function OperationalEvidenceDialog({ state, title, sections, t, lang, onClose }) {
  return (
    <Modal onClose={onClose} ariaLabel={title}>
      <div className="intelligence-detail-head">
        <h2>{title}</h2>
        <button className="g sm" onClick={onClose}>{t('close')}</button>
      </div>
      {sections.map((section) => (
        <section className="intelligence-detail-section" key={section.key}>
          <h3>{t(section.titleKey)}</h3>
          {section.summaryKey && <p>{t(section.summaryKey, section.params || {})}</p>}
          {section.additionalSummaryKey && <p>{t(section.additionalSummaryKey, section.additionalParams || {})}</p>}
          {section.periodTextKey && <p className="mut">{t(section.periodTextKey, section.periodParams || {})}</p>}
          {section.items?.length
            ? <div className="intelligence-evidence-list">
              {section.items.map((item, index) => {
                const date = formatDate(item.type === 'followup' ? item.due : item.timestamp, lang);
                const details = recordDetails(item, t);
                return <article className="intelligence-evidence-row operational-evidence-row" key={`${item.type}:${item.id}:${item.periodKey || ''}:${index}`}>
                  <b>{t(TYPE_KEYS[item.type] || 'opRecord_unknown')} {item.id == null ? t('opIdUnavailable') : `· ${item.id}`}</b>
                  <span>{date ? t('opEvidenceDate', { date }) : t('intelDateUnavailable')}</span>
                  {relatedNames(state, item, t).map((name) => <span key={name}>{name}</span>)}
                  {details.length > 0 && <span>{details.join(' · ')}</span>}
                  <span>{t(`opSupport_${item.supportCode || 'source_record'}`)}</span>
                </article>;
              })}
            </div>
            : !section.warningKeys?.length && <p className="mut">{t('opEvidenceUnavailable')}</p>}
          {section.warningKeys?.map((warning) => <p className="mut" key={warning}>{t(`opWarning_${warning}`)}</p>)}
        </section>
      ))}
    </Modal>
  );
}
