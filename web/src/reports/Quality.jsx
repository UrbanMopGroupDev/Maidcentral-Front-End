// Quality: scorecards, consistency (the same team, at the same time, arriving on time), skips,
// lock-outs and late days.
import { Kpi, Kpis, Insights, SectionTitle, BarChart, Charts, Table, HBars, pct, num, fmtDate, fmtDay } from './ui.jsx';
import { useState } from 'react';
import { Card } from '../ui.jsx';
import QualityTrend from './QualityTrend.jsx';

export default function Quality({ d, months, onError }) {
  const [view, setView] = useState('period');
  const views = (
    <div className="toolbar">
      <div className="chips">
        <button className={view === 'period' ? 'chip on' : 'chip'} onClick={() => setView('period')}>This period</button>
        <button className={view === 'trend' ? 'chip on' : 'chip'} onClick={() => setView('trend')}>Over time</button>
      </div>
    </div>
  );
  if (view === 'trend') return <>{views}<QualityTrend months={months} onError={onError} /></>;
  return <>{views}<QualityPeriod d={d} /></>;
}

function QualityPeriod({ d }) {
  const s = d.scores?.now;
  const sb = d.scores?.before;
  const c = d.consistency;
  const j = d.jobs.now;
  const jb = d.jobs.before;
  return (
    <>
      <Kpis>
        <Kpi label="Scorecard average" value={s?.average != null ? `${s.average} / 4` : '–'} now={s?.average} before={sb?.average} help="Customer scorecards for cleans in the period (MaidCentral's Scorecard Results), compared with the same number of days before." hint={s ? `${num(s.responses)} answers` : null} />
        <Kpi label="Concerns" value={pct(s?.concernShare, 0)} now={s?.concernShare} before={sb?.concernShare} kind="pct" lowerIsBetter tone={s?.concernShare >= 5 ? 'warn' : ''} help="Scorecards of 0–2 (a few concerns, major concerns, considering another company)." hint={s ? `${num(s.concerns)} scorecards` : null} />
        <Kpi label="Answered" value={pct(s?.responseRate, 0)} now={s?.responseRate} before={sb?.responseRate} kind="pct" help="Scorecards answered ÷ sent." hint={s ? `${num(s.responses)} of ${num(s.sent)}` : null} />
        <Kpi label="Usual team" value={pct(c?.sameTeam, 0)} noChange help="Cleans done by the customer's default team (MaidCentral's Consistency)." hint={c ? `${num(c.customers)} customers` : null} />
        <Kpi label="Usual time" value={pct(c?.sameTime, 0)} noChange help="Cleans scheduled at the customer's default start time." />
        <Kpi label="Arrived in the window" value={pct(c?.onTime, 0)} noChange tone={c?.onTime != null && c.onTime < 60 ? 'warn' : ''} help="Arrivals inside the arrival window, from clock-ins." />
        <Kpi label="Cleaners per customer" value={num(c?.cleanersPerCustomer, 1)} noChange help="Different cleaners each customer saw over the cleans MaidCentral looked at." />
        <Kpi label="Skipped visits" value={pct(j?.skipRate)} now={j?.skipRate} before={jb?.skipRate} kind="pct" lowerIsBetter hint={j ? `${num(j.skipped.n)} visits` : null} />
        <Kpi label="Lock-outs" value={num(j?.lockout.n)} now={j?.lockout.n} before={jb?.lockout.n} lowerIsBetter />
        <Kpi label="Late days" value={pct(d.late?.share)} noChange hint={d.late ? `${num(d.late.days)} of ${num(d.late.daysWorked)} days worked` : null} />
      </Kpis>
      <Insights items={d.insights} />

      {s?.responses > 0 && (
        <>
          <SectionTitle help="More detail, comments and each cleaner's scores are on the Scorecards page.">Scorecards</SectionTitle>
          <Charts>
            <Card title="Scores">
              <HBars rows={s.byScore} value={(x) => x.count} label={(x) => `${x.score} · ${x.label}`} format={(v) => num(v)} sub={(x) => (s.responses ? pct((x.count / s.responses) * 100, 0) : '')} />
            </Card>
            {d.scores.trend.length > 1 && <BarChart title="Average by week" rows={d.scores.trend.map((w) => ({ ...w, label: `Week of ${fmtDay(w.week)}` }))} value={(w) => w.average} format={(v) => (v != null ? `${v} / 4` : '–')} tick={(r) => fmtDay(r.week).split(' ')[1]} detail={(w) => `${w.responses} answers`} />}
            {d.scores.themes.length > 0 && (
              <Card title="What concerns mention">
                <HBars rows={d.scores.themes} value={(x) => x.count} label={(x) => x.theme} format={(v) => num(v)} />
              </Card>
            )}
          </Charts>
          <Table title="Customers to follow up" help="Customers who scored a clean 0–2 in the period, worst first." file="scorecard-follow-up" rows={d.scores.followUp} cols={[
            { key: 'customer', label: 'Customer' },
            { key: 'worst', label: 'Lowest', num: true, format: (v) => `${v} / 4` },
            { key: 'lowCount', label: 'Low scores', num: true },
            { key: 'responses', label: 'Answers', num: true },
            { key: 'latest', label: 'Latest', format: (v) => (v ? `${fmtDate(v.jobDate)}: ${v.score ?? '–'} / 4` : '–'), sort: (r) => r.latest?.jobDate, csv: (v) => v?.jobDate },
            { key: 'comment', label: 'What they said', format: (v, r) => <span className="rp-note">{r.low?.[0]?.comment || '–'}</span>, csv: (v, r) => r.low?.[0]?.comment || '' },
          ]} empty="No scorecard of 0–2 in this period." />
        </>
      )}

      {c && (
        <>
          <SectionTitle help="MaidCentral's Consistency report looks at each customer's recent cleans in the period.">Consistency</SectionTitle>
          <Table title="By team" file="consistency-by-team" rows={c.byTeam} sortBy="customers" limit={15} cols={[
            { key: 'team', label: 'Default team' },
            { key: 'customers', label: 'Customers', num: true },
            { key: 'jobs', label: 'Cleans', num: true },
            { key: 'sameTeam', label: 'Usual team', num: true, format: (v) => pct(v, 0) },
            { key: 'sameTime', label: 'Usual time', num: true, format: (v) => pct(v, 0) },
            { key: 'onTime', label: 'In the window', num: true, format: (v) => pct(v, 0) },
            { key: 'cleanersPerCustomer', label: 'Cleaners per customer', num: true, format: (v) => num(v, 1) },
          ]} />
          <Table title="Least consistent customers" help="Customers with 3 or more cleans, fewest by their usual team first." file="least-consistent" rows={c.lowest} limit={20} cols={[
            { key: 'customer', label: 'Customer' },
            { key: 'frequency', label: 'Frequency' },
            { key: 'teams', label: 'Default team' },
            { key: 'jobs', label: 'Cleans', num: true },
            { key: 'sameTeam', label: 'Usual team', num: true, format: (v) => pct(v, 0) },
            { key: 'sameTime', label: 'Usual time', num: true, format: (v) => pct(v, 0) },
            { key: 'onTime', label: 'In the window', num: true, format: (v) => pct(v, 0) },
            { key: 'cleaners', label: 'Cleaners', num: true },
          ]} />
        </>
      )}
    </>
  );
}
