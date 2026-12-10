// Unique recurring customers over time: each customer counted once at each month end (or week
// end), if they have a recurring service with a visit in the 5 weeks before it (done, skipped
// or booked); who joined and who left between counts, how much those who stayed changed (price
// or frequency), and the frequency mix.
import { useState } from 'react';
import { Kpi, Kpis, SectionTitle, BarChart, Charts, Table, $, num, pct, signed$ } from './ui.jsx';
import { Card } from '../ui.jsx';

const plus = (v) => (v == null ? '–' : v > 0 ? `+${num(v)}` : '0');
const minus = (v) => (v == null ? '–' : v > 0 ? `−${num(v)}` : '0');
const tickOf = (r) => r.tick || (r.label.startsWith('Now') ? 'Now' : String(r.month || r.label).split(' ')[0]);
// The count up to yesterday is labelled "Now (Dec 1)" already: no "(so far)" on it.
const forChart = (list) => list.map((r) => ({ ...r, partial: false }));
const customer = { key: 'customer', label: 'Customer' };
const weekly = { key: 'weekly', label: 'A week', num: true, format: (v) => $(v), help: 'The price spread over the weeks between cleans (a $200 clean every 2 weeks is $100 a week).' };
export const HOW = "Each customer is counted once (however many recurring services or homes they have) if they have a recurring service with a visit in the 5 weeks before the date: done, skipped or booked, so they're on the books. From MaidCentral's Gross Profit by Service Set. Comparing one count with the one before shows who joined and who left. A customer is only lost after 90 days without a clean: a skip, a pause or a long gap between cleans (counted again within 90 days, or with their next clean booked within 90 days of their last) keeps them a customer throughout. A loss with a recurring cancellation recorded around then counts in the month of the cancellation. A customer who changes frequency or price stays the same customer here, even though MaidCentral records a cancelled service and a new one.";

// The short version, for the Customers tab and anywhere else: now, the change, joined and left.
export function RecurringSummary({ b, onOpen }) {
  if (!b?.last) return null;
  const since = b.first.since || `end of ${b.first.month}`;
  return (
    <Card title="Unique recurring customers" actions={onOpen ? <button className="btn ghost sm" onClick={onOpen}>Over time ›</button> : null}>
      <Kpis>
        <Kpi label="Now" value={num(b.last.customers)} now={b.last.customers} before={b.first.customers} vs={since} tone={b.change < 0 ? 'bad' : b.change > 0 ? 'ok' : ''} hint={`${b.first.customers} ${b.first.at || `at the end of ${b.first.month}`}`} />
        <Kpi label="Weekly value" value={`${$(b.last.weekly)}/wk`} now={b.last.weekly} before={b.first.weekly} vs={since} hint={`about ${$(b.last.monthly)} a month`} />
        {b.joined != null && <Kpi label={`Joined since ${since}`} value={plus(b.joined)} noChange tone={b.joined ? 'ok' : ''} hint={`about ${b.averageJoined} a ${b.unit || 'month'}`} />}
        {b.left != null && <Kpi label={`Left since ${since}`} value={minus(b.left)} noChange tone={b.left ? 'bad' : ''} hint={`about ${b.averageLeft} a ${b.unit || 'month'}`} />}
        {b.churn?.last && <Kpi label={`Monthly churn (${b.churn.last.month})`} value={pct(b.churn.last.churn)} now={b.churn.last.churn} before={b.churn.before?.churn} kind="pct" lowerIsBetter help="Recurring customers who left in the month ÷ recurring customers at its start." hint={`avg ${pct(b.churn.average)} a month · ${pct(b.churn.averageNotBack)} not back`} />}
      </Kpis>
    </Card>
  );
}

export default function RecurringBase({ b, frequencies = [], unit = 'month', title = 'Is the recurring customer base growing?' }) {
  const steps = (b?.months || []).slice(1);
  const [pick, setPick] = useState(null);
  if (!b?.months?.length) return null;
  const rows = b.months;
  const step = steps.find((s) => s.label === pick) || steps[steps.length - 1];
  const since = b.first.since || `end of ${b.first.month}`;
  const per = unit === 'week' ? 'week' : 'month';
  const stepName = (s) => (s.partial ? `this ${per} so far` : unit === 'week' ? s.label.toLowerCase() : s.month);
  const freqCols = frequencies.map((f) => ({ key: `f:${f}`, label: f, num: true, sort: (r) => r.frequencies?.[f] ?? 0, format: (v, r) => num(r.frequencies?.[f] ?? 0), csv: (v, r) => r.frequencies?.[f] ?? 0 }));
  return (
    <>
      <SectionTitle help={HOW}>{title}</SectionTitle>
      <Kpis>
        <Kpi label="Unique recurring customers now" value={num(b.last.customers)} now={b.last.customers} before={b.first.customers} vs={since} tone={b.change < 0 ? 'bad' : b.change > 0 ? 'ok' : ''} hint={`${b.first.customers} ${b.first.at || `at the end of ${b.first.month}`}${b.last.sets ? ` · ${num(b.last.sets)} recurring services now` : ''}`} />
        <Kpi label="Their weekly value" value={`${$(b.last.weekly)}/wk`} now={b.last.weekly} before={b.first.weekly} vs={since} hint={`about ${$(b.last.monthly)} a month`} />
        {steps.length > 0 && <Kpi label={`Joined since ${since}`} value={plus(b.joined)} noChange tone={b.joined ? 'ok' : ''} hint={`+${$(b.weeklyJoined)}/wk · about ${b.averageJoined} a ${per}`} />}
        {steps.length > 0 && <Kpi label={`Left since ${since}`} value={minus(b.left)} noChange tone={b.left ? 'bad' : ''} hint={`−${$(b.weeklyLeft)}/wk · about ${b.averageLeft} a ${per}`} />}
        {b.churn?.average != null && <Kpi label={`${per === 'week' ? 'Weekly' : 'Monthly'} churn, average`} value={pct(b.churn.average)} noChange tone={b.churn.average >= (per === 'week' ? 2 : 8) ? 'warn' : ''} help={`Recurring customers who left during the ${per} ÷ recurring customers at its start, averaged over the ${b.churn.steps} full ${per}s shown. "Not back" leaves out those who were counted again later (a break).`} hint={`${pct(b.churn.averageNotBack)} not back since`} />}
        {b.churn?.last && <Kpi label={`${per === 'week' ? 'Last week' : b.churn.last.month}`} value={pct(b.churn.last.churn)} now={b.churn.last.churn} before={b.churn.before?.churn} kind="pct" lowerIsBetter vs={per === 'week' ? 'the week before' : b.churn.before?.month} hint={`${b.churn.last.left} of ${b.churn.last.start} left${b.churn.last.cameBack ? ` · ${b.churn.last.cameBack} back since` : ''}`} />}
        {steps.length > 0 && <Kpi label="Price & frequency changes" value={`${signed$(b.weeklyChanged)}/wk`} noChange help="For customers who stayed: the change in their weekly value from new prices or a different frequency." hint={`${b.upgrades} up · ${b.downgrades} down`} />}
        {steps.length > 0 && b.returning != null && <Kpi label="New vs returning" value={`${num(b.brandNew)} new`} noChange help="Of the customers who joined: brand new ones, and returning ones who had been recurring customers at an earlier count (back after a break)." hint={`${num(b.returning)} returning`} />}
      </Kpis>
      {rows.length > 1 && (
        <Charts>
          <BarChart title="Unique recurring customers" rows={forChart(rows)} value={(r) => r.customers} format={(v) => num(v)} tick={tickOf} detail={(r) => `${$(r.weekly)}/wk${r.sets ? ` · ${num(r.sets)} services` : ''}`} />
          <BarChart title={`${per === 'week' ? 'Weekly' : 'Monthly'} churn`} rows={forChart(steps.filter((s) => !s.partial))} value={(r) => r.churn} format={(v) => pct(v)} tick={tickOf} detail={(r) => `${r.left} of ${r.start} left · ${pct(r.churnNotBack)} not back`} />
          <BarChart title="Joined minus left" rows={forChart(steps)} value={(r) => r.net} format={(v) => `${v > 0 ? '+' : ''}${num(v)}`} tick={tickOf} detail={(r) => `+${r.joined} joined · −${r.left} left`} />
          <BarChart title="Weekly value" rows={forChart(rows)} value={(r) => r.weekly} format={(v) => `${$(v)}/wk`} tick={tickOf} detail={(r) => (r.weeklyNet != null ? `${signed$(r.weeklyNet)} on the count before` : '')} />
        </Charts>
      )}
      <Table title={unit === 'week' ? 'Week by week' : 'Month by month'} file={`recurring-customers-by-${per}`} rows={[...rows].reverse()} limit={unit === 'week' ? 14 : 13} cols={[
        { key: 'label', label: 'Counted at', sort: (r) => r.date },
        { key: 'customers', label: 'Unique customers', num: true },
        { key: 'sets', label: 'Recurring services', num: true, help: 'Recurring service sets: a customer with two homes or two services has two.' },
        { key: 'joined', label: 'Joined', num: true, format: plus },
        { key: 'returning', label: 'Returning', num: true, format: (v) => (v == null ? '–' : num(v)), help: 'Of those who joined: customers who had been recurring at an earlier count (back after a break).' },
        { key: 'left', label: 'Left', num: true, format: minus },
        { key: 'cameBack', label: 'Back since', num: true, format: (v) => (v == null ? '–' : num(v)), help: 'Of those who left: customers counted again at a later count.' },
        { key: 'net', label: 'Net', num: true, format: (v) => (v == null ? '–' : `${v > 0 ? '+' : ''}${v}`) },
        { key: 'churn', label: 'Churn', num: true, format: (v, r) => (v == null ? '–' : `${pct(v)}${r.partial ? ' (so far)' : ''}`), help: 'Left ÷ customers at the count before.' },
        { key: 'churnNotBack', label: 'Not back', num: true, format: (v) => (v == null ? '–' : pct(v)), help: 'Left and not counted again since ÷ customers at the count before.' },
        ...freqCols,
        { key: 'weekly', label: 'Weekly value', num: true, format: (v) => $(v) },
        { key: 'weeklyJoined', label: 'From new', num: true, format: (v) => (v == null ? '–' : v ? `+${$(v)}` : '$0') },
        { key: 'weeklyLeft', label: 'Lost', num: true, format: (v) => (v == null ? '–' : v ? `−${$(v)}` : '$0') },
        { key: 'weeklyChanged', label: 'Changes', num: true, format: (v) => (v == null ? '–' : signed$(v)) },
      ]} />
      {step && (
        <>
          <SectionTitle>Who joined and who left</SectionTitle>
          <div className="chips">
            {steps.map((s) => <button key={s.label} className={s === step ? 'chip on' : 'chip'} onClick={() => setPick(s.label)}>{s.partial ? `This ${per} so far` : unit === 'week' ? s.tick : s.month}</button>)}
          </div>
          <Table title={`Joined (${stepName(step)})`} file="recurring-joined" rows={step.joinedList || []} sortBy="weekly" empty="Nobody joined." cols={[customer, { key: 'returning', label: 'New or returning', format: (v) => (v ? 'Returning' : 'New'), csv: (v) => (v ? 'returning' : 'new') }, { key: 'frequency', label: 'Frequency' }, { key: 'fee', label: 'Price', num: true, format: (v) => $(v) }, weekly, { key: 'teams', label: 'Team' }, { key: 'source', label: 'Lead source' }]} />
          <Table title={`Left (${stepName(step)})`} help="Lost in this period: no clean for 90 days (nothing booked), dated by their cancellation if one was recorded. Skips and breaks under 90 days don't show here; 'Back since' says if they came back later." file="recurring-left" rows={step.leftList || []} sortBy="weekly" empty="Nobody left." cols={[customer, { key: 'cameBack', label: 'Back since', format: (v) => (v ? 'Yes' : '–'), csv: (v) => (v ? 'yes' : '') }, { key: 'frequency', label: 'Frequency' }, { key: 'fee', label: 'Price', num: true, format: (v) => $(v) }, weekly, { key: 'teams', label: 'Team' }, { key: 'source', label: 'Lead source' }]} />
          <Table title={`Changed price or frequency (${stepName(step)})`} file="recurring-changed" rows={step.changedList || []} sortBy="change" desc={false} empty="No changes." cols={[
            customer,
            { key: 'beforeFrequency', label: 'Before', format: (v, r) => `${v} · ${$(r.beforeFee)}` },
            { key: 'frequency', label: 'Now', format: (v, r) => `${v} · ${$(r.fee)}` },
            { key: 'change', label: 'Change a week', num: true, format: (v) => signed$(v) },
          ]} />
        </>
      )}
    </>
  );
}
