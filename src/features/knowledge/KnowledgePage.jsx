import { useMemo, useState } from 'react';
import { EmptyState, Field, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { answerKnowledgeQuestion, filterKnowledgeDocuments, knowledgeOverview } from '../../domain/knowledge.js';

const localeFor = (lang) => ({ hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN');

function DocumentDetail({ document, onClose, t, lang }) {
  if (!document) return null;
  const date = Number.isFinite(document.ts)
    ? new Date(document.ts).toLocaleDateString(localeFor(lang), { day: 'numeric', month: 'short', year: 'numeric' })
    : t('kbDateUnavailable');
  return (
    <Modal onClose={onClose} ariaLabel={t('kbDocumentDetails')}>
      <div className="knowledge-detail">
        <div className="knowledge-detail-head">
          <div>
            <span className="knowledge-category">{document.cat}</span>
            <h2>{document.t}</h2>
          </div>
          <button type="button" className="g sm" onClick={onClose}>{t('close')}</button>
        </div>
        <p className="mut">{document.src} · {date}</p>
        <p className="knowledge-passage">{document.x}</p>
      </div>
    </Modal>
  );
}

export default function KnowledgePage() {
  const { state } = useStore();
  const { t, lang } = useT();
  const documents = useMemo(() => state.knowledge || [], [state.knowledge]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState(null);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);

  const overview = useMemo(() => knowledgeOverview(documents), [documents]);
  const categories = useMemo(
    () => [...new Set(documents.map((document) => document.cat).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b)),
    [documents],
  );
  const filtered = useMemo(
    () => filterKnowledgeDocuments(documents, { query, category }),
    [documents, query, category],
  );

  const clearFilters = () => {
    setQuery('');
    setCategory('');
  };
  const askQuestion = (event) => {
    event.preventDefault();
    setAnswer(answerKnowledgeQuestion(documents, question));
  };

  return (
    <>
      <ScreenHeader id="kb" title={t('navKB')} />

      <div className="status-banner demo-banner" data-testid="knowledge-demo-indicator">
        <div className="demo-copy"><b>{t('kbSyntheticLabel')}</b><span>{t('kbSyntheticNotice')}</span></div>
      </div>

      <div className="grid knowledge-overview">
        <div className="card"><b>{overview.total}</b><span>{t('kbTotalDocuments')}</span></div>
        <div className="card"><b>{overview.categories}</b><span>{t('kbCategoryCount')}</span></div>
        <div className="card"><b>{overview.recent.length}</b><span>{t('kbRecentlyAdded')}</span></div>
      </div>

      {overview.recent.length > 0 && (
        <section className="card knowledge-recent" aria-labelledby="knowledge-recent-title">
          <h2 id="knowledge-recent-title">{t('kbRecentlyAdded')}</h2>
          <div className="knowledge-recent-list">
            {overview.recent.map((document) => (
              <button
                type="button"
                className="knowledge-recent-item"
                key={document.id}
                onClick={() => setSelected(document)}
              >
                <span>{document.t}</span>
                <small>{document.cat}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card knowledge-search" aria-labelledby="knowledge-search-title">
        <h2 id="knowledge-search-title">{t('kbBrowseTitle')}</h2>
        <div className="row knowledge-filter-row">
          <Field label={t('kbSearchLabel')}>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('kbSearchPlaceholder')}
              aria-label={t('kbSearchLabel')}
            />
          </Field>
          <Field label={t('kbCategoryLabel')}>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label={t('kbCategoryLabel')}
            >
              <option value="">{t('kbAllCategories')}</option>
              {categories.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </Field>
          <button type="button" className="g knowledge-clear" onClick={clearFilters} disabled={!query && !category}>
            {t('kbClearFilters')}
          </button>
        </div>
      </section>

      {filtered.length === 0 ? (
        <EmptyState icon="book" title={t('kbNoDocuments')}>
          {t('kbNoDocumentsHint')}
        </EmptyState>
      ) : (
        <div className="knowledge-document-grid" data-testid="knowledge-document-list">
          {filtered.map((document) => (
            <article className="card knowledge-document-card" key={document.id}>
              <button type="button" className="knowledge-document-open" onClick={() => setSelected(document)}>
                <span className="knowledge-category">{document.cat}</span>
                <h2>{document.t}</h2>
                <p>{document.x.length > 180 ? `${document.x.slice(0, 180).trim()}…` : document.x}</p>
                <span className="knowledge-document-action">{t('kbOpenDocument')} →</span>
              </button>
            </article>
          ))}
        </div>
      )}

      <section className="card knowledge-qa" aria-labelledby="knowledge-qa-title">
        <h2 id="knowledge-qa-title">{t('kbQaTitle')}</h2>
        <p className="mut">{t('kbQaIntro')}</p>
        <form onSubmit={askQuestion}>
          <Field label={t('kbQuestionLabel')}>
            <textarea
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value);
                setAnswer(null);
              }}
              placeholder={t('kbQuestionPlaceholder')}
              aria-label={t('kbQuestionLabel')}
              maxLength={500}
            />
          </Field>
          <button type="submit" disabled={!question.trim()}>{t('kbFindEvidence')}</button>
        </form>

        {answer?.insufficient && (
          <div className="knowledge-answer-empty" role="status">
            {answer.reason === 'empty' ? t('kbEnterQuestion') : t('kbInsufficientEvidence')}
          </div>
        )}
        {answer && !answer.insufficient && (
          <div className="knowledge-answer-results" role="region" aria-label={t('kbSources')}>
            <h3>{t('kbSources')}</h3>
            {answer.sources.map((document) => (
              <article className="knowledge-answer-source" key={document.id}>
                <button type="button" onClick={() => setSelected(document)}>
                  <b>{document.t}</b>
                  <span>{document.cat}</span>
                </button>
                <p>{document.x}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      {selected && (
        <DocumentDetail
          document={selected}
          onClose={() => setSelected(null)}
          t={t}
          lang={lang}
        />
      )}
    </>
  );
}
