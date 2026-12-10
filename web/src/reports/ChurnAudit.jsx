// Why customers leave: what's behind the churn, month by month, and a recent stretch against
// the months before it and the same months a year earlier. Loaded on its own (heavier: two years
// of month-end counts, cancellations, Sales KPI losses and job counts).
import { useState } from 'react';
import { api } from '../api.js';
import { useLoad } from '../hooks.js';
import { ErrorNote, Card } from '../ui.jsx';
import { Insights, SectionTitle, Table, BarChart, Charts, pct, num } from './ui.jsx';

const METRICS = [
  ['churn', 'Monthly churn (left ÷ customers at the start)', (v) => pct(v)],
  ['churnNotBack', 'Churn, leaving out those who came back', (v) => pct(v)],
  ['leftPerMonth', 'Left a month', (v) => num(v, 1)],
  ['joinedPerMonth', 'Joined a month', (v) => num(v, 1)],
  ['leftNoCancelShare', 'Left with no cancellation recorded', (v) => pct(v, 0)],
  ['cameBackShare', 'Left and came back since', (v) => pct(v, 0)],
  ['cancelledPerMonth', 'Recurring cancellations recorded a month', (v) => num(v, 1)],
  ['cancellationsPer100', 'Cancellations per 100 customers', (v) => num(v, 1)],
  ['otherShare', 'Cancellations with "Other" or no reason', (v) => pct(v, 0)],
  ['stillShare', 'Cancellations still a customer 5 weeks later', (v) => pct(v, 0)],
  ['earlyShare', 'Cancellations within 3 months of starting', (v) => pct(v, 0)],
  ['within60Share', 'Cancellations within 60 days (MaidCentral)', (v) => pct(v, 0)],
  ['skipRate', 'Booked visits skipped', (v) => pct(v)],
  ['lostPerMonth', 'Losses recorded a month (Sales KPI)', (v) => num(v, 1)],
];

export default function ChurnAudit({ onError }) {
  const [since, setSince] = useState('');
  const r = useLoad(() => api.reportSection('churn', since ? { since } : {}), `churn|${since}`, onError);
  const d = r.data;
  if (r.error) return <ErrorNote error={r.error} />;
  if (!d) return <div className="loading-card"><b>Reading two years of MaidCentral's reports…</b><span className="muted small">Month-end counts, cancellations, losses and skips. The first time takes a minute.</span></div>;
  const g = d.groups;
  const cols = [['before', g.before], ['recent', g.recent], ['lastYear', g.lastYear]].filter(([, x]) => x);
  const compare = METRICS.map(([key, label, f]) => ({ key, label, ...Object.fromEntries(cols.map(([k, x]) => [k, f(x[key])])) }));
  const themes = Object.keys(g.recent?.themes || {}).map((t) => ({ theme: t, ...Object.fromEntries(cols.map(([k, x]) => [k, x.themes[t] || 0])) })).filter((x) => cols.some(([k]) => x[k]));
  const people = [...new Set(cols.flatMap(([, x]) => Object.keys(x.lostBy)))].map((n) => ({ name: n, ...Object.fromEntries(cols.map(([k, x]) => [k, x.lostBy[n] || 0])) })).sort((a, b) => (b.recent || 0) - (a.recent || 0));
  const groupCols = cols.map(([k, x]) => ({ key: k, label: x.label, num: true }));
  const rows = [...d.rows].reverse();
  return (
    <div className={r.loading ? 'rp-dim' : ''}>
      <div className="toolbar">
        <label className="inline-field">Compare from
          <select value={since || d.since || ''} onChange={(e) => setSince(e.target.value)}>
            {d.months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
        <span className="muted small">to the last full month, against the 6 months before and the same months a year earlier.</span>
      </div>
      <Insights items={d.insights} title="What's behind the churn" />
      <Table title="Side by side" file="churn-compare" rows={compare} limit={20} cols={[{ key: 'label', label: '' }, ...groupCols]} note="Recent months have had less time for customers to come back, so their churn leaving out those who came back will fall a little." />
      <Charts>
        <BarChart title="Monthly churn" rows={d.rows.filter((x) => !x.partial).map((x) => ({ ...x, label: x.month }))} value={(x) => x.churn} format={(v) => pct(v)} detail={(x) => `${x.left} of ${x.start} left · ${x.leftNoCancel} with no cancellation`} />
        <BarChart title="Cancellations recorded" rows={d.rows.filter((x) => !x.partial).map((x) => ({ ...x, label: x.month }))} value={(x) => x.cancelled} format={(v) => num(v)} detail={(x) => `${x.cancelledOther} "Other" · ${x.stillCustomer} still a customer`} />
        <BarChart title="Booked visits skipped" rows={d.rows.filter((x) => !x.partial).map((x) => ({ ...x, label: x.month }))} value={(x) => x.skipRate} format={(v) => pct(v)} detail={(x) => `${x.skipped} of ${x.visits} visits`} />
      </Charts>
      <Table title="Month by month" file="why-customers-leave" rows={rows} limit={24} cols={[
        { key: 'month', label: 'Month', sort: (x) => x.from, format: (v, x) => `${v}${x.partial ? ' (so far)' : ''}` },
        { key: 'start', label: 'Customers at start', num: true },
        { key: 'left', label: 'Left', num: true },
        { key: 'churn', label: 'Churn', num: true, format: (v) => pct(v) },
        { key: 'leftCancelled', label: 'Left, cancelled', num: true, help: 'Left the count with a recurring cancellation recorded from 6 weeks before the month to a week after it.' },
        { key: 'leftNoCancel', label: 'Left, no cancellation', num: true, help: 'Their visits stopped without a cancellation recorded.' },
        { key: 'cameBack', label: 'Came back', num: true },
        { key: 'joined', label: 'Joined', num: true },
        { key: 'cancelled', label: 'Cancellations', num: true, help: "Recurring cancellations dated in the month (MaidCentral's Cancelled Service)." },
        { key: 'cancelledOther', label: '"Other" reason', num: true },
        { key: 'stillCustomer', label: 'Still a customer', num: true, help: 'Cancellations whose customer was still on the books 5 weeks or more later.' },
        { key: 'early', label: 'Under 3 months', num: true },
        { key: 'skipRate', label: 'Skipped', num: true, format: (v) => pct(v) },
        { key: 'lostBy', label: 'Lost, by who signed them up', help: 'Sales KPI\'s "created by" on each recurring loss: who created that customer\'s quote.', format: (v) => Object.entries(v || {}).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} (${c})`).join(', ') || '–', csv: (v) => Object.entries(v || {}).map(([n, c]) => `${n} ${c}`).join('; '), sort: (x) => x.lost },
      ]} />
      <Charts>
        <Table title="What cancellation notes are about" help="Each recurring cancellation's note, sorted into a theme by its words (the notes themselves are on the Customers tab)." file="cancellation-themes" rows={themes} limit={12} cols={[{ key: 'theme', label: 'Theme' }, ...groupCols]} />
        <Table title="Losses by who signed the customer up" help={"Sales KPI's \"created by\" on each recurring loss: the person who created that customer's quote. It shows whose customers left, not who recorded the cancellation (MaidCentral doesn't show that)."} file="losses-by-who-signed-up" rows={people} limit={12} cols={[{ key: 'name', label: 'Person' }, ...groupCols]} />
      </Charts>
      {d.problems?.length > 0 && <Card title="Not read"><p className="small">{d.problems.map((p) => `${p.report}: ${p.message}`).join('; ')}</p></Card>}
      <SectionTitle help="Customers who left: lost after 90 days without a clean and nothing booked, in the month of their cancellation if one was recorded (see How churn is calculated above). Cancellations: MaidCentral's Cancelled Service, recurring service sets only.">How this is worked out</SectionTitle>
    </div>
  );
}
