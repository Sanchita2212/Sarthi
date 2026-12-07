import { Icon } from '../../components/ui/Icon.jsx';
import { BarList, Columns } from '../../components/ui/Charts.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useFmt } from './format.js';

/** Presentational only: every number comes from feedbackAnalytics() (domain/feedback.js) for the CURRENT filtered list. */
export default function FeedbackOverview({ a, beneficiaries, communities, mobilizers, onChild }) {
  const { t } = useT(); const fmt = useFmt();
  const kid = (id) => beneficiaries.find((b) => b.id === id)?.n ?? '—';
  const cards = [
    ['fb-total', a.total, 'feedback', 'fb_ovTotal'], ['fb-positive', `${a.positive} (${a.positivePct}%)`, 'checkCircle', 'fb_ovPositive'],
    ['fb-negative', a.negative, 'alertTriangle', 'fb_ovNegative'], ['fb-resolution', `${a.resolution.rate}%`, 'refresh', 'fb_ovResolution'],
    ['fb-unresolved', a.resolution.open, 'shieldAlert', 'fb_ovUnresolved'], ['fb-children', a.unresolvedBeneficiaries.length, 'users', 'fb_ovChildren'],
  ];
  return (
    <>
      <h2>{t('fb_overview')}</h2>
      <div className="grid">{cards.map(([id, v, icon, k]) => <div className="card" key={id}><b data-testid={id}>{v}</b><span className="mut"><Icon name={icon} /> {t(k)}</span></div>)}</div>
      <p className="mut" style={{ marginTop: -6 }}>{t('fb_resolutionNote')}</p>
      <div className="cols">
        <div className="card"><h3>{t('fb_topObjections')}</h3>
          {a.topObjections.length ? <BarList ariaLabel={t('fb_topObjections')} color="var(--me)" data={a.topObjections.map((x) => ({ label: t('fbCat_' + x.cat), value: x.n }))} /> : <p className="mut">{t('fb_none')}</p>}
        </div>
        <div className="card"><h3>{t('fb_sentiment')}</h3>
          <BarList ariaLabel={t('fb_sentiment')} data={[{ label: t('fb_ovPositive'), value: a.positive, color: 'var(--lo)' }, { label: t('fb_ovNegative'), value: a.negative, color: 'var(--me)' }]} />
          <h3 style={{ margin: '14px 0 6px' }}>{t('fb_trend')}</h3>
          <Columns ariaLabel={t('fb_trend')} data={a.monthly.map((m) => ({ label: fmt.month(m.month), value: m.total }))} />
          {a.monthly.map((m) => <p key={m.month} className="mut" style={{ margin: '2px 0', fontSize: 12 }}>{fmt.month(m.month)}: {t('fb_monthRow', { positive: m.positive, negative: m.negative })}</p>)}
        </div>
      </div>
      <div className="card"><h3>{t('fb_commObjections')}</h3>
        {a.byCommunity.map((c) => (
          <div className="q" key={c.c} style={{ display: 'block' }}>
            <b>{communities[c.c]?.n ?? c.c}</b> <span className="mut">{t('fb_commRow', { total: c.total, open: c.open, resolved: c.resolved })}</span>
            <div>{c.top.slice(0, 3).map((x) => <span key={x.cat} className="badge Neutral" style={{ marginRight: 4 }}>{t('fbCat_' + x.cat)} · {x.n}</span>)}{!c.top.length && <span className="mut">{t('fb_none')}</span>}</div>
          </div>
        ))}
      </div>
      <div className="cols">
        <div className="card"><h3>{t('fb_repeated')}</h3>
          {a.repeated.slice(0, 5).map((r) => <div className="q" key={`${r.bid}${r.cat}`}><div><b>{kid(r.bid)}</b><br /><span className="mut">{t('fbCat_' + r.cat)} · {t('fb_timesRaised', { n: r.n, open: r.open })}</span></div></div>)}
          {!a.repeated.length && <p className="mut">{t('fb_none')}</p>}
        </div>
        <div className="card"><h3>{t('fb_unresolvedKids')}</h3>
          {a.unresolvedBeneficiaries.slice(0, 6).map((k) => (
            <div className="q" key={k.bid}><div><button className="g sm" onClick={() => onChild(kid(k.bid))}>{kid(k.bid)}</button><br /><span className="mut">{t('fb_kidRow', { open: k.open, cats: k.cats.map((c) => t('fbCat_' + c)).join(', ') })}{k.safety ? ` · ${t('fb_safetyTag')}` : ''}</span></div></div>
          ))}
          {!a.unresolvedBeneficiaries.length && <p className="mut">{t('fb_none')}</p>}
        </div>
      </div>
      <div className="card"><h3>{t('fb_byMobilizer')}</h3>
        {a.byMobilizer.map((m) => <div className="q" key={m.mob}><b>{mobilizers[m.mob]?.n ?? m.mob}</b><span className="mut" style={{ textAlign: 'right' }}>{t('fb_mobRow', { total: m.total, open: m.open, rate: m.rate })}</span></div>)}
        {!a.byMobilizer.length && <p className="mut">{t('fb_none')}</p>}
      </div>
    </>
  );
}
