import { useMemo, useState } from 'react';
import { EmptyState, Field, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { T } from '../../store/reducer.js';
import { aiText } from '../../services/aiClient.js';
import {
  COMMUNICATION_CATEGORIES,
  COMMUNICATION_CHANNELS,
  COMMUNICATION_LANGUAGES,
  COMMUNICATION_STATUSES,
  buildCommunicationAIPrompt,
  generateCommunicationDraft,
} from '../../domain/communicationDrafts.js';

const categoryKey = (category) => `comCategory_${category}`;
const statusKey = (status) => `comStatus_${status}`;

function DraftModal({ draft, onClose }) {
  const { state, dispatch } = useStore();
  const { t } = useT();
  const toast = useToast();
  const liveDraft = (state.communications || []).find((item) => item.id === draft.id) || draft;
  const [text, setText] = useState(liveDraft.text);
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const saveEdit = () => {
    if (!text.trim()) return;
    dispatch(T.UPDATE_COMMUNICATION_DRAFT, { id: liveDraft.id, text: text.trim(), sources: liveDraft.sources });
    toast(t('comDraftEdited'));
  };
  const reviewed = () => {
    dispatch(T.REVIEW_COMMUNICATION_DRAFT, { id: liveDraft.id });
    toast(t('comDraftReviewed'));
  };
  const approved = () => {
    dispatch(T.APPROVE_COMMUNICATION_DRAFT, { id: liveDraft.id });
    toast(t('comDraftApproved'));
    setConfirmApprove(false);
    onClose();
  };
  const archived = () => {
    dispatch(T.ARCHIVE_COMMUNICATION_DRAFT, { id: liveDraft.id });
    toast(t('comDraftArchived'));
    setConfirmArchive(false);
    onClose();
  };

  const sourceText = (source) => {
    const [type, id] = String(source).split(':');
    if (type === 'beneficiary') {
      const beneficiary = state.beneficiaries.find((item) => String(item.id) === id);
      return beneficiary ? `${t('comSourceBeneficiary')}: ${beneficiary.n}` : `${t('comSourceBeneficiary')}: ${id}`;
    }
    if (type === 'followup') return `${t('comSourceFollowup')}: ${id}`;
    if (type === 'session') return `${t('comSourceSession')}: ${id}`;
    if (type === 'feedback') return `${t('comSourceFeedback')}: ${id}`;
    return source;
  };

  return (
    <Modal onClose={onClose} ariaLabel={t('comDraftDetails')}>
      <div className="comms-detail-head">
        <div>
          <span className={`comms-status ${liveDraft.status.toLowerCase()}`}>{t(statusKey(liveDraft.status))}</span>
          <h2>{liveDraft.id}</h2>
        </div>
        <button type="button" className="g sm" onClick={onClose}>{t('close')}</button>
      </div>
      <p className="mut">{t(categoryKey(liveDraft.category))} · {liveDraft.language.toUpperCase()} · {liveDraft.channel} · {liveDraft.generation === 'ai' ? t('comGeneratedByAI') : t('comGeneratedByTemplate')}</p>
      <Field label={t('comDraftText')}>
        <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={2000} />
      </Field>
      <p className="mut">{text.length}/2000</p>
      {(liveDraft.sources || []).length > 0 && (
        <div className="comms-source-list">
          <b>{t('comSourceRecords')}</b>
          {(liveDraft.sources || []).map((source) => <span key={source}>{sourceText(source)}</span>)}
        </div>
      )}
      {liveDraft.history?.length > 0 && (
        <div className="comms-history">
          <b>{t('comHistory')}</b>
          {[...(liveDraft.history || [])].reverse().map((entry, index) => (
            <p key={`${entry.action}-${entry.ts}-${index}`}>
              {t(`comHistory_${entry.action}`)} · {new Date(entry.ts).toLocaleString()}
            </p>
          ))}
        </div>
      )}
      {confirmApprove && (
        <div className="comms-confirm" role="alert">
          <b>{t('comApproveConfirmTitle')}</b>
          <p>{t('comApproveConfirmText')}</p>
          <div className="demo-confirm-actions">
            <button type="button" className="g" onClick={() => setConfirmApprove(false)}>{t('cancel')}</button>
            <button type="button" onClick={approved}>{t('comApproveDraft')}</button>
          </div>
        </div>
      )}
      {confirmArchive && (
        <div className="comms-confirm" role="alert">
          <b>{t('comArchiveConfirmTitle')}</b>
          <p>{t('comArchiveConfirmText')}</p>
          <div className="demo-confirm-actions">
            <button type="button" className="g" onClick={() => setConfirmArchive(false)}>{t('cancel')}</button>
            <button type="button" className="danger-btn" onClick={archived}>{t('comArchiveDraft')}</button>
          </div>
        </div>
      )}
      {!confirmApprove && !confirmArchive && (
        <div className="demo-confirm-actions">
          {liveDraft.status !== 'Approved' && liveDraft.status !== 'Archived' && (
            <button type="button" className="g" onClick={saveEdit}>{t('comSaveEdit')}</button>
          )}
          {liveDraft.status === 'Draft' && <button type="button" className="g" onClick={reviewed}>{t('comMarkReviewed')}</button>}
          {liveDraft.status === 'Reviewed' && <button type="button" onClick={() => setConfirmApprove(true)}>{t('comApproveDraft')}</button>}
          {liveDraft.status !== 'Archived' && <button type="button" className="danger-btn" onClick={() => setConfirmArchive(true)}>{t('comArchiveDraft')}</button>}
        </div>
      )}
    </Modal>
  );
}

export default function CommsPage() {
  const { state, dispatch } = useStore();
  const { t } = useT();
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedDraft, setSelectedDraft] = useState(null);
  const [creating, setCreating] = useState(false);

  const [category, setCategory] = useState(COMMUNICATION_CATEGORIES[0]);
  const [language, setLanguage] = useState('en');
  const [channel, setChannel] = useState('SMS');
  const [instructions, setInstructions] = useState('');
  const [sourceType, setSourceType] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [preview, setPreview] = useState('');
  const [generation, setGeneration] = useState('template');
  const [generating, setGenerating] = useState(false);
  const [errors, setErrors] = useState([]);

  const drafts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (state.communications || [])
      .filter((draft) => !statusFilter || draft.status === statusFilter)
      .filter((draft) => !categoryFilter || draft.category === categoryFilter)
      .filter((draft) => !query || `${draft.id} ${draft.text} ${draft.category}`.toLowerCase().includes(query))
      .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  }, [state.communications, statusFilter, categoryFilter, search]);

  const sourceOptions = useMemo(() => {
    if (sourceType === 'beneficiary') return (state.beneficiaries || []).map((item) => ({ id: String(item.id), label: item.n }));
    if (sourceType === 'followup') return (state.followups || []).map((item) => ({ id: String(item.id), label: `${item.id} · ${item.reason}` }));
    if (sourceType === 'session') return (state.sessions || []).map((item) => ({ id: String(item.sid), label: `${item.sid} · ${item.title || item.f}` }));
    if (sourceType === 'feedback') return (state.feedback || []).map((item) => ({ id: String(item.fid), label: `${item.fid} · ${item.cat || item.t}` }));
    return [];
  }, [state, sourceType]);

  const resetCreate = () => {
    setCategory(COMMUNICATION_CATEGORIES[0]);
    setLanguage('en');
    setChannel('SMS');
    setInstructions('');
    setSourceType('');
    setSourceId('');
    setPreview('');
    setGeneration('template');
    setErrors([]);
  };
  const openCreate = () => {
    resetCreate();
    setCreating(true);
  };
  const generate = async () => {
    setErrors([]);
    if (!sourceType || !sourceId) {
      setErrors(['source']);
      return;
    }
    const payload = {
      category,
      language,
      channel,
      instructions,
      sources: [`${sourceType}:${sourceId}`],
      text: '',
    };
    const local = generateCommunicationDraft(state, payload);
    if (!local.ok) {
      setErrors(local.errors);
      return;
    }
    setGenerating(true);
    let aiTextValue = null;
    try {
      aiTextValue = await aiText(buildCommunicationAIPrompt(state, payload));
    } catch {
      aiTextValue = null;
    } finally {
      setGenerating(false);
    }
    const generated = generateCommunicationDraft(state, payload, aiTextValue);
    setPreview(generated.draft.text);
    setGeneration(generated.draft.generation);
  };
  const saveDraft = () => {
    if (!preview.trim()) {
      setErrors(['preview']);
      return;
    }
    dispatch(T.CREATE_COMMUNICATION_DRAFT, {
      category,
      language,
      channel,
      instructions,
      sources: sourceType && sourceId ? [`${sourceType}:${sourceId}`] : [],
      text: preview,
      generation,
    });
    toast(t('comDraftSaved'));
    setCreating(false);
  };

  const overview = {
    total: (state.communications || []).length,
    draft: (state.communications || []).filter((draft) => draft.status === 'Draft').length,
    reviewed: (state.communications || []).filter((draft) => draft.status === 'Reviewed').length,
    approved: (state.communications || []).filter((draft) => draft.status === 'Approved').length,
  };

  return (
    <>
      <ScreenHeader id="messages" title={t('navComms')} />
      <div className="status-banner demo-banner" data-testid="comms-demo-indicator">
        <div className="demo-copy"><b>{t('comSyntheticLabel')}</b><span>{t('comSyntheticNotice')}</span></div>
      </div>
      <div className="grid comms-overview">
        <div className="card"><b>{overview.total}</b><span>{t('comTotalDrafts')}</span></div>
        <div className="card"><b>{overview.draft}</b><span>{t('comStatus_Draft')}</span></div>
        <div className="card"><b>{overview.reviewed}</b><span>{t('comStatus_Reviewed')}</span></div>
        <div className="card"><b>{overview.approved}</b><span>{t('comStatus_Approved')}</span></div>
      </div>
      <section className="card comms-toolbar">
        <div className="comms-toolbar-head">
          <h2>{t('comDraftList')}</h2>
          <button type="button" onClick={openCreate}>{t('comCreateDraft')}</button>
        </div>
        <div className="row">
          <Field label={t('comSearch')}>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label={t('comSearch')} />
          </Field>
          <Field label={t('comStatusFilter')}>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">{t('comAllStatuses')}</option>
              {COMMUNICATION_STATUSES.map((status) => <option key={status} value={status}>{t(statusKey(status))}</option>)}
            </select>
          </Field>
          <Field label={t('comCategoryFilter')}>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
              <option value="">{t('comAllCategories')}</option>
              {COMMUNICATION_CATEGORIES.map((item) => <option key={item} value={item}>{t(categoryKey(item))}</option>)}
            </select>
          </Field>
        </div>
      </section>
      {drafts.length === 0 ? (
        <EmptyState icon="chat" title={t('comNoDrafts')}>{t('comNoDraftsHint')}</EmptyState>
      ) : (
        <div className="comms-draft-list">
          {drafts.map((draft) => (
            <article className="card comms-draft-card" key={draft.id}>
              <button type="button" onClick={() => setSelectedDraft(draft)}>
                <div className="comms-draft-head">
                  <div>
                    <span className={`comms-status ${draft.status.toLowerCase()}`}>{t(statusKey(draft.status))}</span>
                    <h2>{draft.id}</h2>
                  </div>
                  <span className="comms-generation">{draft.generation === 'ai' ? t('comGeneratedByAI') : t('comGeneratedByTemplate')}</span>
                </div>
                <p>{t(categoryKey(draft.category))} · {draft.language.toUpperCase()} · {draft.channel}</p>
                <p className="comms-draft-preview">{draft.text}</p>
              </button>
            </article>
          ))}
        </div>
      )}
      {creating && (
        <Modal onClose={() => setCreating(false)} ariaLabel={t('comCreateDraft')}>
          <h2>{t('comCreateDraft')}</h2>
          {errors.length > 0 && <div className="status-banner offline-banner" role="alert">{t('comFormErrors')}</div>}
          <Field label={t('comPurpose')}>
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              {COMMUNICATION_CATEGORIES.map((item) => <option key={item} value={item}>{t(categoryKey(item))}</option>)}
            </select>
          </Field>
          <div className="row">
            <Field label={t('comLanguage')}>
              <select value={language} onChange={(event) => setLanguage(event.target.value)}>
                {COMMUNICATION_LANGUAGES.map((item) => <option key={item} value={item}>{item.toUpperCase()}</option>)}
              </select>
            </Field>
            <Field label={t('comChannel')}>
              <select value={channel} onChange={(event) => setChannel(event.target.value)}>
                {COMMUNICATION_CHANNELS.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
          </div>
          <div className="row">
            <Field label={t('comSourceType')}>
              <select value={sourceType} onChange={(event) => { setSourceType(event.target.value); setSourceId(''); }}>
                <option value="">—</option>
                <option value="beneficiary">{t('comSourceBeneficiary')}</option>
                <option value="followup">{t('comSourceFollowup')}</option>
                <option value="session">{t('comSourceSession')}</option>
                <option value="feedback">{t('comSourceFeedback')}</option>
              </select>
            </Field>
            <Field label={t('comSourceRecord')}>
              <select value={sourceId} onChange={(event) => setSourceId(event.target.value)} disabled={!sourceOptions.length}>
                <option value="">—</option>
                {sourceOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </Field>
          </div>
          <Field label={t('comInstructions')}>
            <textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} maxLength={500} />
          </Field>
          <button type="button" onClick={generate} disabled={generating}>{generating ? t('comGenerating') : t('comGenerateDraft')}</button>
          {preview && (
            <section className="comms-preview" aria-label={t('comPreview')}>
              <h3>{t('comPreview')}</h3>
              <p>{preview}</p>
              <p className="mut">{generation === 'ai' ? t('comAIReviewWarning') : t('comTemplateFallbackNotice')}</p>
              <p className="mut">{preview.length} {t('comCharacters')}</p>
            </section>
          )}
          <div className="demo-confirm-actions">
            <button type="button" className="g" onClick={() => setCreating(false)}>{t('cancel')}</button>
            <button type="button" disabled={!preview.trim()} onClick={saveDraft}>{t('comSaveDraft')}</button>
          </div>
        </Modal>
      )}
      {selectedDraft && <DraftModal draft={selectedDraft} onClose={() => setSelectedDraft(null)} />}
    </>
  );
}
