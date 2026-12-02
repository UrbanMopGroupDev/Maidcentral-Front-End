// One-off, temporary: after a deploy, counts unique recurring customers over time on the live
// MaidCentral data (as the Sales Hub user) and logs the totals: month by month back to the first
// month with visits, and week by week for 26 weeks. Counts and weekly values only, never a name.
// Reads only, once per start, until CHECK_UNTIL. Removed once the numbers are reported.
import { reportSection } from './reports.js';
import { localToday } from './geo.js';

const CHECK_UNTIL = '2026-12-09';

export function scheduleReportSelfCheck({ hubUser, delayMs = 100_000 }) {
  if (localToday() > CHECK_UNTIL || process.env.REPORT_SELFCHECK === 'off') return;
  const log = (o) => console.log(`unique-check ${JSON.stringify(o)}`);
  const t = setTimeout(async () => {
    if (!hubUser.signedIn()) return console.log(`unique-check: skipped, the Hub user is ${hubUser.status().state}`);
    console.log('unique-check: start (totals only)');
    for (const q of [{ by: 'month', span: 36 }, { by: 'week', span: 26 }]) {
      try {
        const t0 = Date.now();
        const d = await hubUser.use((mc) => reportSection(mc, 'recurring', q));
        const b = d.summary;
        log({ by: q.by, span: q.span, ms: Date.now() - t0, problems: d.problems.length, problemSample: d.problems.slice(0, 3), firstData: d.firstData, peak: d.peak, low: d.low, first: b?.first, last: b?.last, change: b?.change, changeShare: b?.changeShare, joined: b?.joined, left: b?.left, averageJoined: b?.averageJoined, averageLeft: b?.averageLeft, weeklyChange: b?.weeklyChange, cancelledButStayed: b?.cancelledButStayed });
        const rows = d.points.map((r) => [r.date, r.customers, r.sets, r.joined ?? null, r.left ?? null, Math.round(r.weekly), ...d.frequencies.map((f) => r.frequencies[f])]);
        for (let i = 0; i < rows.length; i += 14) log({ by: q.by, columns: ['date', 'customers', 'services', 'joined', 'left', 'weekly', ...d.frequencies], rows: rows.slice(i, i + 14) });
      } catch (e) {
        log({ by: q.by, error: e.message, stack: String(e.stack || '').split('\n').slice(0, 4).join(' | ') });
      }
    }
    console.log('unique-check: done');
  }, delayMs);
  t.unref?.();
}
