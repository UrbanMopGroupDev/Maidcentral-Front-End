// One-off, temporary: monthly churn on live MaidCentral data under the old rule (raw month-end
// counts) and the new one (settled: 90-day breaks, booked next clean, loss dated by its
// cancellation), as the Sales Hub user. Logs counts only: no customer names. Reads only, once per
// start, until CHECK_UNTIL. Removed once reported.
import { monthBlocks, basePoints, recurringMembers, settleMembers, baseTrend, BASE_WINDOW, addDays } from './reports.js';
import * as R from './mc-reports.js';
import { localToday } from './geo.js';

const CHECK_UNTIL = '2026-12-12';

export function scheduleChurnCheck({ hubUser, delayMs = 90_000 }) {
  if (localToday() > CHECK_UNTIL || process.env.REPORT_SELFCHECK === 'off') return;
  const log = (o) => console.log(`churn-check ${JSON.stringify(o)}`);
  const t = setTimeout(async () => {
    if (!hubUser.signedIn()) return console.log(`churn-check: skipped, the Hub user is ${hubUser.status().state}`);
    console.log('churn-check: start (counts only)');
    const t0 = Date.now();
    try {
      await hubUser.use((mc) => run(mc, log));
    } catch (e) {
      log({ error: e.message, stack: String(e.stack || '').split('\n').slice(0, 4).join(' | ') });
    }
    console.log(`churn-check: done in ${Math.round((Date.now() - t0) / 1000)} s`);
  }, delayMs);
  t.unref?.();
}

export async function run(mc, log) {
  const today = localToday();
  const points = basePoints(monthBlocks(today, 13), today);
  const windows = await Promise.all(points.map((p) => R.serviceSets(mc, addDays(p.date, -(BASE_WINDOW - 1)), p.date).catch(() => null)));
  const raw = points.map((p, i) => (windows[i] ? { ...p, members: recurringMembers(windows[i].sets) } : null)).filter(Boolean);
  const [cancels, base] = await Promise.all([R.cancellations(mc, addDays(raw[0].date, -60), today), R.customerBase(mc)]);
  const settled = settleMembers(raw, { cancellations: cancels.list, customers: base.customers, today });
  const before = baseTrend(raw);
  const after = baseTrend(settled);
  log({ today, points: raw.length, unreadMonths: points.length - raw.length, cancellations: cancels.list.length, customerStats: base.customers.length });
  for (let i = 1; i < after.length; i++) {
    const b = before[i];
    const a = after[i];
    log({ month: a.month, partial: !!a.partial, old: { start: b.start, left: b.left, churn: b.churn, end: b.customers }, new: { start: a.start, left: a.left, churn: a.churn, end: a.customers, joined: a.joined, returning: a.returning } });
  }
  // Where November's old leavers went under the new rule (counts only).
  const nov = after.findIndex((r) => /^Nov 2026/.test(r.month || ''));
  if (nov > 0) {
    const oldLeft = before[nov].leftList.map((x) => R.personKey(x.customer));
    const newLeft = new Set(after[nov].leftList.map((x) => R.personKey(x.customer)));
    const earlier = new Set(after.slice(1, nov).flatMap((r) => r.leftList.map((x) => R.personKey(x.customer))));
    const last = settled[settled.length - 1].members;
    const novEnd = settled[nov].members;
    const out = { oldLeftNov: oldLeft.length, stillLeftNov: 0, movedEarlier: 0, customerNow: 0, customerAtEndNovOnly: 0, other: 0, keptBy: { cameBackWithin90: 0, bookedNext: 0, cancelledLater: 0 } };
    for (const k of oldLeft) {
      if (newLeft.has(k)) out.stillLeftNov += 1;
      else if (earlier.has(k)) out.movedEarlier += 1;
      else if (last.has(k)) {
        out.customerNow += 1;
        const m = last.get(k);
        if (m.bookedNext) out.keptBy.bookedNext += 1;
        else out.keptBy.cameBackWithin90 += 1;
      } else if (novEnd.has(k)) {
        out.customerAtEndNovOnly += 1;
        if (novEnd.get(k).cancelledOn) out.keptBy.cancelledLater += 1;
      } else out.other += 1;
    }
    log({ novemberOldLeavers: out });
  }
}
