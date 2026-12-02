import { useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { useLoad } from './hooks.js';
import Icon from './Icon.jsx';
import { PageHeader, Tabs, Skeleton, ErrorNote, Empty, Card, Help } from './ui.jsx';

// Reports & KPIs: revenue, margin, utilization, customers and cleaners from MaidCentral, for a
// period compared with the one before it, with monthly trends. Costs come from the office's
// own assumptions (kept in this browser), like Optimization.

const DEFAULTS = { labour: 24, onCost: 0, variable: 6, targetMargin: 40, targetRate: 50 };
const KEY = 'reports:assumptions';
const loadAssumptions = () => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return DEFAULTS;
  }
};

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000));
const fmtDay = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const $ = (n, d = 0) => (n == null || !Number.isFinite(n) ? '–' : `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`);
const pct = (n, d = 1) => (n == null || !Number.isFinite(n) ? '–' : `${n.toFixed(d)}%`);
const num = (n, d = 0) => (n == null || !Number.isFinite(n) ? '–' : n.toLocaleString('en-US', { maximumFractionDigits: d }));

// Periods the office picks from (to = today: "so far").
function presets(today) {
  const [y, m] = today.split('-').map(Number);
  const firstOf = (yy, mm) => iso(new Date(Date.UTC(yy, mm - 1, 1)));
  const lastOf = (yy, mm) => iso(new Date(Date.UTC(yy, mm, 0)));
  return [
    ['month', 'This month', firstOf(y, m), today],
    ['last-month', 'Last month', firstOf(y, m - 1), lastOf(y, m - 1)],
    ['30', 'Last 30 days', addDays(today, -30), addDays(today, -1)],
    ['90', 'Last 90 days', addDays(today, -90), addDays(today, -1)],
    ['ytd', 'Year to date', `${y}-01-01`, today],
    ['365', 'Last 12 months', addDays(today, -365), addDays(today, -1)],
  ];
}

// Money from hours and revenue, with the office's assumptions.
function money(k, A) {
  if (!k) return null;
  const labour = (k.scheduledHours || 0) * A.labour * (1 + A.onCost / 100);
  const variable = (k.revenue || 0) * (A.variable / 100);
  const profit = (k.revenue || 0) - labour - variable;
  return { labour, variable, profit, margin: k.revenue ? (profit / k.revenue) * 100 : null };
}

// "+12% vs Oct 1 – Oct 31", coloured by whether up is good.
function Change({ now, before, kind = 'number', lowerIsBetter = false }) {
  if (now == null || before == null || !Number.isFinite(now) || !Number.isFinite(before)) return <span className="kpi-change muted">no earlier figure</span>;
  const diff = now - before;
  if (Math.abs(diff) < 1e-9) return <span className="kpi-change muted">same as before</span>;
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  const text = kind === 'pct' ? `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)} pts` : before ? `${diff > 0 ? '+' : '−'}${Math.abs((diff / Math.abs(before)) * 100).toFixed(0)}%` : `${diff > 0 ? '+' : '−'}${num(Math.abs(diff), 1)} (was 0)`;
  return <span className={`kpi-change ${good ? 'up' : 'down'}`}><Icon name={diff > 0 ? 'arrowUp' : 'arrowDown'} size={12} />{text}</span>;
}

function Kpi({ label, value, now, before, kind, lowerIsBetter, help, hint, tone }) {
  return (
    <div className={`stat kpi ${tone || ''}`}>
      <span className="stat-label">{label}{help && <Help>{help}</Help>}</span>
      <span className="stat-value">{value}</span>
      <Change now={now} before={before} kind={kind} lowerIsBetter={lowerIsBetter} />
      {hint && <span className="stat-hint">{hint}</span>}
    </div>
  );
}

// One measure by month: a single-series bar chart with a hover value and a table view.
function MonthChart({ title, rows, value, format, target, help }) {
  const [hover, setHover] = useState(null);
  const vals = rows.map(value);
  const finite = vals.filter(Number.isFinite);
  const max = Math.max(...finite, target || 0, 0);
  const min = Math.min(...finite, 0);
  const span = max - min || 1;
  const W = 320;
  const H = 120;
  const pad = { l: 4, r: 4, t: 18, b: 18 };
  const bw = (W - pad.l - pad.r) / rows.length;
  const y = (v) => pad.t + (H - pad.t - pad.b) * ((max - v) / span);
  return (
    <div className="kpi-chart">
      <div className="kpi-chart-head"><b>{title}</b>{help && <Help>{help}</Help>}<span className="muted small">{hover != null ? `${rows[hover].label}${rows[hover].partial ? ' (so far)' : ''}: ${format(vals[hover])}` : `${rows[rows.length - 1].label}: ${format(vals[vals.length - 1])}`}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title} by month`} onMouseLeave={() => setHover(null)}>
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} className="kpi-axis" />
        {target != null && <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} className="kpi-target" />}
        {rows.map((r, i) => {
          const v = vals[i];
          // Bars grow up from zero, or down from it for a negative value.
          const top = Number.isFinite(v) ? y(Math.max(v, 0)) : y(0);
          const bottom = Number.isFinite(v) ? y(Math.min(v, 0)) : y(0);
          return (
            <g key={r.from} onMouseEnter={() => setHover(i)}>
              <rect x={pad.l + i * bw} y={pad.t - 14} width={bw} height={H - pad.t + 14} className="kpi-hit" />
              <rect x={pad.l + i * bw + bw * 0.18} y={top} width={bw * 0.64} height={Math.max(bottom - top, Number.isFinite(v) && v !== 0 ? 2 : 0)} rx={3} className={`kpi-bar ${v < 0 ? 'neg' : ''} ${r.partial ? 'partial' : ''} ${hover === i ? 'on' : ''}`} />
              <text x={pad.l + i * bw + bw / 2} y={H - 4} textAnchor="middle" className="kpi-tick">{r.label.split(' ')[0]}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function csv(name, rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const blob = new Blob([[cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function ListCard({ title, help, rows, cols, file, empty }) {
  return (
    <Card title={<>{title} ({rows.length}){help && <Help>{help}</Help>}</>} actions={rows.length ? <button className="btn ghost sm" onClick={() => csv(file, rows)}><Icon name="download" size={14} /> CSV</button> : null} className="flush">
      {rows.length ? (
        <div className="tablewrap">
          <table className="data">
            <thead><tr>{cols.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{cols.map(([k, , f]) => <td key={k}>{f ? f(r[k], r) : r[k] ?? '–'}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : <p className="muted small pad">{empty}</p>}
    </Card>
  );
}

export default function Reports({ onError }) {
  const today = useMemo(() => iso(new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)), []);
  const P = presets(today);
  // Early in a month there's little to compare: start on last month.
  const [pick, setPick] = useState(Number(today.slice(8)) <= 7 ? 'last-month' : 'month');
  const [custom, setCustom] = useState({ from: P[0][2], to: today });
  const [months, setMonths] = useState('6');
  const [tab, setTab] = useState('summary');
  const [A, setA] = useState(loadAssumptions);
  const [showCosts, setShowCosts] = useState(false);
  const [prog, setProg] = useState(null);
  const period = pick === 'custom' ? custom : { from: P.find((p) => p[0] === pick)[2], to: P.find((p) => p[0] === pick)[3] };
  const r = useLoad(() => api.reports({ from: period.from, to: period.to, months }), `${period.from}|${period.to}|${months}`, onError);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(A));
    } catch {
      /* private window: keep in memory */
    }
  }, [A]);
  useEffect(() => {
    if (!r.loading) return undefined;
    const t = setInterval(() => api.reportsStatus().then((x) => setProg(x.progress)).catch(() => {}), 1500);
    return () => clearInterval(t);
  }, [r.loading]);
  const d = r.data;
  const now = d?.now;
  const before = d?.before;
  const mNow = money(now, A);
  const mBefore = money(before, A);
  const setNum = (k) => (e) => setA({ ...A, [k]: Number(e.target.value) || 0 });

  // Plain-language findings, most important first.
  const insights = [];
  if (d) {
    if (mNow?.margin != null && mNow.margin < A.targetMargin && now.revenue > 0) {
      // Revenue R that reaches the target: R − labour − variable% × R = target% × R.
      const needed = mNow.labour / Math.max(1 - A.targetMargin / 100 - A.variable / 100, 0.01) - now.revenue;
      insights.push({ tone: 'warn', text: `Gross margin is ${pct(mNow.margin)}, under your ${A.targetMargin}% target. At the same hours, revenue would need to be about ${$(Math.max(needed, 0))} higher (${pct((Math.max(needed, 0) / now.revenue) * 100, 0)}) to reach it, or the same work done in fewer scheduled hours.` });
    } else if (mNow?.margin != null) insights.push({ tone: 'good', text: `Gross margin is ${pct(mNow.margin)}, at or above your ${A.targetMargin}% target.` });
    if (now.utilization != null && now.utilization < 65) insights.push({ tone: 'warn', text: `Utilization is ${pct(now.utilization)}: about ${num(now.scheduledHours - now.onsiteHours)} scheduled cleaner-hours were not spent cleaning (driving, gaps, early finishes). Openings & sales shows where that time could be sold.` });
    if (now.churnRate != null && before?.churnRate != null && now.churnRate > before.churnRate + 1) insights.push({ tone: 'bad', text: `Customer churn rose to ${pct(now.churnRate)} (${now.churnedCustomers} recurring customers) from ${pct(before.churnRate)}. See who in the Customers tab.` });
    if (d.atRisk.length) insights.push({ tone: 'warn', text: `${d.atRisk.length} recurring customer${d.atRisk.length > 1 ? 's are' : ' is'} past their usual visit with nothing booked. A call now may save them (Customers tab).` });
    if (now.cleanersLeft) insights.push({ tone: 'warn', text: `${now.cleanersLeft} cleaner${now.cleanersLeft > 1 ? 's' : ''} stopped working in this period (${pct(now.cleanerTurnover)} of the ${now.cleaners} who worked).` });
    if (now.skipRate != null && now.skipRate > 8) insights.push({ tone: 'warn', text: `${pct(now.skipRate)} of booked visits were skipped (${now.skipped}). Each skip is a lost visit unless it's filled.` });
    if (now.newCustomers > now.churnedCustomers) insights.push({ tone: 'good', text: `More recurring customers started (${now.newCustomers}) than stopped (${now.churnedCustomers}).` });
  }

  return (
    <>
      <PageHeader
        title="Reports & KPIs"
        subtitle="Revenue, margin, utilization, customers and cleaners from MaidCentral, compared with the period before."
        actions={<button className="btn ghost" onClick={() => setShowCosts(!showCosts)}><Icon name="money" size={15} /> Cost assumptions</button>}
      />
      <div className="toolbar kpi-toolbar">
        <div className="chips">
          {P.map(([k, label]) => <button key={k} className={pick === k ? 'chip on' : 'chip'} onClick={() => setPick(k)}>{label}</button>)}
          <button className={pick === 'custom' ? 'chip on' : 'chip'} onClick={() => setPick('custom')}>Custom</button>
        </div>
        {pick === 'custom' && (
          <span className="inline-field">
            <input type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />–
            <input type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
          </span>
        )}
        <label className="inline-field">Trend
          <select value={months} onChange={(e) => setMonths(e.target.value)}><option value="6">6 months</option><option value="12">12 months</option></select>
        </label>
      </div>
      {showCosts && (
        <Card title="Cost assumptions" actions={<button className="btn ghost sm" onClick={() => setA(DEFAULTS)}>Reset</button>}>
          <div className="kpi-costs">
            <label className="field"><span>Labour per scheduled cleaner-hour</span><input type="number" step="0.5" value={A.labour} onChange={setNum('labour')} /><small>Average wage</small></label>
            <label className="field"><span>Payroll taxes & benefits (%)</span><input type="number" step="1" value={A.onCost} onChange={setNum('onCost')} /><small>Added on top of the wage</small></label>
            <label className="field"><span>Supplies, card fees & other (% of revenue)</span><input type="number" step="0.5" value={A.variable} onChange={setNum('variable')} /></label>
            <label className="field"><span>Target gross margin (%)</span><input type="number" step="1" value={A.targetMargin} onChange={setNum('targetMargin')} /></label>
            <label className="field"><span>Target revenue per scheduled hour</span><input type="number" step="1" value={A.targetRate} onChange={setNum('targetRate')} /></label>
          </div>
          <p className="muted small">Saved in this browser. Labour is the scheduled cleaner-hours in MaidCentral times this rate; MaidCentral's payroll isn't read.</p>
        </Card>
      )}
      <ErrorNote error={r.error} />
      {r.loading && !d && (
        <div className="loading-card">
          <b>{!prog ? 'Reading MaidCentral…' : prog.stage === 'working' ? 'Working out the numbers…' : `Reading bookings and the schedule: day ${prog.done} of ${prog.total}`}</b>
          <div className="progress"><i style={{ width: `${!prog ? 4 : prog.stage === 'working' ? 96 : 6 + (prog.done / Math.max(prog.total, 1)) * 88}%` }} /></div>
          <span className="muted small">The first time takes a minute (a year of bookings); after that it's quick.</span>
        </div>
      )}
      {d && (
        <>
          <p className="muted small kpi-period">
            <b>{fmtDay(d.period.from)} – {fmtDay(d.period.to)}</b> ({now.days} day{now.days === 1 ? '' : 's'}{d.period.requestedTo > d.period.to ? ', up to yesterday' : ''}) compared with {fmtDay(d.previous.from)} – {fmtDay(d.previous.to)}.
          </p>
          <Tabs value={tab} onChange={setTab} tabs={[['summary', 'Summary'], ['money', 'Revenue & margin'], ['customers', 'Customers'], ['cleaners', 'Cleaners'], ['explain', 'How it\'s worked out']]} />

          {tab === 'summary' && (
            <>
              <div className="stats-grid kpi-grid">
                <Kpi label="Revenue" value={$(now.revenue)} now={now.revenue} before={before.revenue} help="Price of visits done (Completed or Closed) in the period." hint={`${num(now.visits)} visits · avg ${$(now.averageTicket)}`} />
                <Kpi label="Gross margin" value={pct(mNow.margin)} now={mNow.margin} before={mBefore.margin} kind="pct" tone={mNow.margin != null && mNow.margin < A.targetMargin ? 'warn' : ''} help="(Revenue − labour − supplies & fees) ÷ revenue, from your cost assumptions." hint={`gross profit ${$(mNow.profit)} · target ${A.targetMargin}%`} />
                <Kpi label="Revenue per cleaner-hour" value={$(now.revenuePerScheduledHour, 2)} now={now.revenuePerScheduledHour} before={before.revenuePerScheduledHour} tone={now.revenuePerScheduledHour != null && now.revenuePerScheduledHour < A.targetRate ? 'warn' : ''} help="Revenue ÷ scheduled cleaner-hours (every hour on the schedule, cleaning or not)." hint={`${$(now.revenuePerOnsiteHour, 2)} per hour cleaning`} />
                <Kpi label="Utilization" value={pct(now.utilization)} now={now.utilization} before={before.utilization} kind="pct" help="Cleaner-hours spent cleaning (allowed hours of visits done) ÷ scheduled cleaner-hours." hint={`${num(now.onsiteHours)} of ${num(now.scheduledHours)} h`} />
                <Kpi label="Recurring customers" value={num(now.customersEnd)} now={now.customersEnd} before={before.customersEnd} help="Recurring customers active at the end of the period (a visit within twice their interval + a week)." hint={`+${now.newCustomers} new · −${now.churnedCustomers} stopped`} />
                <Kpi label="Customer churn" value={pct(now.churnRate)} now={now.churnRate} before={before.churnRate} kind="pct" lowerIsBetter tone={now.churnRate > 5 ? 'warn' : ''} help="Recurring customers who stopped in the period ÷ those active at its start." hint={`${now.churnedCustomers} of ${now.customersStart}`} />
                <Kpi label="Cleaner turnover" value={pct(now.cleanerTurnover)} now={now.cleanerTurnover} before={before.cleanerTurnover} kind="pct" lowerIsBetter help="Cleaners who stopped working in the period ÷ cleaners who worked in it." hint={`${now.cleanersLeft} left · ${now.cleanersStarted} started · ${now.cleaners} worked`} />
                <Kpi label="Skipped visits" value={pct(now.skipRate)} now={now.skipRate} before={before.skipRate} kind="pct" lowerIsBetter help="Skipped ÷ booked visits in the period." hint={`${now.skipped} skipped · ${now.cancelled} cancelled`} />
                {d.scorecards && <Kpi label="Scorecard average" value={d.scorecards.average != null ? `${d.scorecards.average} / 4` : '–'} now={d.scorecards.average} before={d.scorecards.before} help="Average customer scorecard score (0–4) in the period." hint={`${d.scorecards.responses} responses`} />}
                <Kpi label="Booked next 4 weeks" value={$(d.booked.revenue)} help="Visits already booked from today for 4 weeks (not yet done)." hint={`${num(d.booked.visits)} visits · ${num(d.booked.hours)} cleaner-h`} />
              </div>
              {insights.length > 0 && (
                <Card title="What stands out">
                  <ul className="kpi-insights">{insights.map((x, i) => <li key={i} className={x.tone}><Icon name={x.tone === 'good' ? 'check' : 'alert'} size={15} />{x.text}</li>)}</ul>
                </Card>
              )}
              <h3 className="section-title">Month by month</h3>
              <div className="kpi-charts">
                <MonthChart title="Revenue" rows={d.trend} value={(x) => x.revenue} format={(v) => $(v)} />
                <MonthChart title="Gross margin" rows={d.trend} value={(x) => money(x, A).margin} format={(v) => pct(v)} target={A.targetMargin} help={`The line is your ${A.targetMargin}% target.`} />
                <MonthChart title="Utilization" rows={d.trend} value={(x) => x.utilization} format={(v) => pct(v)} />
                <MonthChart title="Recurring customers" rows={d.trend} value={(x) => x.customersEnd} format={(v) => num(v)} />
                <MonthChart title="Customer churn" rows={d.trend} value={(x) => x.churnRate} format={(v) => pct(v)} />
                <MonthChart title="Cleaners who left" rows={d.trend} value={(x) => x.cleanersLeft} format={(v) => num(v)} />
              </div>
              <p className="muted small">The last month is so far (lighter bar). Hover a bar for its value; the Revenue & margin tab has the numbers as a table.</p>
            </>
          )}

          {tab === 'money' && (
            <>
              <div className="stats-grid kpi-grid">
                <Kpi label="Revenue" value={$(now.revenue)} now={now.revenue} before={before.revenue} hint={`recurring ${$(now.recurringRevenue)} · one-time ${$(now.revenue - now.recurringRevenue)}`} />
                <Kpi label="Labour" value={$(mNow.labour)} now={mNow.labour} before={mBefore.labour} lowerIsBetter hint={`${num(now.scheduledHours)} scheduled h × ${$(A.labour, 2)}${A.onCost ? ` + ${A.onCost}%` : ''}`} />
                <Kpi label="Supplies, fees & other" value={$(mNow.variable)} now={mNow.variable} before={mBefore.variable} lowerIsBetter hint={`${A.variable}% of revenue`} />
                <Kpi label="Gross profit" value={$(mNow.profit)} now={mNow.profit} before={mBefore.profit} hint={`margin ${pct(mNow.margin)}`} />
              </div>
              <Card title="By month" actions={<button className="btn ghost sm" onClick={() => csv('revenue-by-month', d.trend.map((x) => ({ month: x.label, revenue: x.revenue, visits: x.visits, scheduled_hours: x.scheduledHours, cleaning_hours: x.onsiteHours, labour: Math.round(money(x, A).labour), gross_profit: Math.round(money(x, A).profit), margin_pct: money(x, A).margin?.toFixed(1), utilization_pct: x.utilization })))}><Icon name="download" size={14} /> CSV</button>} className="flush">
                <div className="tablewrap">
                  <table className="data">
                    <thead><tr><th>Month</th><th>Revenue</th><th>Visits</th><th>Avg ticket</th><th>Labour</th><th>Gross profit</th><th>Margin</th><th>Per cleaner-hour</th><th>Utilization</th></tr></thead>
                    <tbody>
                      {[...d.trend].reverse().map((x) => {
                        const m = money(x, A);
                        return (
                          <tr key={x.from}>
                            <td className="nowrap">{x.label}{x.partial ? <span className="muted small"> (so far)</span> : ''}</td>
                            <td>{$(x.revenue)}</td><td>{num(x.visits)}</td><td>{$(x.averageTicket)}</td><td>{$(m.labour)}</td><td>{$(m.profit)}</td>
                            <td className={m.margin != null && m.margin < A.targetMargin ? 'warn-text' : ''}>{pct(m.margin)}</td>
                            <td>{$(x.revenuePerScheduledHour, 2)}</td><td>{pct(x.utilization)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
              <ListCard title="By team" help="Revenue and cleaning hours of visits done, by MaidCentral team. A visit on two teams is split between them." file="revenue-by-team" rows={now.byTeam} cols={[['team', 'Team'], ['revenue', 'Revenue', (v) => $(v)], ['visits', 'Visits', (v) => num(v, 1)], ['onsiteHours', 'Cleaning hours', (v) => num(v)], ['revenue', 'Per cleaning hour', (v, x) => $(x.onsiteHours ? v / x.onsiteHours : null, 2)]]} empty="No visits done in this period." />
              {now.estimatedVisits > 0 && <p className="muted small">{now.estimatedVisits} visit{now.estimatedVisits > 1 ? 's are' : ' is'} billed hourly: counted as the rate × the team's hours ({$(now.estimatedRevenue)}), an estimate.</p>}
            </>
          )}

          {tab === 'customers' && (
            <>
              <div className="stats-grid kpi-grid">
                <Kpi label="At the start" value={num(now.customersStart)} hint="recurring customers" />
                <Kpi label="New" value={`+${num(now.newCustomers)}`} now={now.newCustomers} before={before.newCustomers} />
                <Kpi label="Stopped" value={`−${num(now.churnedCustomers)}`} now={now.churnedCustomers} before={before.churnedCustomers} lowerIsBetter />
                <Kpi label="At the end" value={num(now.customersEnd)} now={now.customersEnd} before={before.customersEnd} hint="others came back or changed frequency" />
                <Kpi label="Churn" value={pct(now.churnRate)} now={now.churnRate} before={before.churnRate} kind="pct" lowerIsBetter />
                <Kpi label="One-time customers" value={num(now.oneTimeCustomers)} now={now.oneTimeCustomers} before={before.oneTimeCustomers} />
              </div>
              <ListCard title="At risk now" help="Recurring customers more than a week past their usual visit, with nothing booked. They count as stopped when twice their interval + a week has passed." file="customers-at-risk" rows={d.atRisk} cols={[['customer', 'Customer'], ['frequency', 'Frequency'], ['team', 'Team'], ['lastVisit', 'Last visit', fmtDay], ['daysSince', 'Days since'], ['lapsesOn', 'Counts as stopped on', fmtDay]]} empty="Nobody is overdue." />
              <ListCard title="Stopped in this period" file="customers-stopped" rows={now.lists.churned} cols={[['customer', 'Customer'], ['frequency', 'Frequency'], ['team', 'Team'], ['lastVisit', 'Last visit', fmtDay], ['address', 'Address']]} empty="No recurring customer stopped." />
              <ListCard title="New in this period" file="customers-new" rows={now.lists.new} cols={[['customer', 'Customer'], ['frequency', 'Frequency'], ['team', 'Team'], ['firstVisit', 'First visit', fmtDay], ['address', 'Address']]} empty="No new recurring customers." />
            </>
          )}

          {tab === 'cleaners' && (
            <>
              <div className="stats-grid kpi-grid">
                <Kpi label="Cleaners who worked" value={num(now.cleaners)} now={now.cleaners} before={before.cleaners} />
                <Kpi label="Started" value={num(now.cleanersStarted)} now={now.cleanersStarted} before={before.cleanersStarted} />
                <Kpi label="Left" value={num(now.cleanersLeft)} now={now.cleanersLeft} before={before.cleanersLeft} lowerIsBetter />
                <Kpi label="Turnover" value={pct(now.cleanerTurnover)} now={now.cleanerTurnover} before={before.cleanerTurnover} kind="pct" lowerIsBetter />
                <Kpi label="Scheduled hours" value={num(now.scheduledHours)} now={now.scheduledHours} before={before.scheduledHours} />
                <Kpi label="Cleaning hours" value={num(now.onsiteHours)} now={now.onsiteHours} before={before.onsiteHours} />
              </div>
              <ListCard title="Left in this period" help="Their last shift was in this period, at least 3 weeks ago, and nothing is scheduled since." file="cleaners-left" rows={now.lists.left} cols={[['name', 'Cleaner'], ['lastShift', 'Last shift', fmtDay], ['hired', 'Hired']]} empty="Nobody left." />
              <ListCard title="Started in this period" help="First shift in this period, after 60 days or more with none." file="cleaners-started" rows={now.lists.started} cols={[['name', 'Cleaner'], ['firstShift', 'First shift', fmtDay], ['hired', 'Hired']]} empty="Nobody new." />
            </>
          )}

          {tab === 'explain' && (
            <Card title="How each number is worked out">
              <dl className="kpi-explain">
                <dt>Revenue {$(now.revenue)}</dt><dd>The price (Bill Rate) of the {num(now.visits)} visits marked Completed or Closed in MaidCentral's Dispatch Board between {fmtDay(now.from)} and {fmtDay(now.to)} (up to yesterday). Skipped, moved and cancelled bookings don't count.{now.estimatedVisits ? ` ${now.estimatedVisits} hourly-billed visits are estimated as rate × team hours (${$(now.estimatedRevenue)}).` : ''}</dd>
                <dt>Scheduled cleaner-hours {num(now.scheduledHours)}</dt><dd>Every shift on MaidCentral's schedule in the period, start to end, for everyone not marked absent.</dd>
                <dt>Cleaning hours {num(now.onsiteHours)}</dt><dd>The allowed hours (cleaner-hours) of those visits.</dd>
                <dt>Utilization {pct(now.utilization)}</dt><dd>{num(now.onsiteHours)} ÷ {num(now.scheduledHours)}.</dd>
                <dt>Gross margin {pct(mNow.margin)}</dt><dd>({$(now.revenue)} − labour {$(mNow.labour)} − supplies & fees {$(mNow.variable)}) ÷ {$(now.revenue)}. Labour = scheduled hours × {$(A.labour, 2)}{A.onCost ? ` + ${A.onCost}%` : ''}; supplies & fees = {A.variable}% of revenue (Cost assumptions).</dd>
                <dt>Recurring customers {num(now.customersStart)} → {num(now.customersEnd)}</dt><dd>A customer (name and address) with a recurring frequency is active on a date when they had a real visit within twice their interval plus a week before it (weekly 21 days, every 2 weeks 35, every 4 weeks 63).</dd>
                <dt>Stopped {now.churnedCustomers}, churn {pct(now.churnRate)}</dt><dd>Customers whose last real visit plus that time ran out in the period, with nothing booked after. Churn = {now.churnedCustomers} ÷ {now.customersStart} active at the start.</dd>
                <dt>New {now.newCustomers}</dt><dd>Recurring customers whose first real visit was in the period, with none in the 120 days before.</dd>
                <dt>Cleaners {now.cleaners}, left {now.cleanersLeft}, started {now.cleanersStarted}</dt><dd>Anyone with a shift in the period. Left: last shift in the period, at least 3 weeks ago, nothing scheduled since (looking 2 weeks ahead). Started: first shift after 60 days or more with none. Names and hire dates from MaidCentral's employee list.</dd>
                <dt>Read from MaidCentral</dt><dd>{num(d.checked.bookings)} Dispatch Board bookings from {fmtDay(d.checked.bookingsFrom)}, and {num(d.checked.shiftDays)} days of the schedule from {fmtDay(d.checked.shiftsFrom)}, at {new Date(d.checked.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Past weeks are kept for a few hours; recent ones refresh every few minutes.</dd>
              </dl>
            </Card>
          )}
        </>
      )}
      {!d && !r.loading && !r.error && <Empty icon="chart" title="Reports">Pick a period.</Empty>}
    </>
  );
}
