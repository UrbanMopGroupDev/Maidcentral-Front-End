// Recurring customers over time: unique recurring customers month by month (as far back as
// MaidCentral has visits) or week by week, with joins, leaves and the frequency mix.
import { useState } from 'react';
import { Insights } from './ui.jsx';
import RecurringBase from './Base.jsx';
import ChurnAudit from './ChurnAudit.jsx';
import ChurnDefinition from './ChurnDefinition.jsx';

const SPANS = { month: [['12', '12 months'], ['24', '2 years'], ['36', '3 years'], ['60', '5 years']], week: [['13', '13 weeks'], ['26', '26 weeks'], ['52', '52 weeks']] };

export default function Recurring({ d, rec, setRec, onError }) {
  const by = d.by || rec.by;
  const [view, setView] = useState('counts');
  const views = (
    <div className="chips">
      <button className={view === 'counts' ? 'chip on' : 'chip'} onClick={() => setView('counts')}>Customer counts</button>
      <button className={view === 'why' ? 'chip on' : 'chip'} onClick={() => setView('why')}>Why customers leave</button>
    </div>
  );
  if (view === 'why') {
    return (
      <>
        <div className="toolbar">{views}</div>
        <ChurnDefinition />
        <ChurnAudit onError={onError} />
      </>
    );
  }
  return (
    <>
      <div className="toolbar">
        {views}
        <div className="chips">
          <button className={rec.by === 'month' ? 'chip on' : 'chip'} onClick={() => setRec({ by: 'month', span: '12' })}>Month by month</button>
          <button className={rec.by === 'week' ? 'chip on' : 'chip'} onClick={() => setRec({ by: 'week', span: '26' })}>Week by week</button>
        </div>
        <div className="chips">
          {SPANS[rec.by].map(([k, label]) => <button key={k} className={rec.span === k ? 'chip on' : 'chip'} onClick={() => setRec({ ...rec, span: k })}>{label}</button>)}
        </div>
      </div>
      {by === 'month' && d.points?.length > 0 && d.points.length <= Number(rec.span) && <p className="muted small kpi-period">Counted from {d.points[0].label.replace('End of', 'the end of')}, the first month with visits in MaidCentral.</p>}
      <ChurnDefinition />
      <Insights items={d.insights} />
      <RecurringBase b={d.summary} frequencies={d.frequencies} unit={by} title={by === 'week' ? 'Unique recurring customers, week by week' : 'Unique recurring customers, month by month'} />
    </>
  );
}
