import { useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { useLoad } from './hooks.js';
import Icon from './Icon.jsx';
import { PageHeader, Tabs, ErrorNote, Card } from './ui.jsx';
import { TAB_NAMES, fmtDay } from './reports/ui.jsx';
import Overview from './reports/Overview.jsx';
import Recurring from './reports/Recurring.jsx';
import Money from './reports/Money.jsx';
import Profit from './reports/Profit.jsx';
import Sales from './reports/Sales.jsx';
import Customers from './reports/Customers.jsx';
import Cleaners from './reports/Cleaners.jsx';
import Quality from './reports/Quality.jsx';
import Explain from './reports/Explain.jsx';

// Reports: the business's numbers from MaidCentral's own reports, arranged by the question
// they answer, for a period compared with the one before. The server reads and works out
// everything (server/src/reports.js); costs are the office's own assumptions, kept in this
// browser and sent with each request.

const DEFAULTS = { labour: 24, onCost: 0, variable: 6, targetMargin: 40, targetRate: 50 };
const KEY = 'reports:assumptions';
const loadAssumptions = () => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return DEFAULTS;
  }
};
const TABS = ['overview', 'recurring', 'money', 'profit', 'sales', 'customers', 'cleaners', 'quality', 'explain'];
const VIEWS = { overview: Overview, recurring: Recurring, money: Money, profit: Profit, sales: Sales, customers: Customers, cleaners: Cleaners, quality: Quality };

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000));

// Periods to pick from ("so far" periods stop at yesterday on the server).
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
  ];
}

export default function Reports({ onError }) {
  const today = useMemo(() => iso(new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)), []);
  const P = presets(today);
  const initialTab = new URLSearchParams(location.search).get('tab');
  const [tab, setTabState] = useState(TABS.includes(initialTab) ? initialTab : 'overview');
  // Early in a month there's little to compare: start on last month.
  const [pick, setPick] = useState(Number(today.slice(8)) <= 7 ? 'last-month' : 'month');
  const [custom, setCustom] = useState({ from: P[1][2], to: P[1][3] });
  const [months, setMonths] = useState('6');
  const [rec, setRec] = useState({ by: 'month', span: '12' }); // the Recurring customers tab's own view
  const [A, setA] = useState(loadAssumptions);
  const [sentA, setSentA] = useState(A); // sent to the server a moment after typing stops
  const [showCosts, setShowCosts] = useState(false);
  const [prog, setProg] = useState(null);
  const [lastData, setLastData] = useState(null);
  const period = pick === 'custom' ? custom : { from: P.find((p) => p[0] === pick)[2], to: P.find((p) => p[0] === pick)[3] };
  const setTab = (t) => {
    setTabState(t);
    history.replaceState(null, '', `/reports${t === 'overview' ? '' : `?tab=${t}`}`);
    scrollTo({ top: 0 });
  };
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(A));
    } catch {
      /* private window: kept for this visit only */
    }
    const t = setTimeout(() => setSentA(A), 600);
    return () => clearTimeout(t);
  }, [A]);
  const section = tab === 'explain' ? null : tab;
  const q = section === 'recurring' ? { by: rec.by, span: rec.span } : { from: period.from, to: period.to, months, ...sentA };
  const r = useLoad(() => (section ? api.reportSection(section, q) : Promise.resolve(null)), `${section}|${JSON.stringify(q)}`, onError);
  const d = r.data?.section === section ? r.data : null;
  useEffect(() => {
    if (d) setLastData(d);
  }, [d]);
  useEffect(() => {
    if (!r.loading || !section) return undefined;
    setProg(null);
    const t = setInterval(() => api.reportsStatus().then((x) => setProg(x.progress)).catch(() => {}), 1200);
    return () => clearInterval(t);
  }, [r.loading, section]);
  const setNum = (k) => (e) => setA({ ...A, [k]: e.target.value === '' ? '' : Number(e.target.value) });
  const View = section ? VIEWS[section] : null;
  const checked = useLoad(() => (tab === 'explain' ? api.reportsChecked() : Promise.resolve(null)), `checked|${tab}`, onError);
  const dim = r.loading && d;

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Your numbers from MaidCentral's own reports, compared with the period before, with what stands out."
        actions={<button className="btn ghost" onClick={() => setShowCosts(!showCosts)}><Icon name="money" size={15} /> Cost assumptions</button>}
      />
      {tab !== 'recurring' && tab !== 'explain' && <div className="toolbar kpi-toolbar">
        <div className="chips">
          {P.map(([k, label]) => <button key={k} className={pick === k ? 'chip on' : 'chip'} onClick={() => setPick(k)}>{label}</button>)}
          <button className={pick === 'custom' ? 'chip on' : 'chip'} onClick={() => setPick('custom')}>Custom</button>
        </div>
        {pick === 'custom' && (
          <span className="inline-field">
            <input type="date" aria-label="From" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />–
            <input type="date" aria-label="To" value={custom.to} min={custom.from} max={today} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
          </span>
        )}
        <label className="inline-field">Month by month
          <select value={months} onChange={(e) => setMonths(e.target.value)}><option value="6">6 months</option><option value="12">12 months</option></select>
        </label>
      </div>}
      {showCosts && (
        <Card title="Cost assumptions" actions={<button className="btn ghost sm" onClick={() => setA(DEFAULTS)}>Reset</button>}>
          <div className="kpi-costs">
            <label className="field"><span>Wage per paid hour</span><input type="number" step="0.5" min="0" value={A.labour} onChange={setNum('labour')} /><small>Average, before taxes</small></label>
            <label className="field"><span>Payroll taxes & benefits (%)</span><input type="number" step="1" min="0" value={A.onCost} onChange={setNum('onCost')} /><small>Added on top of the wage</small></label>
            <label className="field"><span>Supplies, card fees & other (% of revenue)</span><input type="number" step="0.5" min="0" value={A.variable} onChange={setNum('variable')} /></label>
            <label className="field"><span>Target gross margin (%)</span><input type="number" step="1" min="0" value={A.targetMargin} onChange={setNum('targetMargin')} /></label>
            <label className="field"><span>Target revenue per paid hour</span><input type="number" step="1" min="0" value={A.targetRate} onChange={setNum('targetRate')} /></label>
          </div>
          <p className="muted small">Kept in this browser. Paid hours are cleaners' clocked hours in MaidCentral; its payroll isn't read, so margins are estimates from these figures.</p>
        </Card>
      )}
      <Tabs value={tab} onChange={setTab} tabs={TABS.map((t) => [t, TAB_NAMES[t]])} />
      {section && <ErrorNote error={r.error} />}
      {section && r.loading && !d && (
        <div className="loading-card">
          <b>{prog?.reading ? `Reading MaidCentral's ${prog.reading} report…` : 'Reading MaidCentral…'}</b>
          <div className="progress"><i style={{ width: `${prog?.started ? Math.min(92, 8 + (prog.done / Math.max(prog.started, 1)) * 84) : 6}%` }} /></div>
          <span className="muted small">{prog?.started ? `${prog.done} of ${prog.started} reports read. ` : ''}The first time takes a little while; after that it's quick.</span>
        </div>
      )}
      {d && (
        <div className={dim ? 'rp-dim' : ''}>
          {section !== 'recurring' && <p className="muted small kpi-period">
            <b>{fmtDay(d.period.from)} – {fmtDay(d.period.to)}</b> ({d.period.days} day{d.period.days === 1 ? '' : 's'}{d.period.includesToday ? ', today so far' : d.period.requestedTo > d.period.to ? ', up to yesterday' : ''}) compared with {fmtDay(d.previous.from)} – {fmtDay(d.previous.to)}.
            {dim ? ' Updating…' : ''}
          </p>}
          {d.problems?.length > 0 && (
            <div className="error-note">
              <Icon name="alert" size={16} /> Some of MaidCentral's reports couldn't be read, so parts of this page are missing: {d.problems.map((p) => `${p.report} (${p.message})`).join('; ')}
            </div>
          )}
          <View d={d} A={d.assumptions} onTab={setTab} rec={rec} setRec={setRec} />
        </div>
      )}
      {tab === 'explain' && <Explain data={checked.data?.checked?.length ? checked.data : lastData} A={{ ...DEFAULTS, ...sentA }} />}
    </>
  );
}
