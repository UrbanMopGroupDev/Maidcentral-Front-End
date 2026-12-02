// One-off, temporary: after a deploy, counts the recurring customer base at each month end on
// the live MaidCentral data (as the Sales Hub user) and logs the totals, with cross-checks
// against Sales KPI and Cancelled Service. Logged: counts and weekly values only, never a name.
// Reads only, once per start, until CHECK_UNTIL. Removed once the numbers are reported.
import { reportSection, monthBlocks, basePoints, recurringMembers, BASE_WINDOW, addDays } from './reports.js';
import * as R from './mc-reports.js';
import { localToday } from './geo.js';

const CHECK_UNTIL = '2026-12-09';

export function scheduleReportSelfCheck({ hubUser, delayMs = 100_000 }) {
  if (localToday() > CHECK_UNTIL || process.env.REPORT_SELFCHECK === 'off') return;
  const log = (o) => console.log(`base-check ${JSON.stringify(o)}`);
  const t = setTimeout(async () => {
    if (!hubUser.signedIn()) return console.log(`base-check: skipped, the Hub user is ${hubUser.status().state}`);
    const today = localToday();
    console.log('base-check: start (totals only)');
    try {
      await hubUser.use(async (mc) => {
        const d = await reportSection(mc, 'customers', { from: '2026-11-01', to: '2026-11-30', months: 12 });
        const b = d.recurringBase;
        log({ problems: d.problems, first: b?.first, last: b?.last, change: b?.change, changeShare: b?.changeShare, weeklyChange: b?.weeklyChange, joined: b?.joined, left: b?.left, weeklyJoined: b?.weeklyJoined, weeklyLeft: b?.weeklyLeft, weeklyChanged: b?.weeklyChanged, upgrades: b?.upgrades, downgrades: b?.downgrades, cancelledButStayed: b?.cancelledButStayed });
        log({ months: (b?.months || []).map((r) => ({ at: r.label, date: r.date, customers: r.customers, weekly: r.weekly, joined: r.joined, left: r.left, net: r.net, weeklyJoined: r.weeklyJoined, weeklyLeft: r.weeklyLeft, weeklyChanged: r.weeklyChanged, up: r.upgrades, down: r.downgrades, byFrequency: r.byFrequency.map((f) => `${f.frequency}=${f.customers}`) })) });
        // Sales KPI month by month for the same months, to compare "sold"/"lost" with joined/left.
        const months = monthBlocks(today, 6);
        const sales = await R.salesByMonth(mc, months);
        log({ salesKpi: sales.map((m) => ({ month: m.label, soldRecurring: m.company.salesRecurring, soldWeekly: Math.round(m.company.salesRecurringWeekly), lostRecurring: m.company.lossRecurring, lostWeekly: Math.round(m.company.lossRecurringWeekly) })) });
        // Of the recurring sales and losses since Aug 1, how many were existing customers changing service?
        const points = basePoints(months, today);
        const windows = await Promise.all(points.map((p) => R.serviceSets(mc, addDays(p.date, -(BASE_WINDOW - 1)), p.date)));
        const members = points.map((p, i) => ({ ...p, keys: new Set(recurringMembers(windows[i].sets).keys()) }));
        const items = (await R.sales(mc, '2026-08-01', today)).items;
        const before = (date) => [...members].reverse().find((m) => m.date < date);
        const after = (date) => members.find((m) => m.date >= date);
        const sold = items.filter((x) => /book/i.test(x.status) && x.weekly > 0 && x.weekly < x.billRate - 0.01);
        const lost = items.filter((x) => /lost/i.test(x.status));
        const classify = (list, kind) => {
          const out = { total: list.length, wasCustomerBefore: 0, isCustomerAfter: 0, unknown: 0 };
          for (const x of list) {
            const k = R.personKey(x.customer);
            const b0 = before(x.date);
            const a0 = after(x.date);
            if (!b0 || !a0) { out.unknown += 1; continue; }
            if (b0.keys.has(k)) out.wasCustomerBefore += 1;
            if (a0.keys.has(k)) out.isCustomerAfter += 1;
          }
          return { kind, ...out };
        };
        log({ check: 'Sales KPI recurring sales and losses since Aug 1, against the base before and after each', sold: classify(sold, 'sold'), lost: classify(lost, 'lost') });
        const cancels = (await R.cancellations(mc, '2026-08-01', today)).list.filter((x) => R.intervalOf(x.frequency));
        log({ check: 'Cancelled Service (recurring) since Aug 1 against the base after', ...classify(cancels.map((x) => ({ customer: x.customer, date: x.cancelledOn })), 'cancelled') });
      });
    } catch (e) {
      log({ error: e.message, stack: String(e.stack || '').split('\n').slice(0, 4).join(' | ') });
    }
    console.log('base-check: done');
  }, delayMs);
  t.unref?.();
}
