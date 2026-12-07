// Presentational charts (no data logic). Colours come only from CSS variables so light/dark both work.
// Every chart also renders its numbers as text, so it stays readable without colour and with screen readers.
export function BarList({ data, max, unit = '', color = 'var(--pri)', ariaLabel }) {
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <div role="list" aria-label={ariaLabel} style={{ display: 'grid', gap: 6 }}>
      {data.map((d) => (
        <div role="listitem" key={d.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(70px,34%) 1fr auto', gap: 8, alignItems: 'center', fontSize: 13 }}>
          <span className="mut" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.label}>{d.label}</span>
          <span style={{ background: 'var(--bg)', border: '1px solid var(--bd)', borderRadius: 99, height: 12, overflow: 'hidden' }}>
            <i style={{ display: 'block', height: '100%', width: `${Math.min(100, (d.value / top) * 100)}%`, background: d.color || color, borderRadius: 99 }} />
          </span>
          <b style={{ minWidth: 34, textAlign: 'right' }}>{d.value}{unit}</b>
        </div>
      ))}
    </div>
  );
}

/** Column chart for a short time series (e.g. 6 months). */
export function Columns({ data, color = 'var(--pri)', ariaLabel }) {
  const top = Math.max(1, ...data.map((d) => d.value));
  return (
    <div role="list" aria-label={ariaLabel} style={{ display: 'flex', gap: 8, alignItems: 'flex-end', height: 120 }}>
      {data.map((d) => (
        <div role="listitem" key={d.label} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: 4 }}>
          <b style={{ fontSize: 12 }}>{d.value}</b>
          <i style={{ display: 'block', width: '100%', maxWidth: 38, height: `${Math.max(2, (d.value / top) * 80)}%`, background: color, borderRadius: '6px 6px 0 0' }} />
          <span className="mut" style={{ fontSize: 11 }}>{d.label}</span>
        </div>
      ))}
    </div>
  );
}
