import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { EmptyState, Field, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { T } from '../../store/reducer.js';
import { enqueue } from '../../services/offlineQueue.js';
import { isSupabaseConfigured, supabase } from '../../services/supabase.js';
import { PROGRAMS } from '../../config/constants.js';

const VISIT_TOPICS = [
  { key: 'career', labelKey: 'inqTopicCareer' },
  { key: 'livelihood', labelKey: 'inqTopicLivelihood' },
  { key: 'docs', labelKey: 'inqTopicDocs' },
  { key: 'parents', labelKey: 'inqTopicParents' },
  { key: 'placement', labelKey: 'inqTopicPlacement' },
];

const STAGES = [
  { value: 'Not Met', labelKey: 'inqStageNotMet', cls: 'stage-not-met' },
  { value: 'Counseled', labelKey: 'inqStageCounseled', cls: 'stage-counseled' },
  { value: 'Interested', labelKey: 'inqStageInterested', cls: 'stage-interested' },
  { value: 'Enrolling', labelKey: 'inqStageEnrolling', cls: 'stage-enrolling' },
];

const BARRIERS = [
  { value: 'Parent Hesitation', labelKey: 'inqBarrierParent' },
  { value: 'Timing Clash', labelKey: 'inqBarrierTiming' },
  { value: 'Needs ID/Docs', labelKey: 'inqBarrierDocs' },
  { value: 'Currently Studying', labelKey: 'inqBarrierStudying' },
  { value: 'None', labelKey: 'inqBarrierNone' },
];

function WalkInYouthModal({ communities, defaultCommunity, onClose, onAdded }) {
  const { dispatch } = useStore();
  const { t, localizeCommunity, localizeText } = useT();
  const toast = useToast();
  const [f, setF] = useState({
    n: '',
    g: '',
    c: defaultCommunity || Object.keys(communities)[0] || '',
    p: PROGRAMS[1] || PROGRAMS[0],
    ph: '',
    lang: 'hi',
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = () => {
    if (!f.n.trim()) {
      toast(t('benEnterChildName'));
      return;
    }
    dispatch(T.ADD_BENEFICIARY, { ...f, n: f.n.trim(), rf: 'Field Outreach' });
    toast(t('inqWalkInAdded'));
    onAdded?.();
    onClose();
  };

  return (
    <Modal onClose={onClose} ariaLabel={t('inqAddWalkIn')}>
      <h2>{t('inqAddWalkIn')}</h2>
      <Field label={t('benChildFullName')}>
        <input value={f.n} onChange={set('n')} placeholder={t('authFullNamePlaceholder')} />
      </Field>
      <div className="row">
        <Field label={t('benCommunityReq')}>
          <select value={f.c} onChange={set('c')}>
            {Object.entries(communities).map(([k, c]) => (
              <option key={k} value={k}>{localizeCommunity(c.n)}</option>
            ))}
          </select>
        </Field>
        <Field label={t('benProgramReq')}>
          <select value={f.p} onChange={set('p')}>
            {PROGRAMS.map((p) => (
              <option key={p} value={p}>{localizeText(p)}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="row">
        <Field label={t('benGuardianName')}><input value={f.g} onChange={set('g')} /></Field>
        <Field label={t('benGuardianPhone')}><input inputMode="tel" value={f.ph} onChange={set('ph')} /></Field>
      </div>
      <Field label={t('benPreferredLang')}>
        <select value={f.lang} onChange={set('lang')}>
          <option value="hi">हिन्दी</option>
          <option value="mr">मराठी</option>
          <option value="en">English</option>
        </select>
      </Field>
      <div className="demo-confirm-actions">
        <button type="button" className="g" onClick={onClose}>{t('cancel')}</button>
        <button type="button" onClick={submit}><Icon name="checkCircle" /> {t('confirmAndSave')}</button>
      </div>
    </Modal>
  );
}

async function syncInquiryRemote(payload) {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('field_inquiries').upsert({
      beneficiary_id: payload.id,
      status: payload.status,
      topics: payload.topics,
      barrier: payload.barrier,
      note: payload.note,
      inquiry_date: payload.date,
    });
  } catch {
    // Local demo state and offline queue remain authoritative when remote table is absent
  }
}

export default function AttendancePage() {
  const { state, dispatch } = useStore();
  const { t, localizeName, localizeCommunity } = useT();
  const toast = useToast();
  const nav = useNavigate();
  const { beneficiaries: B, communities: C } = state;
  const [comm, setComm] = useState(Object.keys(C)[0]);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [visitTopics, setVisitTopics] = useState(() => ['career', 'livelihood']);
  const [expandedId, setExpandedId] = useState(null);
  const [drafts, setDrafts] = useState(() => ({}));
  const [walkInOpen, setWalkInOpen] = useState(false);

  const list = useMemo(() => B.filter((b) => b.c === comm && !b.d), [B, comm]);
  const commName = localizeCommunity(C[comm]?.n || '');

  const getStage = (b) => drafts[b.id]?.status ?? b.inqStatus ?? 'Not Met';
  const getTopics = (b) => drafts[b.id]?.topics ?? b.inqTopics ?? visitTopics;
  const getBarrier = (b) => drafts[b.id]?.barrier ?? b.inqBarrier ?? 'None';
  const getNote = (b) => drafts[b.id]?.note ?? b.note ?? '';

  const summary = useMemo(() => {
    let reached = 0;
    let interested = 0;
    let enrolling = 0;
    list.forEach((b) => {
      const stage = drafts[b.id]?.status ?? b.inqStatus ?? 'Not Met';
      if (stage !== 'Not Met') reached += 1;
      if (stage === 'Interested') interested += 1;
      if (stage === 'Enrolling') enrolling += 1;
    });
    return { reached, interested, enrolling };
  }, [list, drafts]);

  const toggleVisitTopic = (key) => {
    setVisitTopics((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const patchDraft = (id, patch) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || {}), ...patch },
    }));
  };

  const changeStage = (b, nextStage) => {
    patchDraft(b.id, { status: nextStage });
    const payload = {
      id: b.id,
      status: nextStage,
      topics: getTopics(b),
      barrier: getBarrier(b),
      note: drafts[b.id]?.note ?? '',
      date,
      moveToEnrollment: nextStage === 'Enrolling',
    };
    dispatch(T.SAVE_FIELD_INQUIRY, payload);
    if (!navigator.onLine) enqueue('field_inquiry', { comm, ...payload });
    syncInquiryRemote(payload);
  };

  const toggleChildTopic = (b, topicKey) => {
    const current = getTopics(b);
    const next = current.includes(topicKey)
      ? current.filter((x) => x !== topicKey)
      : [...current, topicKey];
    patchDraft(b.id, { topics: next });
  };

  const saveAndEnroll = async (b) => {
    const payload = {
      id: b.id,
      status: 'Enrolling',
      topics: getTopics(b),
      barrier: getBarrier(b),
      note: getNote(b),
      date,
      moveToEnrollment: true,
    };
    dispatch(T.SAVE_FIELD_INQUIRY, payload);
    if (!navigator.onLine) enqueue('field_inquiry', { comm, ...payload });
    await syncInquiryRemote(payload);
    patchDraft(b.id, { status: 'Enrolling' });
    setExpandedId(null);
    toast(t('inqMovedToEnrollment', { name: localizeName(b.n) }));
  };

  const readinessBadges = (b) => {
    const stage = getStage(b);
    const topics = getTopics(b);
    const barrier = getBarrier(b);
    const badges = [];
    if (stage !== 'Not Met') badges.push({ key: 'counseled', label: t('inqReadyCounseled'), cls: 'Low' });
    if ((stage === 'Interested' || stage === 'Enrolling') && (barrier === 'None' || topics.includes('parents'))) {
      badges.push({ key: 'parents', label: t('inqReadyParents'), cls: 'Medium' });
    }
    if (stage === 'Enrolling' || topics.includes('docs')) {
      badges.push({ key: 'docs', label: t('inqReadyDocs'), cls: 'Active' });
    }
    return badges;
  };

  return (
    <>
      <ScreenHeader id="attendance" title={t('actInquiry')} />
      <p className="mut">{t('attInquirySub')}</p>

      <div className="card">
        <div className="row">
          <div>
            <label htmlFor="att-comm">{t('attCommunityPocket')}</label>
            <select
              id="att-comm"
              value={comm}
              onChange={(e) => { setComm(e.target.value); setExpandedId(null); }}
            >
              {Object.entries(C).map(([k, c]) => (
                <option key={k} value={k}>{localizeCommunity(c.n)}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="att-date">{t('attSessionDate')}</label>
            <input id="att-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <label style={{ display: 'block', marginBottom: 6 }}>{t('inqVisitFocus')}</label>
          <div className="inq-chip-bar" role="group" aria-label={t('inqVisitFocus')}>
            {VISIT_TOPICS.map((topic) => {
              const active = visitTopics.includes(topic.key);
              return (
                <button
                  key={topic.key}
                  type="button"
                  aria-pressed={active}
                  className={`inq-chip ${active ? 'on' : ''}`}
                  onClick={() => toggleVisitTopic(topic.key)}
                >
                  {t(topic.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="inq-summary-bar">
          <div className="inq-summary-pills">
            <span className="pill inq-pill-reached">{t('inqReachedToday')}: <b>{summary.reached}</b></span>
            <span className="pill inq-pill-interested">{t('inqInterestedCount')}: <b>{summary.interested}</b></span>
            <span className="pill inq-pill-enrolling">{t('inqReadyToEnroll')}: <b>{summary.enrolling}</b></span>
          </div>
          <button type="button" onClick={() => setWalkInOpen(true)}>
            <Icon name="plus" /> {t('inqAddWalkIn')}
          </button>
        </div>

        {list.length ? (
          <div className="inq-list">
            {list.map((b) => {
              const stage = getStage(b);
              const isExpanded = expandedId === b.id;
              const topics = getTopics(b);
              const barrier = getBarrier(b);
              const badges = readinessBadges(b);

              return (
                <div key={b.id} className={`inq-card ${isExpanded ? 'expanded' : ''}`}>
                  <div className="inq-card-top">
                    <button
                      type="button"
                      className="inq-card-toggle"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedId(isExpanded ? null : b.id)}
                    >
                      <span className="att-name">{localizeName(b.n)}</span>
                      <div className="inq-readiness-row">
                        {badges.length > 0 ? badges.map((badge) => (
                          <span key={badge.key} className={`badge ${badge.cls}`}>{badge.label}</span>
                        )) : (
                          <span className="mut" style={{ fontSize: 12 }}>{t('inqTapToLog')}</span>
                        )}
                      </div>
                    </button>

                    <div className="inq-stage-group" role="group" aria-label={t('inqEngagementStage')}>
                      {STAGES.map((st) => (
                        <button
                          key={st.value}
                          type="button"
                          className={`inq-stage-pill ${st.cls} ${stage === st.value ? 'on' : ''}`}
                          aria-pressed={stage === st.value}
                          onClick={() => changeStage(b, st.value)}
                        >
                          {t(st.labelKey)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="inq-drawer">
                      <div>
                        <b className="inq-drawer-label">{t('inqTopicsDiscussed')}</b>
                        <div className="inq-topics-grid">
                          {VISIT_TOPICS.map((topic) => (
                            <label key={topic.key} className="inq-topic-check">
                              <input
                                type="checkbox"
                                checked={topics.includes(topic.key)}
                                onChange={() => toggleChildTopic(b, topic.key)}
                              />
                              <span>{t(topic.labelKey)}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div>
                        <b className="inq-drawer-label">{t('inqBarrierLabel')}</b>
                        <div className="inq-chip-bar">
                          {BARRIERS.map((bar) => (
                            <button
                              key={bar.value}
                              type="button"
                              className={`inq-chip sm ${barrier === bar.value ? 'on' : ''}`}
                              aria-pressed={barrier === bar.value}
                              onClick={() => patchDraft(b.id, { barrier: bar.value })}
                            >
                              {t(bar.labelKey)}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="inq-drawer-footer">
                        <input
                          type="text"
                          value={getNote(b)}
                          onChange={(e) => patchDraft(b.id, { note: e.target.value })}
                          placeholder={t('attInquiryPlaceholder')}
                          aria-label={`${t('attInquiryNoteLabel')}: ${localizeName(b.n)}`}
                        />
                        <button type="button" onClick={() => saveAndEnroll(b)}>
                          <Icon name="checkCircle" /> {t('inqSaveMoveEnrollment')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState icon="users" title={t('attNoActive', { comm: commName })}>{t('attNoActiveSub')}</EmptyState>
        )}
      </div>

      <button type="button" className="g" onClick={() => nav('/people')}><Icon name="users" /> {t('navPeople')}</button>

      {walkInOpen && (
        <WalkInYouthModal
          communities={C}
          defaultCommunity={comm}
          onClose={() => setWalkInOpen(false)}
        />
      )}
    </>
  );
}
