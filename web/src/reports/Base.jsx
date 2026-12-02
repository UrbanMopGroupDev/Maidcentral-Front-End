// Is the recurring customer base growing or shrinking? The recurring customers at each month end
// (a recurring service with a visit in the 5 weeks before it), who joined and who left between
// month ends, and how much the customers who stayed changed (price or frequency).
import { useState } from 'react';
import { Kpi, Kpis, SectionTitle, BarChart, Charts, Table, $, num, signed$ } from './ui.jsx';

const short = (r) => (r.label.startsWith('Now') ? 'Now' : String(r.month || r.label).split(' ')[0]);
const plus = (v) => (v == null ? '–' : v > 0 ? `+${num(v)}` : '0');
const minus = (v) => (v == null ? '–' : v > 0 ? `−${num(v)}` : '0');
// The count up to yesterday is labelled "Now (Dec 1)" already: no "(so far)" on it.
const forChart = (list) => list.map((r) => ({ ...r, partial: false }));
const customer = { key: 'customer', label: 'Customer' };
const weekly = { key: 'weekly', label: 'A week', num: true, format: (v) => $(v), help: 'The price spread over the weeks between cleans (a $200 clean every 2 weeks is $100 a week).' };

export default function RecurringBase({ b }) {
  const steps = (b?.months || []).slice(1);
  const [pick, setPick] = useState(null);
  if (!b?.months?.length) return null;
  const rows = b.months;
  const step = steps.find((s) => s.label === pick) || steps[steps.length - 1];
  const since = b.first.month || b.first.label;
  return (
    <>
      <SectionTitle help="The recurring customers at each month end: everyone with a recurring service that had a visit in the 5 weeks before it (done, skipped or booked), from MaidCentral's Gross Profit by Service Set. Comparing one month end with the one before shows who joined and who left. A customer who changes frequency or price stays the same customer here, even though MaidCentral records a cancelled service and a new one.">
        Is the recurring customer base growing?
      </SectionTitle>
      <Kpis>
        <Kpi label="Recurring customers now" value={num(b.last.customers)} now={b.last.customers} before={b.first.customers} vs={`end of ${since}`} tone={b.change < 0 ? 'bad' : b.change > 0 ? 'ok' : ''} hint={b.change != null ? `${b.first.customers} at the end of ${since}` : null} />
        <Kpi label="Their weekly value" value={`${$(b.last.weekly)}/wk`} now={b.last.weekly} before={b.first.weekly} vs={`end of ${since}`} hint={`about ${$(b.last.monthly)} a month`} />
        {steps.length > 0 && <Kpi label={`Joined since end of ${since}`} value={plus(b.joined)} noChange tone={b.joined ? 'ok' : ''} hint={`+${$(b.weeklyJoined)}/wk · about ${b.averageJoined} a month`} />}
        {steps.length > 0 && <Kpi label={`Left since end of ${since}`} value={minus(b.left)} noChange tone={b.left ? 'bad' : ''} hint={`−${$(b.weeklyLeft)}/wk · about ${b.averageLeft} a month`} />}
        {steps.length > 0 && <Kpi label="Price & frequency changes" value={`${signed$(b.weeklyChanged)}/wk`} noChange help="For customers who stayed: the change in their weekly value from new prices or a different frequency." hint={`${b.upgrades} up · ${b.downgrades} down`} />}
      </Kpis>
      {rows.length > 1 && (
        <Charts>
          <BarChart title="Recurring customers" rows={forChart(rows)} value={(r) => r.customers} format={(v) => num(v)} tick={short} detail={(r) => `${$(r.weekly)}/wk`} />
          <BarChart title="Joined minus left" rows={forChart(steps)} value={(r) => r.net} format={(v) => `${v > 0 ? '+' : ''}${num(v)}`} tick={short} detail={(r) => `+${r.joined} joined · −${r.left} left`} />
          <BarChart title="Weekly value change" rows={forChart(steps)} value={(r) => r.weeklyNet} format={(v) => `${signed$(v)}/wk`} tick={short} detail={(r) => `+${$(r.weeklyJoined)} new · −${$(r.weeklyLeft)} left · ${signed$(r.weeklyChanged)} changes`} />
        </Charts>
      )}
      <Table title="Month by month" file="recurring-base" rows={[...rows].reverse()} limit={13} cols={[
        { key: 'label', label: 'Counted at', sort: (r) => r.date },
        { key: 'customers', label: 'Recurring customers', num: true },
        { key: 'joined', label: 'Joined', num: true, format: plus },
        { key: 'left', label: 'Left', num: true, format: minus },
        { key: 'net', label: 'Net', num: true, format: (v) => (v == null ? '–' : `${v > 0 ? '+' : ''}${v}`) },
        { key: 'weekly', label: 'Weekly value', num: true, format: (v) => $(v) },
        { key: 'weeklyJoined', label: 'From new', num: true, format: (v) => (v == null ? '–' : v ? `+${$(v)}` : '$0') },
        { key: 'weeklyLeft', label: 'Lost', num: true, format: (v) => (v == null ? '–' : v ? `−${$(v)}` : '$0') },
        { key: 'weeklyChanged', label: 'Changes', num: true, format: (v) => (v == null ? '–' : signed$(v)) },
      ]} />
      {step && (
        <>
          <div className="chips">
            {steps.map((s) => <button key={s.label} className={s === step ? 'chip on' : 'chip'} onClick={() => setPick(s.label)}>{s.partial ? 'This month so far' : s.month}</button>)}
          </div>
          <Table title={`Joined (${step.partial ? 'this month so far' : step.month})`} file="recurring-joined" rows={step.joinedList || []} sortBy="weekly" empty="Nobody joined." cols={[customer, { key: 'frequency', label: 'Frequency' }, { key: 'fee', label: 'Price', num: true, format: (v) => $(v) }, weekly, { key: 'teams', label: 'Team' }, { key: 'source', label: 'Lead source' }]} />
          <Table title={`Left (${step.partial ? 'this month so far' : step.month})`} help="No recurring service with a visit in the 5 weeks before the month end. A customer on a long break shows here and comes back when they return." file="recurring-left" rows={step.leftList || []} sortBy="weekly" empty="Nobody left." cols={[customer, { key: 'frequency', label: 'Frequency' }, { key: 'fee', label: 'Price', num: true, format: (v) => $(v) }, weekly, { key: 'teams', label: 'Team' }, { key: 'source', label: 'Lead source' }]} />
          <Table title={`Changed price or frequency (${step.partial ? 'this month so far' : step.month})`} file="recurring-changed" rows={step.changedList || []} sortBy="change" desc={false} empty="No changes." cols={[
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
