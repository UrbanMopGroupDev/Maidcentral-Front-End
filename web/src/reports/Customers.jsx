// Customers: who started and who cancelled (and why), who's at risk now, how new recurring
// customers stay, where customers come from, and the top customers.
import { Kpi, Kpis, Insights, SectionTitle, BarChart, Charts, Table, HBars, $, pct, num, fmtDate } from './ui.jsx';
import { Card } from '../ui.jsx';
import { RecurringSummary } from './Base.jsx';

export default function Customers({ d, onTab }) {
  const c = d.cancellations.now;
  const cb = d.cancellations.before;
  const n = d.newCustomers.now;
  const nb = d.newCustomers.before;
  const months = d.months || [];
  return (
    <>
      <RecurringSummary b={d.recurringBase} onOpen={() => onTab('recurring')} />
      <Insights items={d.insights} />
      <SectionTitle>In this period</SectionTitle>
      <Kpis>
        <Kpi label="Customers booked" value={num(d.base.booked)} noChange help="Customers with a next clean booked (MaidCentral's Customer Stats)." hint={`${num(d.base.cleanedLast90)} cleaned in the last 90 days`} />
        <Kpi label="New customers" value={num(n.total)} now={n.total} before={nb.total} help="First cleans in the period (MaidCentral's First Time In Jobs)." hint={`${n.recurring} recurring · ${n.oneTime} one-time`} />
        <Kpi label="Cancelled" value={num(c?.count)} now={c?.count} before={cb?.count} lowerIsBetter help="Service sets cancelled in the period (MaidCentral's Cancelled Service)." hint={c ? `${c.recurring} recurring · ${c.early} in their first 3 months` : null} />
        <Kpi label="Net recurring customers" value={c ? `${n.recurring - c.recurring >= 0 ? '+' : ''}${n.recurring - c.recurring}` : '–'} now={c ? n.recurring - c.recurring : null} before={cb ? nb.recurring - cb.recurring : null} kind="pct" noChange tone={c && n.recurring - c.recurring < 0 ? 'bad' : ''} hint="new recurring − recurring cancelled" />
        <Kpi label="Recurring cancelled" value={pct(d.cancelRate?.now)} noChange help="Recurring cancellations in the period ÷ recurring customers cleaned in the last 60 days plus those who cancelled." hint={d.cancelRate ? `of about ${num(d.cancelRate.base)} recurring customers` : null} />
        <Kpi label="Lost a month" value={$(c?.monthlyLost)} now={c?.monthlyLost} before={cb?.monthlyLost} lowerIsBetter help="What the cancelled recurring customers paid a month (price × cleans a month)." />
        <Kpi label="Recurring book" value={d.book ? `${$(d.book.monthly)}/mo` : '–'} noChange help="Recurring customers cleaned in the last 60 days, at their current price and frequency." hint={d.book ? `${num(d.book.sets)} recurring · avg ${$(d.book.averageFee)}` : null} />
        <Kpi label="Revenue per customer" value={$(d.base.averagePerCustomer)} noChange help="Last 12 months' revenue ÷ customers with any (MaidCentral's Customer Stats)." hint={`top 10% bring ${pct(d.base.topTenShare, 0)}`} />
      </Kpis>

      <Table
        title="At risk now"
        help="Recurring customers cleaned in the last 60 days who haven't cancelled but have no next clean booked, or whose next clean is much later than their usual gap. A recent price rise is shown because it's a common reason to stop."
        file="customers-at-risk"
        rows={d.atRisk}
        sortBy="monthlyValue"
        empty="Every recurring customer has their next clean booked on time."
        cols={[
          { key: 'customer', label: 'Customer' },
          { key: 'reason', label: 'Why' },
          { key: 'frequency', label: 'Frequency' },
          { key: 'teams', label: 'Team' },
          { key: 'lastCleaning', label: 'Last clean', format: (v) => fmtDate(v), sort: (r) => r.lastCleaning },
          { key: 'nextCleaning', label: 'Next clean', format: (v) => (v ? fmtDate(v) : 'none'), sort: (r) => r.nextCleaning || '' },
          { key: 'monthlyValue', label: 'A month', num: true, format: (v) => $(v) },
          { key: 'priceRaised', label: 'Price rise', format: (v) => (v ? `${$(v.from)} → ${$(v.to)} (${fmtDate(v.on)})` : '–'), csv: (v) => (v ? `${v.from}->${v.to} ${v.on}` : ''), sort: (r) => (r.priceRaised ? 1 : 0) },
        ]}
      />

      {c && c.count > 0 && (
        <>
          <SectionTitle help="MaidCentral's Cancelled Service report, with its own reasons and how long the customer had been with you.">Why customers cancel</SectionTitle>
          <Charts>
            <Card title="How long they'd been a customer">
              <HBars rows={c.tenures.filter((x) => x.count)} value={(x) => x.count} label={(x) => x.tenure} format={(v) => num(v)} sub={(x) => pct((x.count / c.count) * 100, 0)} />
            </Card>
            <Card title="Reason given">
              <HBars rows={c.reasons} value={(x) => x.count} label={(x) => x.reason} format={(v) => num(v)} sub={(x) => pct(x.share, 0)} />
            </Card>
          </Charts>
          <Table title="Reason by how long they'd been a customer" file="cancel-reasons" rows={c.reasons} sortBy="count" limit={20} cols={[
            { key: 'reason', label: 'Reason' },
            ...c.tenures.filter((x) => x.count).map(({ tenure: b }) => ({ key: b, label: b, num: true, sort: (r) => r.tenures[b], format: (v, r) => r.tenures[b] || '–', csv: (v, r) => r.tenures[b] })),
            { key: 'count', label: 'Total', num: true },
            { key: 'share', label: 'Share', num: true, format: (v) => pct(v, 0) },
          ]} />
          <Charts>
            <Table title="By team" file="cancel-by-team" rows={c.teams} sortBy="count" limit={12} cols={[{ key: 'team', label: 'Team' }, { key: 'count', label: 'Cancelled', num: true }]} />
            <Table title="By lead source" file="cancel-by-source" rows={c.sources} sortBy="count" limit={12} cols={[{ key: 'source', label: 'Lead source' }, { key: 'count', label: 'Cancelled', num: true }]} />
          </Charts>
        </>
      )}

      {months.length > 1 && (
        <>
          <SectionTitle>Month by month</SectionTitle>
          <Charts>
            <BarChart title="New recurring customers" rows={months} value={(x) => x.newRecurring} format={(v) => num(v)} detail={(x) => `${x.newOneTime} one-time`} />
            <BarChart title="Cancellations" rows={months} value={(x) => x.cancelled} format={(v) => num(v)} detail={(x) => `${$(x.monthlyLost)} a month`} />
            <BarChart title="Net recurring customers" rows={months} value={(x) => x.net} format={(v) => `${v > 0 ? '+' : ''}${num(v)}`} help="New recurring customers minus recurring cancellations." />
          </Charts>
          <Table title="By month" file="customers-by-month" rows={[...months].reverse()} limit={13} cols={[
            { key: 'label', label: 'Month', format: (v, r) => `${v}${r.partial ? ' (so far)' : ''}`, sort: (r) => r.from },
            { key: 'newRecurring', label: 'New recurring', num: true },
            { key: 'newOneTime', label: 'New one-time', num: true },
            { key: 'monthlyGained', label: 'Gained a month', num: true, format: (v) => $(v) },
            { key: 'cancelled', label: 'Cancelled', num: true },
            { key: 'monthlyLost', label: 'Lost a month', num: true, format: (v) => $(v) },
            { key: 'net', label: 'Net recurring', num: true, format: (v) => (v == null ? '–' : `${v > 0 ? '+' : ''}${v}`) },
          ]} />
        </>
      )}

      {d.cohorts.length > 0 && (
        <Table title="Do new recurring customers stay?" help="New recurring customers by the month of their first clean (First Time In Jobs), and how many have a clean booked today (Customer Stats) or have cancelled since." file="customer-cohorts" rows={[...d.cohorts].reverse()} limit={13} cols={[
          { key: 'label', label: 'First clean', format: (v, r) => `${v}${r.partial ? ' (so far)' : ''}`, sort: (r) => r.from },
          { key: 'started', label: 'Started', num: true },
          { key: 'stillBooked', label: 'Booked today', num: true },
          { key: 'cancelled', label: 'Cancelled', num: true },
          { key: 'retained', label: 'Still booked', num: true, format: (v) => pct(v, 0) },
        ]} />
      )}

      <Table title="By lead source" help="All customers in MaidCentral's Customer Stats, by lead source, with this period's new customers and cancellations." file="customers-by-source" rows={d.bySource} sortBy="revenue12" cols={[
        { key: 'source', label: 'Lead source' },
        { key: 'customers', label: 'Customers', num: true },
        { key: 'booked', label: 'Booked now', num: true },
        { key: 'revenue12', label: 'Last 12 months', num: true, format: (v) => $(v) },
        { key: 'newNow', label: 'New', num: true },
        { key: 'cancelledNow', label: 'Cancelled', num: true },
      ]} />

      <Table title="Cancelled in this period" file="cancelled" rows={d.lists.cancelled} sortBy="cancelledOn" cols={[
        { key: 'customer', label: 'Customer' },
        { key: 'cancelledOn', label: 'Cancelled', format: (v) => fmtDate(v) },
        { key: 'reason', label: 'Reason' },
        { key: 'tenure', label: 'Customer for', sort: (r) => r.clientSince, format: (v) => (v && v !== 'Unknown' ? v : '–') },
        { key: 'frequency', label: 'Frequency' },
        { key: 'teams', label: 'Team' },
        { key: 'billRate', label: 'Price', num: true, format: (v) => $(v) },
        { key: 'monthlyValue', label: 'A month', num: true, format: (v) => $(v) },
        { key: 'lastScore', label: 'Last score', num: true, format: (v) => (v != null ? `${v} / 4` : '–') },
        { key: 'source', label: 'Lead source' },
        { key: 'notes', label: 'Notes', format: (v) => (v ? <span className="rp-note">{v}</span> : '–') },
      ]} />

      <Table title="New customers in this period" file="new-customers" rows={d.lists.newCustomers} sortBy="jobDate" cols={[
        { key: 'customer', label: 'Customer' },
        { key: 'jobDate', label: 'First clean', format: (v) => fmtDate(v) },
        { key: 'frequency', label: 'Frequency' },
        { key: 'billRate', label: 'Price', num: true, format: (v) => $(v) },
        { key: 'allowedHours', label: 'Allowed hours', num: true, format: (v) => num(v, 1) },
      ]} />

      <Table title="Top customers" help="By revenue in the last 12 months (MaidCentral's Customer Stats)." file="top-customers" rows={d.top} sortBy="last12" cols={[
        { key: 'name', label: 'Customer' },
        { key: 'last12', label: 'Last 12 months', num: true, format: (v) => $(v) },
        { key: 'allTime', label: 'All time', num: true, format: (v) => $(v) },
        { key: 'startDate', label: 'Customer since', format: (v) => fmtDate(v), sort: (r) => r.startDate },
        { key: 'nextCleaning', label: 'Next clean', format: (v) => (v ? fmtDate(v) : 'none'), sort: (r) => r.nextCleaning || '' },
        { key: 'source', label: 'Lead source' },
      ]} />
    </>
  );
}
