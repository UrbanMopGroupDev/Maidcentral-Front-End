// Overview: the headline numbers for the period, against the period before, and what stands out.
import { Kpi, Kpis, Insights, SectionTitle, BarChart, Columns, Table, $, $2, pct, num, signed$, fmtDay, weekday } from './ui.jsx';

export default function Overview({ d, A, onTab }) {
  const j = d.jobs.now;
  const jb = d.jobs.before;
  const m = d.margin.now;
  const mb = d.margin.before;
  const st = d.staff.now;
  const sb = d.staff.before;
  const s = d.sales.now;
  const sp = d.sales.before;
  const c = d.cancellations.now;
  const cb = d.cancellations.before;
  const sc = d.scores?.now;
  const base = d.base;
  return (
    <>
      <Kpis>
        {base?.last && <Kpi label="Recurring customers" value={num(base.last.customers)} now={base.last.customers} before={base.first.customers} vs={`end of ${base.first.month || base.first.label}`} tone={base.change < 0 ? 'bad' : base.change > 0 ? 'ok' : ''} help="Unique customers with a recurring service that had a visit in the last 5 weeks, against the first month end shown. The Recurring customers tab has them over time, with who joined and who left." hint={base.joined != null ? `+${base.joined} joined · −${base.left} left · ${$(base.last.weekly)}/wk` : null} />}
        <Kpi label="Revenue" value={$(j?.revenue)} now={j?.revenue} before={jb?.revenue} help="Cleans marked Completed or Closed in MaidCentral (its Job Count report), at their price." hint={j ? `${num(j.cleans)} cleans · avg ${$(j.avgClean)}` : null} />
        <Kpi label="Gross margin (est.)" value={pct(m?.margin)} now={m?.margin} before={mb?.margin} kind="pct" tone={m?.margin != null && m.margin < A.targetMargin ? 'warn' : ''} help="Revenue minus paid hours × your wage and the supplies & fees share, from Cost assumptions." hint={m ? `gross profit ${$(m.profit)} · target ${A.targetMargin}%` : 'needs Employee Stats'} />
        <Kpi label="Revenue per paid hour" value={$2(d.perPaidHour.now)} now={d.perPaidHour.now} before={d.perPaidHour.before} tone={d.perPaidHour.now != null && d.perPaidHour.now < A.targetRate ? 'warn' : ''} help="Revenue ÷ cleaners' clocked hours (MaidCentral's Employee Stats), driving and gaps included." hint={st ? `${num(st.clockHours)} paid hours · target ${$(A.targetRate)}` : null} />
        <Kpi label="Time on jobs" value={pct(st?.onJobsShare)} now={st?.onJobsShare} before={sb?.onJobsShare} kind="pct" help="Hours on jobs ÷ paid (clocked) hours. The rest is driving, waiting and gaps between cleans." hint={st ? `${num(st.jobHours)} of ${num(st.clockHours)} hours` : null} />
        <Kpi label="Lost to skips & cancellations" value={$(j?.lost.amount)} now={j?.lost.amount} before={jb?.lost.amount} lowerIsBetter tone={j?.lostShare >= 10 ? 'bad' : j?.lostShare >= 5 ? 'warn' : ''} help="The price of visits that were skipped or cancelled (MaidCentral's Job Count report)." hint={j ? `${pct(j.lostShare)} of booked · ${num(j.lost.n)} visits` : null} />
        <Kpi label="Booked, next 7 days" value={$(d.ahead?.revenue)} now={d.ahead?.revenue} before={d.ahead?.weekAgo} vs="a week ago" help="What's booked for today and the next 6 days, compared with how the same days looked 7 days ago (MaidCentral's Revenue Future)." hint={d.ahead ? `${num(d.ahead.jobs)} cleans` : null} />
        <Kpi label="Recurring change" value={s ? `${signed$(s.netGainWeekly)}/wk` : '–'} now={s?.netGainWeekly} before={sp?.netGainWeekly} kind="pct" noChange tone={s?.netGainWeekly < 0 ? 'bad' : s?.netGainWeekly > 0 ? 'ok' : ''} help="Weekly recurring revenue sold minus lost (MaidCentral's Sales KPI)." hint={s ? `+${s.salesRecurring} sold · −${s.lossRecurring} lost${sp ? ` · before ${signed$(sp.netGainWeekly)}/wk` : ''}` : null} />
        <Kpi label="Leads that became a sale" value={s?.leads ? pct((s.salesTotal / s.leads) * 100, 0) : '–'} now={s?.leads ? (s.salesTotal / s.leads) * 100 : null} before={sp?.leads ? (sp.salesTotal / sp.leads) * 100 : null} kind="pct" help="Sales ÷ new leads in the period (MaidCentral's Sales KPI)." hint={s ? `${num(s.leads)} leads · ${num(s.quotes)} quotes · ${num(s.salesTotal)} sales` : null} />
        <Kpi label="Cancellations" value={num(c?.count)} now={c?.count} before={cb?.count} lowerIsBetter tone={c?.count > (cb?.count || 0) ? 'warn' : ''} help="Service sets cancelled in the period (MaidCentral's Cancelled Service report)." hint={c ? `${$(c.monthlyLost)} a month · ${c.early} in their first 3 months` : null} />
        <Kpi label="Cleaner turnover" value={pct(d.team?.latest12, 0)} noChange tone={d.team?.latest12 >= 60 ? 'warn' : ''} help="MaidCentral's rolling 12-month turnover (Employee Turnover Annual): people who left ÷ average headcount, per year." hint={d.team ? `${num(d.team.headcountNow)} cleaners now · +${num(d.team.hired)} / −${num(d.team.terminated)} in period` : null} />
        <Kpi label="Scorecards" value={sc?.average != null ? `${sc.average} / 4` : '–'} now={sc?.average} before={d.scores?.before?.average} help="Average customer scorecard (0–4) for cleans in the period." hint={sc ? `${num(sc.responses)} answers · ${pct(sc.concernShare, 0)} concerns` : null} />
        <Kpi label="Booked, next 30 days" value={$(d.booked30?.revenue)} noChange help="Everything booked from today for 30 days (MaidCentral's Revenue Production Planning)." hint={d.booked30 ? `${num(d.booked30.jobs)} cleans · ${num(d.booked30.allowedHours)} allowed hours` : null} />
      </Kpis>
      <Insights items={d.insights} onTab={onTab} />
      {d.ahead?.days?.length > 0 && (
        <>
          <SectionTitle help="Booked revenue for each of the next 7 days. Hover a bar for how it looked a week ago.">The week ahead</SectionTitle>
          <Columns>
            <BarChart title="Booked revenue" rows={d.ahead.days.map((x) => ({ ...x, label: `${weekday(x.date)} ${fmtDay(x.date)}` }))} value={(x) => x.revenue} format={(v) => $(v)} tick={(r) => weekday(r.date)} detail={(r) => `a week ago ${$(r.revenueWeekAgo)}`} />
            <Table title="Next 7 days" file="next-7-days" rows={d.ahead.days.filter((x) => x.revenue || x.revenueWeekAgo)} limit={7} cols={[
              { key: 'date', label: 'Day', format: (v) => `${weekday(v)} ${fmtDay(v)}` },
              { key: 'revenue', label: 'Booked', num: true, format: (v) => $(v) },
              { key: 'revenueWeekAgo', label: 'A week ago', num: true, format: (v) => $(v) },
              { key: 'change', label: 'Change', num: true, sort: (r) => r.revenue - r.revenueWeekAgo, format: (v, r) => signed$(r.revenue - r.revenueWeekAgo), csv: (v, r) => r.revenue - r.revenueWeekAgo },
              { key: 'jobs', label: 'Cleans', num: true },
            ]} />
          </Columns>
        </>
      )}
    </>
  );
}
