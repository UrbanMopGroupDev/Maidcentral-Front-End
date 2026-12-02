// One-off, temporary: after a deploy, counts unique recurring customers month by month (5 years)
// and week by week on the live MaidCentral data (as the Sales Hub user) and logs the totals with
// monthly churn, returning customers and customers who came back. Counts only, never a name.
// Reads only, once per start, until CHECK_UNTIL. Removed once the numbers are reported.
import { reportSection } from './reports.js';
import { localToday } from './geo.js';

const CHECK_UNTIL = '2026-12-09';

export function scheduleReportSelfCheck({ hubUser, delayMs = 100_000 }) {
  if (localToday() > CHECK_UNTIL || process.env.REPORT_SELFCHECK === 'off') return;
  const log = (o) => console.log(`churn-check ${JSON.stringify(o)}`);
  const t = setTimeout(async () => {
    if (!hubUser.signedIn()) return console.log(`churn-check: skipped, the Hub user is ${hubUser.status().state}`);
    console.log('churn-check: start (totals only)');
    for (const q of [{ by: 'month', span: 60 }, { by: 'week', span: 26 }]) {
      try {
        const t0 = Date.now();
        const d = await hubUser.use((mc) => reportSection(mc, 'recurring', q));
        const b = d.summary;
        log({ by: q.by, ms: Date.now() - t0, problems: d.problems.length, first: b?.first && [b.first.date, b.first.customers], last: b?.last && [b.last.date, b.last.customers, Math.round(b.last.weekly)], churn: b?.churn, returning: b?.returning, brandNew: b?.brandNew, cameBack: b?.cameBack, joined: b?.joined, left: b?.left });
        const rows = d.points.map((r) => [r.date, r.customers, r.joined ?? null, r.returning ?? null, r.left ?? null, r.cameBack ?? null, r.churn ?? null, r.churnNotBack ?? null]);
        for (let i = 0; i < rows.length; i += 16) log({ by: q.by, columns: ['date', 'customers', 'joined', 'returning', 'left', 'cameBack', 'churn', 'churnNotBack'], rows: rows.slice(i, i + 16) });
      } catch (e) {
        log({ by: q.by, error: e.message, stack: String(e.stack || '').split('\n').slice(0, 4).join(' | ') });
      }
    }
    console.log('churn-check: done');
  }, delayMs);
  t.unref?.();
}
