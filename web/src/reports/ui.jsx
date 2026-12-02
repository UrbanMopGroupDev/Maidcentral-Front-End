// Building blocks shared by the Reports tabs: number formats, KPI tiles with the change from
// the period before, findings, single-series bar charts (hover or focus a bar for its value;
// every chart has a table with the same numbers), horizontal bars, and sortable tables with
// a CSV download.
import { useMemo, useState } from 'react';
import Icon from '../Icon.jsx';
import { Card, Help } from '../ui.jsx';

const ok = (n) => n != null && Number.isFinite(n);
export const $ = (n, d = 0) => (!ok(n) ? '–' : `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`);
export const $2 = (n) => $(n, 2);
export const pct = (n, d = 1) => (!ok(n) ? '–' : `${Number(n).toFixed(d)}%`);
export const num = (n, d = 0) => (!ok(n) ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d }));
export const signed$ = (n) => (!ok(n) ? '–' : `${n > 0 ? '+' : n < 0 ? '−' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`);
export const fmtDay = (s) => (s ? new Date(`${s}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '–');
export const fmtDate = (s) => (s ? new Date(`${s}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '–');
export const weekday = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });

// "+12%" (or "+3.1 pts" for percentages), coloured by whether up is good.
export function Change({ now, before, kind = 'number', lowerIsBetter = false, label }) {
  if (!ok(now) || !ok(before)) return <span className="kpi-change muted">{label ? '' : 'no earlier figure'}</span>;
  const diff = now - before;
  if (Math.abs(diff) < 1e-9) return <span className="kpi-change muted">same as {label || 'before'}</span>;
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  const text = kind === 'pct' ? `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)} pts` : before ? `${diff > 0 ? '+' : '−'}${Math.abs((diff / Math.abs(before)) * 100).toFixed(0)}%` : `${diff > 0 ? '+' : '−'}${num(Math.abs(diff), 1)}`;
  return (
    <span className={`kpi-change ${good ? 'up' : 'down'}`}>
      <Icon name={diff > 0 ? 'arrowUp' : 'arrowDown'} size={12} />
      {text}
      {label && <span className="muted"> vs {label}</span>}
    </span>
  );
}

export function Kpi({ label, value, now, before, kind, lowerIsBetter, help, hint, tone, vs, noChange }) {
  return (
    <div className={`stat kpi ${tone || ''}`}>
      <span className="stat-label">{label}{help && <Help>{help}</Help>}</span>
      <span className="stat-value">{value}</span>
      {!noChange && <Change now={now} before={before} kind={kind} lowerIsBetter={lowerIsBetter} label={vs} />}
      {hint && <span className="stat-hint">{hint}</span>}
    </div>
  );
}

export function Kpis({ children }) {
  return <div className="stats-grid kpi-grid">{children}</div>;
}

// "What stands out": plain findings, most important first; a finding can open the tab it's about.
export function Insights({ items, onTab, title = 'What stands out' }) {
  if (!items?.length) return null;
  return (
    <Card title={title}>
      <ul className="kpi-insights">
        {items.map((x, i) => (
          <li key={i} className={x.tone}>
            <Icon name={x.tone === 'good' ? 'check' : x.tone === 'info' ? 'sparkle' : 'alert'} size={15} />
            <span>
              {x.text}
              {x.tab && onTab && <button className="link-btn" onClick={() => onTab(x.tab)}> {TAB_NAMES[x.tab]} ›</button>}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
export const TAB_NAMES = { overview: 'Overview', recurring: 'Recurring customers', money: 'Money', profit: 'Profit & pricing', sales: 'Sales', customers: 'Customers', cleaners: 'Cleaners', quality: 'Quality', explain: "How it's worked out" };

export function SectionTitle({ children, help }) {
  return <h3 className="section-title">{children}{help && <Help wide>{help}</Help>}</h3>;
}

// One measure over time as bars (negative values drop below the line). rows: [{ label, partial? }]
export function BarChart({ title, rows, value, format, target, targetLabel, help, tick = (r) => r.label.split(' ')[0], detail }) {
  const [hover, setHover] = useState(null);
  if (!rows?.length) return null;
  const vals = rows.map(value);
  const finite = vals.filter(ok);
  const max = Math.max(...finite, ok(target) ? target : 0, 0);
  const min = Math.min(...finite, 0);
  const span = max - min || 1;
  const W = 320;
  const H = 128;
  const pad = { l: 4, r: 4, t: 18, b: 18 };
  const bw = (W - pad.l - pad.r) / rows.length;
  const y = (v) => pad.t + (H - pad.t - pad.b) * ((max - v) / span);
  const shown = hover != null ? hover : rows.length - 1;
  const every = Math.ceil(rows.length / 12);
  return (
    <div className="kpi-chart">
      <div className="kpi-chart-head">
        <b>{title}</b>
        {help && <Help>{help}</Help>}
        <span className="muted small">
          {rows[shown].label}{rows[shown].partial ? ' (so far)' : ''}: {format(vals[shown])}
          {detail && detail(rows[shown]) ? ` · ${detail(rows[shown])}` : ''}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${rows.map((r, i) => `${r.label} ${format(vals[i])}`).join(', ')}`} onMouseLeave={() => setHover(null)}>
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} className="kpi-axis" />
        {ok(target) && <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} className="kpi-target"><title>{targetLabel || `Target ${format(target)}`}</title></line>}
        {rows.map((r, i) => {
          const v = vals[i];
          const top = ok(v) ? y(Math.max(v, 0)) : y(0);
          const bottom = ok(v) ? y(Math.min(v, 0)) : y(0);
          return (
            <g key={`${r.label}${i}`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${r.label}: ${format(v)}`}>
              <rect x={pad.l + i * bw} y={pad.t - 14} width={bw} height={H - pad.t + 14} className="kpi-hit" />
              <rect x={pad.l + i * bw + bw * 0.16} y={top} width={Math.max(bw * 0.68, 1)} height={Math.max(bottom - top, ok(v) && v !== 0 ? 2 : 0)} rx={Math.min(4, bw * 0.2)} className={`kpi-bar ${v < 0 ? 'neg' : ''} ${r.partial ? 'partial' : ''} ${hover === i ? 'on' : ''}`} />
              {i % every === 0 && <text x={pad.l + i * bw + bw / 2} y={H - 4} textAnchor="middle" className="kpi-tick">{tick(r)}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function Charts({ children }) {
  return <div className="kpi-charts">{children}</div>;
}

// Horizontal bars for a ranked list: one colour, the value written at the end.
export function HBars({ rows, value, label, format, sub, max: fixedMax }) {
  const vals = rows.map(value);
  const max = fixedMax || Math.max(...vals.filter(ok), 0) || 1;
  return (
    <ul className="hbars">
      {rows.map((r, i) => (
        <li key={i}>
          <span className="hbars-label">{label(r)}{sub && <small className="muted"> {sub(r)}</small>}</span>
          <span className="hbars-track"><i style={{ width: `${Math.max(0, Math.min(100, ((vals[i] || 0) / max) * 100))}%` }} /></span>
          <span className="hbars-value">{format(vals[i])}</span>
        </li>
      ))}
    </ul>
  );
}

// CSV of the rows as shown (the columns' plain values).
export function csv(name, rows, cols) {
  if (!rows.length) return;
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [cols.map((c) => esc(c.label)).join(','), ...rows.map((r) => cols.map((c) => esc(c.csv ? c.csv(r[c.key], r) : r[c.key])).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// A sortable table with a CSV download. cols: [{ key, label, format?, csv?, sort?, num?, help? }]
export function Table({ title, help, rows, cols, file, empty = 'Nothing in this period.', limit = 25, sortBy, desc = true, actions, note }) {
  const [sort, setSort] = useState(sortBy ? { key: sortBy, desc } : null);
  const [all, setAll] = useState(false);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = cols.find((c) => c.key === sort.key);
    const v = (r) => (col?.sort ? col.sort(r) : r[sort.key]);
    return [...rows].sort((a, b) => {
      const x = v(a);
      const y = v(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return sort.desc ? -c : c;
    });
  }, [rows, cols, sort]);
  const shown = all ? sorted : sorted.slice(0, limit);
  const head = (
    <>
      {title} {rows.length ? <span className="muted">({num(rows.length)})</span> : null}
      {help && <Help wide>{help}</Help>}
    </>
  );
  return (
    <Card
      title={head}
      actions={<span className="rp-card-actions">{actions}{rows.length ? <button className="btn ghost sm" onClick={() => csv(file, sorted, cols)}><Icon name="download" size={14} /> CSV</button> : null}</span>}
      className="flush"
    >
      {note && <p className="muted small pad">{note}</p>}
      {rows.length ? (
        <>
          <div className="tablewrap">
            <table className="data rp-table">
              <thead>
                <tr>
                  {cols.map((c) => (
                    <th key={c.key + c.label} className={`${c.num ? 'num' : ''} sortable`} aria-sort={sort?.key === c.key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
                      <button type="button" onClick={() => setSort(sort?.key === c.key ? { key: c.key, desc: !sort.desc } : { key: c.key, desc: Boolean(c.num) })}>
                        {c.label}
                        {sort?.key === c.key && <Icon name={sort.desc ? 'arrowDown' : 'arrowUp'} size={11} />}
                      </button>
                      {c.help && <Help>{c.help}</Help>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => (
                  <tr key={i}>
                    {cols.map((c) => <td key={c.key + c.label} className={c.num ? 'num' : ''}>{c.format ? c.format(r[c.key], r) : r[c.key] ?? '–'}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sorted.length > limit && (
            <div className="rp-more">
              <button className="btn ghost sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${num(sorted.length)}`}</button>
            </div>
          )}
        </>
      ) : (
        <p className="muted small pad">{empty}</p>
      )}
    </Card>
  );
}

export function Flags({ list }) {
  if (!list?.length) return <span className="muted">–</span>;
  return <span className="rp-flags">{list.map((f) => <span key={f} className="pill warn">{f}</span>)}</span>;
}

export function Columns({ children }) {
  return <div className="rp-columns">{children}</div>;
}
