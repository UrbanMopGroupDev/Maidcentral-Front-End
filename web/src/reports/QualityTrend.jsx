// Quality over time: each month's scorecards, consistency, skips, lock-outs, cancelled visits
// and late days. Loaded on its own (Consistency is a slow report, read a month at a time).
import { api } from '../api.js';
import { useLoad } from '../hooks.js';
import { ErrorNote } from '../ui.jsx';
import { Insights, Charts, BarChart, Table, SectionTitle, pct, num } from './ui.jsx';

export default function QualityTrend({ months, onError }) {
  const r = useLoad(() => api.reportSection('qualityTrend', { months }), `qt|${months}`, onError);
  const d = r.data;
  if (r.error) return <ErrorNote error={r.error} />;
  if (!d) return <div className="loading-card"><b>Reading MaidCentral month by month…</b><span className="muted small">Consistency is a slow report: the first time takes a minute or two, then it's kept.</span></div>;
  const m = d.months;
  // Charts: full months only (a month a few days old would swamp the scale); the table has it.
  const full = m.filter((x) => !x.partial);
  const score = (v) => (v == null ? '–' : `${v} / 4`);
  return (
    <div className={r.loading ? 'rp-dim' : ''}>
      <Insights items={d.insights} title="Changes to look at" />
      <SectionTitle help="Scorecards and late days from MaidCentral's Employee Stats (a scorecard counts for each cleaner on the clean); consistency from its Consistency report for each month; skips, lock-outs and cancelled visits from Job Count. The month so far is in the table below.">Month by month</SectionTitle>
      <Charts>
        <BarChart title="Scorecard average" rows={full} value={(x) => x.scoreAverage} format={score} detail={(x) => (x.scorecards != null ? `${num(x.scorecards)} scorecards` : '')} />
        <BarChart title="Scorecards with concerns (0–2)" rows={full} value={(x) => x.concernShare} format={(v) => pct(v)} />
        <BarChart title="Cleans by the usual team" rows={full} value={(x) => x.sameTeam} format={(v) => pct(v)} detail={(x) => (x.consistencyCustomers ? `${num(x.consistencyCustomers)} customers` : '')} />
        <BarChart title="At the usual time" rows={full} value={(x) => x.sameTime} format={(v) => pct(v)} />
        <BarChart title="Arrived in the window" rows={full} value={(x) => x.onTime} format={(v) => pct(v)} />
        <BarChart title="Different cleaners per customer" rows={full} value={(x) => x.cleanersPerCustomer} format={(v) => num(v, 1)} />
        <BarChart title="Booked visits skipped" rows={full} value={(x) => x.skipRate} format={(v) => pct(v)} detail={(x) => `${num(x.skipped)} of ${num(x.visits)}`} />
        <BarChart title="Cancelled visits" rows={full} value={(x) => x.cancelledVisits} format={(v) => num(v)} />
        <BarChart title="Lock-outs" rows={full} value={(x) => x.lockouts} format={(v) => num(v)} />
        <BarChart title="Days late" rows={full} value={(x) => x.lateShare} format={(v) => pct(v)} detail={(x) => (x.late != null ? `${num(x.late)} days` : '')} />
      </Charts>
      <Table title="By month" file="quality-by-month" rows={[...m].reverse()} limit={13} cols={[
        { key: 'label', label: 'Month', sort: (x) => x.from, format: (v, x) => `${v}${x.partial ? ' (so far)' : ''}` },
        { key: 'scoreAverage', label: 'Score', num: true, format: score },
        { key: 'concernShare', label: 'Concerns', num: true, format: (v) => pct(v) },
        { key: 'sameTeam', label: 'Usual team', num: true, format: (v) => pct(v, 0) },
        { key: 'sameTime', label: 'Usual time', num: true, format: (v) => pct(v, 0) },
        { key: 'onTime', label: 'In the window', num: true, format: (v) => pct(v, 0) },
        { key: 'cleanersPerCustomer', label: 'Cleaners per customer', num: true, format: (v) => num(v, 1) },
        { key: 'skipRate', label: 'Skipped', num: true, format: (v) => pct(v) },
        { key: 'cancelledVisits', label: 'Cancelled visits', num: true },
        { key: 'lockouts', label: 'Lock-outs', num: true },
        { key: 'lateShare', label: 'Days late', num: true, format: (v) => pct(v) },
      ]} />
    </div>
  );
}
