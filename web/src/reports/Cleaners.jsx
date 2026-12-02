// Cleaners: MaidCentral's Employee Stats per cleaner (days, lates, hours, revenue, scorecards),
// month by month, headcount and turnover (Employee Turnover Annual) and who stays after being
// hired (Employee Turnover).
import { Kpi, Kpis, Insights, SectionTitle, BarChart, Charts, Table, Flags, $, $2, pct, num, fmtDate } from './ui.jsx';

export default function Cleaners({ d, A }) {
  const n = d.now;
  const b = d.before;
  const months = d.months || [];
  const team = d.team;
  return (
    <>
      <Kpis>
        <Kpi label="Cleaners who worked" value={num(n?.cleaners)} now={n?.cleaners} before={b?.cleaners} hint={n ? `${num(n.daysWorked)} days worked` : null} />
        <Kpi label="Paid hours" value={num(n?.clockHours)} now={n?.clockHours} before={b?.clockHours} help="Clocked hours (MaidCentral's Employee Stats)." hint={n ? `${num(n.jobHours)} on jobs` : null} />
        <Kpi label="Time on jobs" value={pct(n?.onJobsShare)} now={n?.onJobsShare} before={b?.onJobsShare} kind="pct" help="Hours on jobs ÷ paid hours, for everyone together." />
        <Kpi label="Revenue per paid hour" value={$2(d.perPaidHour.now)} now={d.perPaidHour.now} before={d.perPaidHour.before} tone={d.perPaidHour.now != null && d.perPaidHour.now < A.targetRate ? 'warn' : ''} help="Revenue (Job Count) ÷ paid hours (Employee Stats)." hint={`target ${$(A.targetRate)}`} />
        <Kpi label="Late days" value={num(n?.late)} now={n?.late} before={b?.late} lowerIsBetter hint={n?.daysWorked ? `${pct((n.late / n.daysWorked) * 100)} of days worked` : null} />
        <Kpi label="Scorecards" value={n?.scoreAverage != null ? `${n.scoreAverage} / 4` : '–'} now={n?.scoreAverage} before={b?.scoreAverage} hint={n ? `${num(n.scorecards.s4 + n.scorecards.s3 + n.scorecards.s2 + n.scorecards.s1 + n.scorecards.s0)} answers · ${pct(n.concernShare, 0)} concerns` : null} />
        <Kpi label="Cleaners now" value={num(team.headcountNow)} noChange help="MaidCentral's Employee Turnover Annual, latest week." hint={team.period ? `+${team.period.hired} hired · −${team.period.terminated} left in period` : null} />
        <Kpi label="Turnover, 12 months" value={pct(team.rolling12, 0)} noChange tone={team.rolling12 >= 60 ? 'warn' : ''} help="MaidCentral's rolling annual turnover (12-month moving average)." hint={team.rolling3 != null ? `last 3 months: ${pct(team.rolling3, 0)} a year` : null} />
      </Kpis>
      <Insights items={d.insights} />

      <Table
        title="Each cleaner"
        help="MaidCentral's Employee Stats for the period, including people who have left. Revenue and revenue per clocked hour are MaidCentral's own per-cleaner figures; efficiency is MaidCentral's measure."
        file="cleaners"
        rows={d.people}
        sortBy="clockHours"
        limit={60}
        cols={[
          { key: 'name', label: 'Cleaner' },
          { key: 'hireDate', label: 'Hired', format: (v) => fmtDate(v), sort: (r) => r.hireDate },
          { key: 'worked', label: 'Days', num: true },
          { key: 'late', label: 'Late', num: true },
          { key: 'off', label: 'Off', num: true },
          { key: 'jobs', label: 'Jobs', num: true },
          { key: 'jobHours', label: 'Job hours', num: true, format: (v) => num(v, 1) },
          { key: 'clockHours', label: 'Paid hours', num: true, format: (v) => num(v, 1) },
          { key: 'onJobs', label: 'On jobs', num: true, format: (v) => pct(v, 0) },
          { key: 'revenue', label: 'Revenue', num: true, format: (v) => $(v) },
          { key: 'revPerClockHour', label: 'Per paid hour', num: true, format: (v) => $2(v) },
          { key: 'efficiency', label: 'Efficiency', num: true, format: (v) => pct(v, 0), help: "MaidCentral's efficiency figure for the cleaner." },
          { key: 'scoreAverage', label: 'Score', num: true, format: (v, r) => (v != null ? `${v} (${r.scorecards})` : '–'), help: 'Average scorecard (0–4) and how many.' },
          { key: 'flags', label: 'Look at', format: (v) => <Flags list={v} />, csv: (v) => (v || []).join('; '), sort: (r) => r.flags.length },
        ]}
      />

      {months.length > 1 && (
        <>
          <SectionTitle>Month by month</SectionTitle>
          <Charts>
            <BarChart title="Revenue per paid hour" rows={months} value={(x) => x.perPaidHour} format={(v) => $2(v)} target={A.targetRate} targetLabel={`Your ${$(A.targetRate)} target`} />
            <BarChart title="Time on jobs" rows={months} value={(x) => x.onJobsShare} format={(v) => pct(v)} detail={(x) => `${num(x.paidHours)} paid hours`} />
            <BarChart title="Cleaners who worked" rows={months} value={(x) => x.cleaners} format={(v) => num(v)} />
          </Charts>
          <Table title="By month" file="cleaners-by-month" rows={[...months].reverse()} limit={13} cols={[
            { key: 'label', label: 'Month', format: (v, r) => `${v}${r.partial ? ' (so far)' : ''}`, sort: (r) => r.from },
            { key: 'cleaners', label: 'Cleaners', num: true },
            { key: 'paidHours', label: 'Paid hours', num: true, format: (v) => num(v) },
            { key: 'jobHours', label: 'Job hours', num: true, format: (v) => num(v) },
            { key: 'onJobsShare', label: 'On jobs', num: true, format: (v) => pct(v) },
            { key: 'perPaidHour', label: 'Per paid hour', num: true, format: (v) => $2(v) },
            { key: 'late', label: 'Late days', num: true },
            { key: 'scoreAverage', label: 'Score', num: true, format: (v) => (v != null ? `${v} / 4` : '–') },
          ]} />
        </>
      )}

      {team.months.length > 1 && (
        <>
          <SectionTitle help="MaidCentral's Employee Turnover Annual, week by week, grouped by month.">Headcount and turnover</SectionTitle>
          <Charts>
            <BarChart title="Cleaners at month end" rows={team.months} value={(x) => x.headcount} format={(v) => num(v)} detail={(x) => `+${x.hired} / −${x.terminated}`} />
            <BarChart title="Turnover, 12-month average" rows={team.months} value={(x) => x.rolling12} format={(v) => pct(v, 0)} />
          </Charts>
        </>
      )}

      {d.cohorts.length > 0 && (
        <Table
          title="Who stays after being hired"
          help="MaidCentral's Employee Turnover: people hired each month and how many quit within 30 days, 90 days, or at all."
          file="hiring-cohorts"
          rows={[...d.cohorts].reverse()}
          limit={13}
          note={d.cohortTotal ? `In total: ${d.cohortTotal.hired} hired, ${d.cohortTotal.quit30} left within 30 days (${pct(d.cohortTotal.quit30Share, 0)}), ${d.cohortTotal.quit90} within 90 days (${pct(d.cohortTotal.quit90Share, 0)}), ${d.cohortTotal.stillHere} still here (${pct(d.cohortTotal.stayShare, 0)}).` : null}
          cols={[
            { key: 'month', label: 'Hired in' },
            { key: 'hired', label: 'Hired', num: true },
            { key: 'quit30', label: 'Left in 30 days', num: true, format: (v, r) => `${v} (${pct(r.quit30Share, 0)})` },
            { key: 'quit90', label: 'In 90 days', num: true, format: (v, r) => `${v} (${pct(r.quit90Share, 0)})` },
            { key: 'quitTotal', label: 'Left in total', num: true },
            { key: 'stillHere', label: 'Still here', num: true, format: (v, r) => `${v} (${pct(r.stayShare, 0)})` },
          ]}
        />
      )}

      <Table title="Left in this period" file="cleaners-left" rows={d.left} sortBy="terminationDate" cols={[
        { key: 'name', label: 'Cleaner' },
        { key: 'hireDate', label: 'Hired', format: (v) => fmtDate(v), sort: (r) => r.hireDate },
        { key: 'terminationDate', label: 'Left', format: (v) => fmtDate(v), sort: (r) => r.terminationDate },
        { key: 'worked', label: 'Days worked', num: true },
        { key: 'scoreAverage', label: 'Score', num: true, format: (v) => (v != null ? `${v} / 4` : '–') },
      ]} empty="Nobody left in this period." />
    </>
  );
}
