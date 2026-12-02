// One-off, temporary: how many customers left over the November price increase (announced Oct 1),
// on the live MaidCentral data (as the Sales Hub user). Logs counts, dollar totals and MaidCentral's
// reason names only: no customer names, no notes. Reads only, once per start, until CHECK_UNTIL.
// Removed once reported.
import { monthBlocks, basePoints, recurringMembers, BASE_WINDOW, addDays, tenureOf } from './reports.js';
import * as R from './mc-reports.js';
import { localToday } from './geo.js';

const CHECK_UNTIL = '2026-12-09';
const PRICE = /\b(price|pricing|priced|expens|afford|cost|budget|raise|raising|increase|cheaper|money|rate|rates|financ|too much)/i;
const r0 = (v) => Math.round(v || 0);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; return o; };

export function scheduleReportSelfCheck({ hubUser, delayMs = 100_000 }) {
  if (localToday() > CHECK_UNTIL || process.env.REPORT_SELFCHECK === 'off') return;
  const log = (o) => console.log(`price-check ${JSON.stringify(o)}`);
  const t = setTimeout(async () => {
    if (!hubUser.signedIn()) return console.log(`price-check: skipped, the Hub user is ${hubUser.status().state}`);
    console.log('price-check: start (counts only)');
    const t0 = Date.now();
    try {
      await hubUser.use((mc) => run(mc, log));
    } catch (e) {
      log({ error: e.message, stack: String(e.stack || '').split('\n').slice(0, 4).join(' | ') });
    }
    console.log(`price-check: done in ${Math.round((Date.now() - t0) / 1000)} s`);
  }, delayMs);
  t.unref?.();
}

export async function run(mc, log) {
  const today = localToday();
  const points = basePoints(monthBlocks(today, 18), today);
  const windows = await Promise.all(points.map((p) => R.serviceSets(mc, addDays(p.date, -(BASE_WINDOW - 1)), p.date).catch(() => null)));
  const pts = points.map((p, i) => (windows[i] ? { ...p, sets: windows[i].sets, members: recurringMembers(windows[i].sets) } : null)).filter(Boolean);
  const cancels = ((await R.cancellations(mc, '2025-06-01', today)).list || []).filter((c) => R.intervalOf(c.frequency));
  const latest = pts[pts.length - 1];
  const point = (date) => pts.find((p) => p.date === date) || null;
  const priceCancel = (c) => PRICE.test(c.reason || '') || PRICE.test(c.notes || '');
  const cancelsByKey = new Map();
  for (const c of cancels) {
    const k = R.personKey(c.customer);
    if (!cancelsByKey.has(k)) cancelsByKey.set(k, []);
    cancelsByKey.get(k).push(c);
  }

  // The November increase on each customer's recurring services (rates are as of today).
  const sets = new Map();
  for (const p of pts) for (const s of p.sets) if (R.intervalOf(s.frequency)) sets.set(s.serviceSetId || `${R.personKey(s.customer)}|${s.home || ''}|${s.frequency}`, s);
  const weekly = (fee, freq) => ((fee || 0) * 7) / (R.intervalOf(freq) || 28);
  const isUp = (s) => s.rateDate >= '2026-10-01' && s.rateDate <= '2026-12-31' && s.prevFee > 0 && s.fee > s.prevFee * 1.005 && (!s.prevFrequency || s.prevFrequency === s.frequency);
  const setsByKey = new Map();
  for (const s of sets.values()) {
    const k = R.personKey(s.customer);
    if (!setsByKey.has(k)) setsByKey.set(k, []);
    setsByKey.get(k).push(s);
  }
  const upOf = (k) => {
    const ss = (setsByKey.get(k) || []).filter(isUp);
    if (!ss.length) return null;
    const old = ss.reduce((a, s) => a + weekly(s.prevFee, s.frequency), 0);
    const now = ss.reduce((a, s) => a + weekly(s.fee, s.frequency), 0);
    return { pct: ((now - old) / old) * 100, gain: now - old, prevRateDate: ss[0].prevRateDate || null };
  };
  const oldWeekly = (k, m) => (m?.weekly || 0) - (upOf(k)?.gain || 0);

  // 1. Cancellations dated in 62 days after the announcement, the 62 days before it, and a year earlier.
  const spans = { after: ['2026-10-01', today], before: ['2026-07-31', '2026-09-30'], yearBefore: ['2025-10-01', '2025-12-01'] };
  for (const [name, [from, to]] of Object.entries(spans)) {
    const list = cancels.filter((c) => c.cancelledOn >= from && c.cancelledOn <= to);
    const price = list.filter(priceCancel);
    const reasons = {};
    for (const c of list) inc(reasons, c.reason || 'Not given');
    log({
      part: 'cancellations', span: name, from, to,
      total: list.length,
      mentionPrice: price.length,
      priceInReason: price.filter((c) => PRICE.test(c.reason || '')).length,
      priceInNoteOnly: price.filter((c) => !PRICE.test(c.reason || '')).length,
      priceStillCustomerNow: price.filter((c) => latest.members.has(R.personKey(c.customer))).length,
      priceUnder3Months: price.filter((c) => tenureOf(c.clientSince, c.cancelledOn) === '< 3 months').length,
      priceWeekly: r0(price.reduce((a, c) => a + weekly(c.billRate, c.frequency), 0)),
      allWeekly: r0(list.reduce((a, c) => a + weekly(c.billRate, c.frequency), 0)),
      reasons: Object.fromEntries(Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 10)),
    });
  }
  // Week by week from the start of September: all cancellations and those that mention price.
  const weeks = [];
  for (let w = '2026-08-30'; w <= today; w = addDays(w, 7)) {
    const list = cancels.filter((c) => c.cancelledOn >= w && c.cancelledOn <= addDays(w, 6));
    weeks.push({ week: w, all: list.length, price: list.filter(priceCancel).length });
  }
  log({ part: 'cancellations-by-week', weeks });

  // 2. Customers who left the count since the announcement (end of Sep to now).
  const sep = point('2026-09-30');
  if (!sep) return log({ part: 'no end-of-September count' });
  const at = pts.indexOf(sep);
  const leavers = { n: 0, cameBack: 0, priceCancel: 0, otherCancel: 0, noCancel: 0, hadIncrease: 0, weekly: { price: 0, other: 0, none: 0 }, notBack: { price: 0, other: 0, none: 0 }, notBackWeekly: { price: 0, other: 0, none: 0 }, byMonth: {} };
  for (let i = at + 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const p = pts[i];
    for (const [k, m] of prev.members) {
      if (p.members.has(k)) continue;
      leavers.n += 1;
      inc(leavers.byMonth, p.label);
      const back = pts.slice(i + 1).some((q) => q.members.has(k));
      if (back) leavers.cameBack += 1;
      const cs = (cancelsByKey.get(k) || []).filter((c) => c.cancelledOn >= '2026-08-20');
      const kind = cs.some(priceCancel) ? 'price' : cs.length ? 'other' : 'none';
      leavers[kind === 'price' ? 'priceCancel' : kind === 'other' ? 'otherCancel' : 'noCancel'] += 1;
      if (upOf(k)) leavers.hadIncrease += 1;
      const w = oldWeekly(k, m);
      leavers.weekly[kind] += w;
      if (!back) {
        leavers.notBack[kind] += 1;
        leavers.notBackWeekly[kind] += w;
      }
    }
  }
  for (const o of [leavers.weekly, leavers.notBackWeekly]) for (const k of Object.keys(o)) o[k] = r0(o[k]);
  log({ part: 'leavers-since-announcement', ...leavers });

  // 3. Two-month leaving rates over time: customers at a month end not counted two months later.
  const rates = [];
  for (let i = 0; i + 2 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 2];
    if (a.partial || b.partial) continue;
    const gone = [...a.members.keys()].filter((k) => !b.members.has(k));
    const notBack = gone.filter((k) => !pts.slice(i + 3).some((q) => q.members.has(k)));
    rates.push({ from: a.month, to: b.month, n: a.members.size, gone: gone.length, rate: pct(gone.length, a.members.size), notBackSoFar: notBack.length });
  }
  log({ part: 'two-month-leaving', rates });

  // 4. The customers at the end of September, by the size of their increase.
  {
    const nov = point('2026-11-30');
    const groups = {};
    const bucket = (u) => (!u ? 'no increase on file' : u.pct < 5 ? 'under 5%' : u.pct < 7 ? '5–7%' : u.pct < 10 ? '7–10%' : '10% or more');
    const pcts = { gone: [], stayed: [] };
    for (const [k, m] of sep.members) {
      const u = upOf(k);
      const g = (groups[bucket(u)] ||= { n: 0, goneByEndOfNov: 0, goneNow: 0, weekly: 0 });
      g.n += 1;
      g.weekly += oldWeekly(k, m);
      const goneNov = nov ? !nov.members.has(k) : null;
      if (goneNov) g.goneByEndOfNov += 1;
      if (!latest.members.has(k)) g.goneNow += 1;
      if (u) pcts[latest.members.has(k) ? 'stayed' : 'gone'].push(u.pct);
    }
    for (const g of Object.values(groups)) g.weekly = r0(g.weekly / Math.max(g.n, 1));
    const med = (v) => (v.length ? Math.round([...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] * 10) / 10 : null);
    log({ part: 'september-customers-by-increase', customers: sep.members.size, groups, medianIncreaseGone: med(pcts.gone), medianIncreaseStayed: med(pcts.stayed), withIncreaseGone: pcts.gone.length, withIncreaseStayed: pcts.stayed.length });
  }

  // 5. What the increase brings in a week, and the base's value.
  let gainNow = 0;
  let gainAll = 0;
  let withUpNow = 0;
  let withUpAll = 0;
  const prevDates = {};
  for (const k of setsByKey.keys()) {
    const u = upOf(k);
    if (!u) continue;
    withUpAll += 1;
    gainAll += u.gain;
    inc(prevDates, (u.prevRateDate || 'none').slice(0, 7));
    if (latest.members.has(k)) {
      withUpNow += 1;
      gainNow += u.gain;
    }
  }
  const baseWeekly = [...latest.members.values()].reduce((a, m) => a + (m.weekly || 0), 0);
  log({ part: 'increase-value', withIncreaseEver: withUpAll, withIncreaseStillCustomers: withUpNow, weeklyGainStillCustomers: r0(gainNow), weeklyGainIfAllStayed: r0(gainAll), baseCustomersNow: latest.members.size, baseWeeklyNow: r0(baseWeekly), previousRateMonth: Object.fromEntries(Object.entries(prevDates).sort((a, b) => b[1] - a[1]).slice(0, 8)) });
}
