// Profit & pricing: each service set's estimated margin from MaidCentral's Gross Profit by
// Service Set (price, labour hours per clean) and the office's costs; who's priced below the
// target, who hasn't had a price change in a year, and whose clean takes longer than allowed.
import { useState } from 'react';
import { Kpi, Kpis, Insights, SectionTitle, Table, $, $2, pct, num, fmtDate } from './ui.jsx';

const BREAKDOWNS = [['byFrequency', 'Frequency'], ['byZone', 'Zone'], ['byTeam', 'Team'], ['bySource', 'Lead source']];

export default function Profit({ d, A }) {
  const [by, setBy] = useState('byFrequency');
  const t = d.totals;
  const keep = Math.max(1 - A.variable / 100 - A.targetMargin / 100, 0.05);
  const customer = { key: 'customer', label: 'Customer' };
  return (
    <>
      <p className="muted small kpi-period">
        From MaidCentral's Gross Profit by Service Set: every service set with cleans in the period. Labour cost = the clean's usual hours (its labour hours ÷ completed cleans in the period)
        {d.paidFactor > 1 ? ` × ${d.paidFactor} for paid time between jobs (paid hours ÷ job hours from Employee Stats)` : ''} × {$2(A.labour * (1 + A.onCost / 100))} an hour.
      </p>
      <Kpis>
        <Kpi label="Revenue" value={$(t.revenue)} noChange hint={`${num(t.visits)} cleans · ${num(t.sets)} service sets`} />
        <Kpi label="Labour hours on jobs" value={num(t.labourHours)} noChange hint={t.labourHours ? `${num(t.labourHours / Math.max(t.visits, 1), 1)} h a clean` : null} />
        <Kpi label="Revenue per labour hour" value={$2(t.perLabourHour)} noChange help="Revenue ÷ hours on the job (cleaner-hours), for service sets with labour hours recorded." />
        <Kpi label="Gross margin (est.)" value={pct(t.margin)} noChange tone={t.margin != null && t.margin < A.targetMargin ? 'warn' : ''} hint={`target ${A.targetMargin}% · profit ${$(t.profit)}`} />
        <Kpi label="Priced below target" value={num(t.reviewCount)} noChange tone={t.reviewCount ? 'warn' : ''} help="Recurring customers whose price is $5 or more below what reaches your target margin for the time their clean takes." hint={t.reviewMonthly ? `+${$(t.reviewMonthly)} a month at the suggested prices` : null} />
        <Kpi label="Same price 12+ months" value={num(t.staleCount)} noChange hint="recurring customers" />
        <Kpi label="Takes longer than allowed" value={num(t.slowCount)} noChange tone={t.slowCount ? 'warn' : ''} help="Usual labour hours more than 15% over the allowed hours (2 or more completed cleans)." />
        <Kpi label="Recurring book" value={`${$(d.book.monthly)}/mo`} noChange help="Recurring service sets cleaned in the period, at their current price and frequency." hint={`${num(d.book.sets)} recurring · avg ${$(d.book.averageFee)} a clean`} />
      </Kpis>
      <Insights items={d.insights} />

      <Table
        title="Price review"
        help={`The price that reaches your ${A.targetMargin}% target = usual hours × paid-time factor × hourly labour ÷ ${Math.round(keep * 100)}% (what's left after the target and supplies & fees), rounded up to $5.`}
        file="price-review"
        rows={d.review}
        sortBy="monthlyGap"
        empty="Every recurring customer is at or above the target for the time their clean takes."
        cols={[
          customer,
          { key: 'frequency', label: 'Frequency' },
          { key: 'teams', label: 'Team' },
          { key: 'fee', label: 'Price now', num: true, format: (v) => $(v) },
          { key: 'perVisitHours', label: 'Usual hours', num: true, format: (v, r) => `${num(v, 1)}${r.allowedHours ? ` / ${num(r.allowedHours, 1)}` : ''}`, help: 'Labour hours per completed clean in the period / allowed hours.' },
          { key: 'margin', label: 'Margin now', num: true, format: (v) => pct(v) },
          { key: 'suggested', label: 'Suggested', num: true, format: (v) => $(v) },
          { key: 'increase', label: 'Increase', num: true, format: (v, r) => `+${$(v)} (${pct((v / r.fee) * 100, 0)})` },
          { key: 'monthlyGap', label: 'A month', num: true, format: (v) => $(v) },
          { key: 'lastRateChangeDays', label: 'Last change', num: true, format: (v) => (v != null ? `${num(v)} days ago` : '–') },
        ]}
      />

      <SectionTitle>Margin by</SectionTitle>
      <div className="chips">
        {BREAKDOWNS.map(([k, label]) => <button key={k} className={by === k ? 'chip on' : 'chip'} onClick={() => setBy(k)}>{label}</button>)}
      </div>
      <Table title={BREAKDOWNS.find(([k]) => k === by)[1]} file={`margin-${by}`} rows={d[by]} limit={30} sortBy="revenue" cols={[
        { key: 'key', label: BREAKDOWNS.find(([k]) => k === by)[1] },
        { key: 'sets', label: 'Service sets', num: true },
        { key: 'visits', label: 'Cleans', num: true, format: (v) => num(v) },
        { key: 'revenue', label: 'Revenue', num: true, format: (v) => $(v) },
        { key: 'labourHours', label: 'Labour hours', num: true, format: (v) => num(v) },
        { key: 'perLabourHour', label: 'Per labour hour', num: true, format: (v) => $2(v) },
        { key: 'profit', label: 'Gross profit (est.)', num: true, format: (v) => $(v) },
        { key: 'margin', label: 'Margin', num: true, format: (v) => pct(v) },
      ]} />

      <Table title="Takes longer than allowed" help="Allowed hours may need updating (or the price, which is usually set from them)." file="longer-than-allowed" rows={d.slow} sortBy="overAllowed" cols={[
        customer,
        { key: 'frequency', label: 'Frequency' },
        { key: 'teams', label: 'Team' },
        { key: 'allowedHours', label: 'Allowed', num: true, format: (v) => num(v, 1) },
        { key: 'perVisitHours', label: 'Usual', num: true, format: (v) => num(v, 1) },
        { key: 'overAllowed', label: 'Over', num: true, format: (v, r) => `+${num(v, 1)} h (${pct((v / r.allowedHours) * 100, 0)})` },
        { key: 'complete', label: 'Cleans', num: true },
        { key: 'fee', label: 'Price', num: true, format: (v) => $(v) },
      ]} empty="No clean takes much longer than its allowed hours." />

      <Table title="Same price for a year or more" file="same-price-12-months" rows={d.stale} sortBy="lastRateChangeDays" cols={[
        customer,
        { key: 'frequency', label: 'Frequency' },
        { key: 'fee', label: 'Price', num: true, format: (v) => $(v) },
        { key: 'rateDate', label: 'Since', format: (v) => fmtDate(v), sort: (r) => r.rateDate },
        { key: 'lastRateChangeDays', label: 'Days', num: true, format: (v) => num(v) },
        { key: 'margin', label: 'Margin (est.)', num: true, format: (v) => pct(v) },
      ]} empty="Every recurring price changed within the last year." />

      <Table title="Every service set" file="service-sets" rows={d.sets} limit={20} sortBy="margin" desc={false} cols={[
        customer,
        { key: 'frequency', label: 'Frequency' },
        { key: 'zone', label: 'Zone' },
        { key: 'teams', label: 'Team' },
        { key: 'source', label: 'Source' },
        { key: 'fee', label: 'Price', num: true, format: (v) => $(v) },
        { key: 'visits', label: 'Cleans', num: true },
        { key: 'revenue', label: 'Revenue', num: true, format: (v) => $(v) },
        { key: 'labourHours', label: 'Labour hours', num: true, format: (v) => num(v, 1) },
        { key: 'perLabourHour', label: 'Per labour hour', num: true, format: (v) => $2(v) },
        { key: 'margin', label: 'Margin (est.)', num: true, format: (v) => pct(v) },
        { key: 'skipped', label: 'Skipped', num: true },
      ]} />
    </>
  );
}
