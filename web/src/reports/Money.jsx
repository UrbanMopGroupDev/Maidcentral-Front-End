// Money: revenue, what skips and cancellations cost, gross margin, recurring revenue gained and
// lost, and what's booked ahead.
import { Kpi, Kpis, Insights, SectionTitle, BarChart, Charts, Table, HBars, $, $2, pct, num, signed$, fmtDay, fmtDate, weekday } from './ui.jsx';
import { Card } from '../ui.jsx';

export default function Money({ d, A }) {
  const n = d.now;
  const b = d.before;
  const m = d.margin.now;
  const mb = d.margin.before;
  const months = d.months || [];
  const rec = d.recurring;
  return (
    <>
      <Kpis>
        <Kpi label="Revenue" value={$(n.revenue)} now={n.revenue} before={b.revenue} help="Cleans marked Completed or Closed, at their price (MaidCentral's Job Count report)." hint={`${num(n.cleans)} cleans · avg ${$(n.avgClean)}`} />
        <Kpi label="Booked" value={$(n.booked.amount)} now={n.booked.amount} before={b.booked.amount} help="Every visit on the books in the period: done, not closed yet, skipped, cancelled or locked out. Moved visits count once, on their new date." hint={`${num(n.booked.n)} visits`} />
        <Kpi label="Skipped" value={$(n.skipped.amount)} now={n.skipped.amount} before={b.skipped.amount} lowerIsBetter tone={n.skipShare >= 10 ? 'bad' : n.skipShare >= 5 ? 'warn' : ''} hint={`${num(n.skipped.n)} visits · ${pct(n.skipShare)} of booked`} />
        <Kpi label="Cancelled" value={$(n.cancelled.amount)} now={n.cancelled.amount} before={b.cancelled.amount} lowerIsBetter hint={`${num(n.cancelled.n)} visits · ${pct(n.cancelShare)} of booked`} />
        <Kpi label="Revenue per working day" value={$(n.perWorkDay)} now={n.perWorkDay} before={b.perWorkDay} hint={`${n.workDays} days with cleans`} />
        <Kpi label="Gross margin (est.)" value={pct(m?.margin)} now={m?.margin} before={mb?.margin} kind="pct" tone={m?.margin != null && m.margin < A.targetMargin ? 'warn' : ''} help="(Revenue − paid hours × wage − supplies & fees) ÷ revenue, from your Cost assumptions." hint={m ? `target ${A.targetMargin}%` : 'needs Employee Stats'} />
        <Kpi label="Gross profit (est.)" value={$(m?.profit)} now={m?.profit} before={mb?.profit} hint={m ? `labour ${$(m.labour)} · supplies & fees ${$(m.variable)}` : null} />
        <Kpi label="Paid hours" value={num(d.paidHours.now)} now={d.paidHours.now} before={d.paidHours.before} lowerIsBetter={false} help="Cleaners' clocked hours in the period (MaidCentral's Employee Stats)." hint={d.paidHours.now ? `${$2(n.revenue / d.paidHours.now)} revenue per hour` : null} />
        {n.pending.n > 0 && <Kpi label="Not closed yet" value={num(n.pending.n)} noChange help="Visits in the period still Pending in MaidCentral: not counted as revenue until they're completed or closed." hint={$(n.pending.amount)} />}
        {n.lockout.n > 0 && <Kpi label="Lock-outs" value={num(n.lockout.n)} now={n.lockout.n} before={b.lockout.n} lowerIsBetter hint={$(n.lockout.amount)} />}
      </Kpis>
      <Insights items={d.insights} />

      {months.length > 1 && (
        <>
          <SectionTitle help="Each month from MaidCentral's Job Count report; margin and revenue per paid hour use its Employee Stats for the month. The current month is so far (lighter bar).">Month by month</SectionTitle>
          <Charts>
            <BarChart title="Revenue" rows={months} value={(x) => x.revenue} format={(v) => $(v)} detail={(x) => `${num(x.cleans)} cleans`} />
            <BarChart title="Gross margin (est.)" rows={months} value={(x) => x.margin} format={(v) => pct(v)} target={A.targetMargin} targetLabel={`Your ${A.targetMargin}% target`} help={`The line is your ${A.targetMargin}% target.`} />
            <BarChart title="Lost to skips & cancellations" rows={months} value={(x) => x.lostShare} format={(v) => pct(v)} help="Skipped and cancelled visits' price ÷ everything booked." detail={(x) => $(x.skipped + x.cancelled)} />
            <BarChart title="Revenue per paid hour" rows={months} value={(x) => x.perPaidHour} format={(v) => $2(v)} target={A.targetRate} targetLabel={`Your ${$(A.targetRate)} target`} />
          </Charts>
          <Table title="By month" file="money-by-month" rows={[...months].reverse()} limit={13} cols={[
            { key: 'label', label: 'Month', format: (v, r) => `${v}${r.partial ? ' (so far)' : ''}`, sort: (r) => r.from },
            { key: 'revenue', label: 'Revenue', num: true, format: (v) => $(v) },
            { key: 'cleans', label: 'Cleans', num: true, format: (v) => num(v) },
            { key: 'avgClean', label: 'Avg clean', num: true, format: (v) => $(v) },
            { key: 'booked', label: 'Booked', num: true, format: (v) => $(v) },
            { key: 'skipped', label: 'Skipped', num: true, format: (v) => $(v) },
            { key: 'cancelled', label: 'Cancelled', num: true, format: (v) => $(v) },
            { key: 'lostShare', label: 'Lost %', num: true, format: (v) => pct(v) },
            { key: 'paidHours', label: 'Paid hours', num: true, format: (v) => num(v) },
            { key: 'perPaidHour', label: 'Per paid hour', num: true, format: (v) => $2(v) },
            { key: 'labour', label: 'Labour (est.)', num: true, format: (v) => $(v) },
            { key: 'profit', label: 'Gross profit (est.)', num: true, format: (v) => $(v) },
            { key: 'margin', label: 'Margin', num: true, format: (v) => pct(v) },
          ]} />
        </>
      )}

      {d.daily.length > 1 && (
        <>
          <SectionTitle>Day by day</SectionTitle>
          <Charts>
            <BarChart title="Revenue each day" rows={d.daily.map((x) => ({ ...x, label: `${weekday(x.date)} ${fmtDay(x.date)}` }))} value={(x) => x.revenue} format={(v) => $(v)} tick={(r) => fmtDay(r.date).split(' ')[1]} detail={(x) => `${x.cleans} cleans${x.skipped ? ` · skipped ${$(x.skipped)}` : ''}`} />
            {d.weekdays.length > 0 && (
              <Card title="Average day">
                <HBars rows={d.weekdays} value={(w) => w.averageRevenue} label={(w) => w.day} sub={(w) => `${num(w.averageCleans, 1)} cleans`} format={(v) => $(v)} />
                <p className="muted small">Average revenue on the days with cleans, by weekday.</p>
              </Card>
            )}
          </Charts>
        </>
      )}

      {rec && (
        <>
          <SectionTitle help="MaidCentral's Revenue by Week: recurring service sets started and ended each week, in weekly revenue (a $200 clean every 2 weeks is $100 a week).">Recurring revenue gained and lost ({rec.year})</SectionTitle>
          <Kpis>
            <Kpi label="Gained in period" value={`${signed$(rec.period.gainedWeekly)}/wk`} noChange hint={`${num(rec.period.gained)} recurring services`} />
            <Kpi label="Lost in period" value={`${signed$(-rec.period.lostWeekly)}/wk`} noChange hint={`${num(rec.period.lost)} recurring services`} />
            <Kpi label="Net in period" value={`${signed$(rec.period.netWeekly)}/wk`} noChange tone={rec.period.netWeekly < 0 ? 'bad' : rec.period.netWeekly > 0 ? 'ok' : ''} hint={`about ${signed$((rec.period.netWeekly * 52) / 12)} a month`} />
            <Kpi label={`Net in ${rec.year} so far`} value={`${signed$(rec.yearToDate.netWeekly)}/wk`} noChange tone={rec.yearToDate.netWeekly < 0 ? 'bad' : ''} hint={`+${num(rec.yearToDate.gained)} / −${num(rec.yearToDate.lost)} services`} />
          </Kpis>
          <Charts>
            <BarChart title="Net weekly revenue change, by week" rows={rec.weeks.filter((w) => w.weekStart).map((w) => ({ ...w, label: fmtDay(w.weekStart) }))} value={(w) => w.netWeekly} format={(v) => `${signed$(v)}/wk`} tick={(r) => r.label.split(' ')[0]} detail={(w) => `+${w.gained} / −${w.lost}`} />
          </Charts>
          <Table title="Weeks" file="recurring-by-week" rows={[...rec.weeks].reverse()} limit={8} cols={[
            { key: 'weekStart', label: 'Week of', format: (v, r) => (v ? fmtDate(v) : r.label), sort: (r) => r.weekStart },
            { key: 'gained', label: 'Gained', num: true },
            { key: 'gainedWeekly', label: 'Gained a week', num: true, format: (v) => $(v) },
            { key: 'lost', label: 'Lost', num: true },
            { key: 'lostWeekly', label: 'Lost a week', num: true, format: (v) => $(v) },
            { key: 'netWeekly', label: 'Net a week', num: true, format: (v) => signed$(v) },
          ]} />
        </>
      )}

      {(d.ahead || d.plan) && <SectionTitle>Ahead</SectionTitle>}
      {d.ahead && (
        <Table title="Next 7 days" help="Booked now and how the same day looked 7 days ago (MaidCentral's Revenue Future). Days with nothing booked are left out." file="next-7-days" rows={d.ahead.days.filter((x) => x.revenue || x.revenueWeekAgo)} limit={7} cols={[
          { key: 'date', label: 'Day', format: (v) => `${weekday(v)} ${fmtDay(v)}` },
          { key: 'revenue', label: 'Booked', num: true, format: (v) => $(v) },
          { key: 'revenueWeekAgo', label: 'A week ago', num: true, format: (v) => $(v) },
          { key: 'change', label: 'Change', num: true, sort: (r) => r.revenue - r.revenueWeekAgo, format: (v, r) => signed$(r.revenue - r.revenueWeekAgo), csv: (v, r) => r.revenue - r.revenueWeekAgo },
          { key: 'jobs', label: 'Cleans', num: true },
          { key: 'jobsWeekAgo', label: 'A week ago', num: true },
        ]} />
      )}
      {d.plan && (
        <>
          <Kpis>
            <Kpi label="Booked, next 30 days" value={$(d.plan.next30.revenue)} noChange hint={`${num(d.plan.next30.jobs)} cleans · ${num(d.plan.next30.allowedHours)} allowed hours`} />
            <Kpi label="Open hours, next 7 days" value={num(d.plan.next7.openHours)} noChange help="Cleaner-hours on the schedule with no job yet (MaidCentral's unused hours), on days the schedule is set." hint={`${d.plan.next7.staffedDays} days staffed so far`} />
            <Kpi label="Schedule set until" value={fmtDay(d.plan.next30.lastStaffedDay)} noChange help="The last day in the next 30 with cleaners' hours on MaidCentral's schedule." />
          </Kpis>
          <Table title="Next 30 days" help="MaidCentral's Revenue Production Planning: what's booked each day, its allowed hours, and the cleaner-hours on the schedule. Days without the schedule set show no scheduled hours yet; days with nothing booked are left out." file="next-30-days" rows={d.plan.days.filter((x) => x.pendingJobs || x.scheduledHours)} limit={14} cols={[
            { key: 'date', label: 'Day', format: (v) => `${weekday(v)} ${fmtDay(v)}` },
            { key: 'pendingJobs', label: 'Cleans', num: true },
            { key: 'revenue', label: 'Booked', num: true, format: (v) => $(v) },
            { key: 'allowedHours', label: 'Allowed hours', num: true, format: (v) => num(v, 1) },
            { key: 'scheduledHours', label: 'Scheduled hours', num: true, format: (v) => (v ? num(v, 1) : '–') },
            { key: 'unusedHours', label: 'Open hours', num: true, format: (v, r) => (r.scheduledHours ? num(v, 1) : '–') },
          ]} />
        </>
      )}
      {d.past?.length > 0 && (
        <Table title="Last 7 days" help="MaidCentral's Revenue Past (as on its Kiosk). Days with no cleans are left out." file="last-7-days" rows={[...d.past].reverse().filter((x) => x.revenue || x.jobs)} limit={7} cols={[
          { key: 'date', label: 'Day', format: (v) => `${weekday(v)} ${fmtDay(v)}` },
          { key: 'revenue', label: 'Revenue', num: true, format: (v) => $(v) },
          { key: 'jobs', label: 'Cleans', num: true },
        ]} />
      )}
    </>
  );
}
