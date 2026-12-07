import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/ui/Kit.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';

export default function VoiceHistory({ logs, beneficiaries, mobilizers, feedback = [], focus = null }) {
  const { t, lang } = useT(); const loc = { hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN';
  const recent = [...logs].reverse().slice(0, 15), focused = focus ? logs.find((l) => l.id === focus) : null;
  const rows = focused && !recent.includes(focused) ? [focused, ...recent] : recent; // an entry opened from Feedback is always shown, even when older than the recent list
  return (
    <div className="card">
      <h2>{t('vl_history')}</h2>
      {!rows.length && <EmptyState icon="mic" title={t('vl_historyEmpty')}>{''}</EmptyState>}
      {rows.map((l) => (
        <div className="q" key={l.id} id={l.id} style={{ display: 'block', ...(l.id === focus ? { outline: '2px solid var(--pri)', borderRadius: 8, padding: 8 } : {}) }} data-testid="vl-entry" data-focused={l.id === focus ? 'true' : undefined}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <b style={{ overflowWrap: 'anywhere' }}>{beneficiaries.find((b) => b.id === l.bid)?.n ?? '—'}</b>
            <span className="mut" style={{ fontSize: 12 }}>{new Date(l.ts).toLocaleString(loc, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {mobilizers[l.mob]?.n} · {t('vl_by', { name: l.by })}</span>
          </div>
          <div>{l.items.map((i, n) => <span key={n} className="badge Neutral vl-chip" title={i.skipped ? t('vl_followupSkipped') : ''}>{t('vl_item_' + (i.k === 'registration' && i.mode === 'link' ? 'link' : i.k))}{i.skipped ? ' ⚠' : ''}</span>)}</div>
          {l.id === focus && <p className="mut" style={{ margin: '4px 0 0', fontSize: 12 }}>{t('vl_focusedEntry')}: {l.id}</p>}
          {l.text && <p className="mut" style={{ margin: '4px 0 0', fontSize: 12, overflowWrap: 'anywhere' }}>{l.id === focus ? l.text : `${l.text.slice(0, 140)}${l.text.length > 140 ? '…' : ''}`}</p>}
          {feedback.filter((f) => f.vlid === l.id).map((f) => <p key={f.fid} style={{ margin: '4px 0 0', fontSize: 13 }}>{t('vl_linkedFeedback')}: <Link to={`/feedback?open=${f.fid}`} data-testid="vl-open-feedback">{t('vl_openFeedback')} ({f.fid})</Link></p>)}
        </div>
      ))}
    </div>
  );
}
