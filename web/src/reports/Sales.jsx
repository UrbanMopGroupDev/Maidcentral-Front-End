// Sales: MaidCentral's Sales KPI (leads, quotes, sales, losses), by lead source, by person and
// month by month, with the sales and losses of the period listed.
import { Kpi, Kpis, Insights, SectionTitle, BarChart, Charts, Table, HBars, $, pct, num, signed$, fmtDate } from './ui.jsx';
import { Card } from '../ui.jsx';

const rate = (a, b) => (b ? (a / b) * 100 : null);

export default function Sales({ d }) {
  const n = d.now;
  const b = d.before;
  if (!n) return null;
  const months = d.months || [];
  return (
    <>
      <Kpis>
        <Kpi label="New leads" value={num(n.leads)} now={n.leads} before={b?.leads} />
        <Kpi label="Quotes" value={num(n.quotes)} now={n.quotes} before={b?.quotes} hint={`${pct(rate(n.quotes, n.leads), 0)} of leads`} />
        <Kpi label="Sales" value={num(n.salesTotal)} now={n.salesTotal} before={b?.salesTotal} hint={`${n.salesRecurring} recurring · ${n.salesOneTime} one-time`} />
        <Kpi label="Leads that became a sale" value={pct(rate(n.salesTotal, n.leads), 0)} now={rate(n.salesTotal, n.leads)} before={b ? rate(b.salesTotal, b.leads) : null} kind="pct" />
        <Kpi label="Recurring sold" value={`+${$(n.salesRecurringWeekly)}/wk`} now={n.salesRecurringWeekly} before={b?.salesRecurringWeekly} help="Weekly value of new recurring customers (a $200 clean every 2 weeks is $100 a week)." hint={`${n.salesRecurring} customers · about ${$((n.salesRecurringWeekly * 52) / 12)} a month`} />
        <Kpi label="Recurring lost" value={`−${$(n.lossRecurringWeekly)}/wk`} now={n.lossRecurringWeekly} before={b?.lossRecurringWeekly} lowerIsBetter hint={`${n.lossRecurring} customers`} />
        <Kpi label="Net recurring" value={`${signed$(n.netGainWeekly)}/wk`} noChange tone={n.netGainWeekly < 0 ? 'bad' : n.netGainWeekly > 0 ? 'ok' : ''} hint={`${n.netGain > 0 ? '+' : ''}${n.netGain} customers${b ? ` · before ${signed$(b.netGainWeekly)}/wk` : ''}`} />
        <Kpi label="One-time sales" value={$(n.salesOneTimeRevenue)} now={n.salesOneTimeRevenue} before={b?.salesOneTimeRevenue} hint={`${n.salesOneTime} cleans`} />
      </Kpis>
      <Insights items={d.insights} />
      <Charts>
        <Card title="From lead to sale">
          <HBars rows={[{ k: 'Leads', v: n.leads }, { k: 'Quotes', v: n.quotes }, { k: 'Sales', v: n.salesTotal }, { k: 'Recurring', v: n.salesRecurring }]} value={(x) => x.v} label={(x) => x.k} format={(v) => num(v)} sub={(x) => (x.k === 'Leads' || !n.leads ? '' : pct(rate(x.v, n.leads), 0))} />
          <p className="muted small">MaidCentral counts each step when it happens in the period: a sale may come from an earlier lead.</p>
        </Card>
        {months.length > 1 && <BarChart title="Net recurring change a week" rows={months} value={(x) => x.netGainWeekly} format={(v) => `${signed$(v)}/wk`} detail={(x) => `+${x.salesRecurring} / −${x.lossRecurring}`} />}
        {months.length > 1 && <BarChart title="Sales" rows={months} value={(x) => x.salesTotal} format={(v) => num(v)} detail={(x) => `${x.leads} leads`} />}
      </Charts>
      {months.length > 1 && (
        <Table title="By month" file="sales-by-month" rows={[...months].reverse()} limit={13} cols={[
          { key: 'label', label: 'Month', format: (v, r) => `${v}${r.partial ? ' (so far)' : ''}`, sort: (r) => r.from },
          { key: 'leads', label: 'Leads', num: true },
          { key: 'quotes', label: 'Quotes', num: true },
          { key: 'salesRecurring', label: 'Recurring sales', num: true },
          { key: 'salesOneTime', label: 'One-time sales', num: true },
          { key: 'close', label: 'Lead to sale', num: true, sort: (r) => rate(r.salesTotal, r.leads), format: (v, r) => pct(rate(r.salesTotal, r.leads), 0), csv: (v, r) => rate(r.salesTotal, r.leads)?.toFixed(1) },
          { key: 'lossRecurring', label: 'Recurring lost', num: true },
          { key: 'netGainWeekly', label: 'Net a week', num: true, format: (v) => signed$(v) },
        ]} />
      )}
      <SectionTitle help="From each lead, quote, sale and loss MaidCentral recorded in the period, by the customer's lead source.">Where customers come from</SectionTitle>
      <Table title="By lead source" file="sales-by-source" rows={d.bySource} sortBy="sales" cols={[
        { key: 'key', label: 'Lead source' },
        { key: 'leads', label: 'Leads', num: true },
        { key: 'quotes', label: 'Quotes', num: true },
        { key: 'sales', label: 'Sales', num: true },
        { key: 'closeRate', label: 'Lead to sale', num: true, format: (v) => pct(v, 0) },
        { key: 'salesValue', label: 'First clean value', num: true, format: (v) => $(v), help: 'The price of the sales (first clean).' },
        { key: 'lost', label: 'Recurring lost', num: true },
        { key: 'lostWeekly', label: 'Lost a week', num: true, format: (v) => $(v) },
      ]} />
      {d.people.length > 0 && (
        <Table title="By person" help="MaidCentral's own figures for the people who take leads and sell." file="sales-by-person" rows={d.people} sortBy="sales" cols={[
          { key: 'name', label: 'Person' },
          { key: 'leads', label: 'Leads', num: true },
          { key: 'quotes', label: 'Quotes', num: true },
          { key: 'sales', label: 'Sales', num: true },
          { key: 'salesRecurring', label: 'Recurring', num: true },
          { key: 'close', label: 'Lead to sale', num: true, sort: (r) => rate(r.sales, r.leads), format: (v, r) => pct(rate(r.sales, r.leads), 0), csv: (v, r) => rate(r.sales, r.leads)?.toFixed(1) },
          { key: 'revenue', label: 'Sales value', num: true, format: (v) => $(v) },
          { key: 'weekly', label: 'Recurring a week', num: true, format: (v) => $(v) },
          { key: 'lossRecurring', label: 'Recurring lost', num: true },
        ]} />
      )}
      <Table title="Sales in this period" file="sales" rows={d.sold} sortBy="date" cols={[
        { key: 'date', label: 'Date', format: (v) => fmtDate(v) },
        { key: 'customer', label: 'Customer' },
        { key: 'source', label: 'Lead source' },
        { key: 'billRate', label: 'Price', num: true, format: (v) => $(v) },
        { key: 'weekly', label: 'A week', num: true, format: (v, r) => (v && v !== r.billRate ? $(v) : '–'), help: 'For recurring cleans: the price spread over the weeks between cleans.' },
        { key: 'soldBy', label: 'Sold by', format: (v, r) => v || r.createdBy || '–' },
      ]} />
      <Table title="Recurring customers lost" file="lost" rows={d.lost} sortBy="date" cols={[
        { key: 'date', label: 'Date', format: (v) => fmtDate(v) },
        { key: 'customer', label: 'Customer' },
        { key: 'source', label: 'Lead source' },
        { key: 'billRate', label: 'Price', num: true, format: (v) => $(v) },
        { key: 'weekly', label: 'A week', num: true, format: (v) => $(Math.abs(v)) },
      ]} empty="No recurring customer was lost." />
    </>
  );
}
