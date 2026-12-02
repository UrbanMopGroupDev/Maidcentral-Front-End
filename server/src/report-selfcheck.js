// One-off, temporary: after a deploy, runs "Why customers leave" on the live MaidCentral data (as
// the Sales Hub user) and logs its totals. Counts only: people who recorded losses are logged as
// "Person 1, 2…" (by how many), never by name; no customer names or notes.
// Reads only, once per start, until CHECK_UNTIL. Removed once the findings are reported.
import { reportSection } from './reports.js';
import { localToday } from './geo.js';

const CHECK_UNTIL = '2026-12-09';

export function scheduleReportSelfCheck({ hubUser, delayMs = 100_000 }) {
  if (localToday() > CHECK_UNTIL || process.env.REPORT_SELFCHECK === 'off') return;
  const log = (o) => console.log(`why-check ${JSON.stringify(o)}`);
  const t = setTimeout(async () => {
    if (!hubUser.signedIn()) return console.log(`why-check: skipped, the Hub user is ${hubUser.status().state}`);
    console.log('why-check: start (totals only)');
    try {
      const t0 = Date.now();
      const d = await hubUser.use((mc) => reportSection(mc, 'churn', { span: 24 }));
      const totals = new Map();
      for (const r of d.rows) for (const [n, c] of Object.entries(r.lostBy)) totals.set(n, (totals.get(n) || 0) + c);
      const alias = new Map([...totals.entries()].sort((a, b) => b[1] - a[1]).map(([n], i) => [n, n === 'Not recorded' ? 'Not recorded' : `Person ${i + 1}`]));
      const anon = (o) => Object.fromEntries(Object.entries(o || {}).map(([n, c]) => [alias.get(n) || 'Person ?', c]));
      log({ ms: Date.now() - t0, problems: d.problems.length, since: d.since });
      for (const [k, g] of Object.entries(d.groups)) if (g) log({ group: k, ...g, lostBy: anon(g.lostBy) });
      for (const r of d.rows) log({ m: r.month, partial: r.partial || undefined, start: r.start, left: r.left, leftCancelled: r.leftCancelled, leftNoCancel: r.leftNoCancel, cameBack: r.cameBack, joined: r.joined, returning: r.returning, cancelled: r.cancelled, other: r.cancelledOther, still: `${r.stillCustomer}/${r.stillCheckable}`, early: r.early, within60: r.within60, lost: r.lost, lostBy: anon(r.lostBy), skipRate: r.skipRate, skipped: r.skipped, visits: r.visits, cancelledVisits: r.cancelledVisits, themes: Object.fromEntries(Object.entries(r.themes).filter(([, n]) => n)) });
      log({ firstLoss: Object.fromEntries([...alias.entries()].map(([n, a]) => [a, d.rows.find((r) => r.lostBy[n])?.month || null])), lastLoss: Object.fromEntries([...alias.entries()].map(([n, a]) => [a, [...d.rows].reverse().find((r) => r.lostBy[n])?.month || null])) });
    } catch (e) {
      log({ error: e.message, stack: String(e.stack || '').split('\n').slice(0, 4).join(' | ') });
    }
    console.log('why-check: done');
  }, delayMs);
  t.unref?.();
}
