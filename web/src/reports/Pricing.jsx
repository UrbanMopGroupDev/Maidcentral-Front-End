// Pricing: revenue per labour hour for each service set (MaidCentral's Gross Profit by Service
// Set: price, revenue and hours on the job), with no assumed costs. Who pays well under your
// usual rate for the time their clean takes, cleans that take longer than allowed, and prices
// unchanged for a year.
import { useState } from 'react';
import { Kpi, Kpis, Insights, SectionTitle, Table, $, $2, num, fmtDate, pct } from './ui.jsx';

const BREAKDOWNS = [['byFrequency', 'Frequency'], ['byZone', 'Zone'], ['byTeam', 'Team'], ['bySource', 'Lead source']];

export default function Pricing({ d }) {
  const [by, setBy] = useState('byFrequency');
  const t = d.totals;
  const customer = { key: 'customer', label: 'Customer' };
  return (
    <>
      <p className="muted small kpi-period">
        From MaidCentral's Gross Profit by Service Set: every service set with cleans in the period, its revenue and the hours cleaners spent on the job. A clean's usual hours are its labour hours ÷ completed cleans. Your usual rate is the revenue per labour hour across all of them.
      </p>
      <Kpis>
        <Kpi label="Your usual rate" value={`${$2(d.usualRate)}/h`} noChange help="Revenue ÷ hours on the job (cleaner-hours), across every service set with labour hours." hint={`${num(t.labourHours)} hours on the job`} />
        <Kpi label="Revenue" value={$(t.revenue)} noChange hint={`${num(t.visits)} cleans · ${num(t.sets)} service sets`} />
        <Kpi label="Well under your rate" value={num(t.belowCount)} noChange tone={t.belowCount ? 'warn' : ''} help="Recurring customers whose clean brings less than 85% of your usual rate per labour hour." hint={t.belowMonthly ? `+${$(t.belowMonthly)} a month at your usual rate` : null} />
        <Kpi label="Takes longer than allowed" value={num(t.slowCount)} noChange tone={t.slowCount ? 'warn' : ''} help="Usual labour hours more than 15% over the allowed hours (2 or more completed cleans)." />
        <Kpi label="Same price 12+ months" value={num(t.staleCount)} noChange hint="recurring customers" />
        <Kpi label="Recurring book" value={`${$(d.book.monthly)}/mo`} noChange help="Recurring service sets cleaned in the period, at their current price and frequency." hint={`${num(d.book.sets)} recurring · avg ${$(d.book.averageFee)} a clean`} />
      </Kpis>
      <Insights items={d.insights} />

      <Table
        title="Well under your usual rate"
        help={`Recurring customers whose clean brings under 85% of your usual ${$2(d.usualRate)} per labour hour. "At your usual rate" = their usual hours × ${$2(d.usualRate)}, rounded up to $5.`}
        file="under-usual-rate"
        rows={d.below}
        sortBy="monthlyBelow"
        empty="No recurring customer is well under your usual rate."
        cols={[
          customer,
          { key: 'frequency', label: 'Frequency' },
          { key: 'teams', label: 'Team' },
          { key: 'fee', label: 'Price now', num: true, format: (v) => $(v) },
          { key: 'perVisitHours', label: 'Usual hours', num: true, format: (v, r) => `${num(v, 1)}${r.allowedHours ? ` / ${num(r.allowedHours, 1)}` : ''}`, help: 'Labour hours per completed clean in the period / allowed hours.' },
          { key: 'perLabourHour', label: 'Per labour hour', num: true, format: (v) => $2(v) },
          { key: 'atUsual', label: 'At your usual rate', num: true, format: (v) => $(v) },
          { key: 'belowUsual', label: 'Difference', num: true, format: (v, r) => `+${$(v)} (${pct((v / r.fee) * 100, 0)})` },
          { key: 'monthlyBelow', label: 'A month', num: true, format: (v) => $(v) },
          { key: 'lastRateChangeDays', label: 'Last change', num: true, format: (v) => (v != null ? `${num(v)} days ago` : '–') },
        ]}
      />

      <SectionTitle>Revenue per labour hour by</SectionTitle>
      <div className="chips">
        {BREAKDOWNS.map(([k, label]) => <button key={k} className={by === k ? 'chip on' : 'chip'} onClick={() => setBy(k)}>{label}</button>)}
      </div>
      <Table title={BREAKDOWNS.find(([k]) => k === by)[1]} file={`rate-${by}`} rows={d[by]} limit={30} sortBy="revenue" cols={[
        { key: 'key', label: BREAKDOWNS.find(([k]) => k === by)[1] },
        { key: 'sets', label: 'Service sets', num: true },
        { key: 'visits', label: 'Cleans', num: true, format: (v) => num(v) },
        { key: 'revenue', label: 'Revenue', num: true, format: (v) => $(v) },
        { key: 'perVisit', label: 'Avg clean', num: true, format: (v) => $(v) },
        { key: 'labourHours', label: 'Labour hours', num: true, format: (v) => num(v) },
        { key: 'perLabourHour', label: 'Per labour hour', num: true, format: (v) => $2(v) },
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
        { key: 'perLabourHour', label: 'Per labour hour', num: true, format: (v) => $2(v) },
      ]} empty="Every recurring price changed within the last year." />

      <Table title="Every service set" file="service-sets" rows={d.sets} limit={20} sortBy="perLabourHour" desc={false} cols={[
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
        { key: 'skipped', label: 'Skipped', num: true },
      ]} />
    </>
  );
}
