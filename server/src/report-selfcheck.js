// One-off, temporary: after a deploy, looks deeper into why customers leave, on the live
// MaidCentral data (as the Sales Hub user), and logs counts only. People are "Person 1, 2…" (by
// how many losses they recorded, as in the first check), teams "Team A, B…": never names. No
// customer names or notes. Reads only, once per start, until CHECK_UNTIL. Removed once reported.
import { reportSection, monthBlocks, basePoints, recurringMembers, baseTrend, BASE_WINDOW, addDays, noteTag, tenureOf } from './reports.js';
import * as R from './mc-reports.js';
import { localToday } from './geo.js';

const CHECK_UNTIL = '2026-12-09';
const NO_REASON = /^(other|not given|none|n\/a)$/i;
const PERIODS = { lastYear: ['2025-07', '2025-11'], before: ['2026-01', '2026-06'], recent: ['2026-07', '2026-11'] };
const periodOf = (date) => {
  const m = String(date || '').slice(0, 7);
  return Object.keys(PERIODS).find((k) => m >= PERIODS[k][0] && m <= PERIODS[k][1]) || null;
};
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; return o; };
const median = (v) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.floor(s.length / 2)] * 10) / 10 : null;
};
const freqBucket = (i) => (i <= 7 ? 'weekly' : i <= 14 ? 'every 2 weeks' : i <= 28 ? 'every 3-4 weeks' : 'monthly or longer');

export function scheduleReportSelfCheck({ hubUser, delayMs = 100_000 }) {
  if (localToday() > CHECK_UNTIL || process.env.REPORT_SELFCHECK === 'off') return;
  const log = (o) => console.log(`why-check2 ${JSON.stringify(o)}`);
  const t = setTimeout(async () => {
    if (!hubUser.signedIn()) return console.log(`why-check2: skipped, the Hub user is ${hubUser.status().state}`);
    console.log('why-check2: start (counts only)');
    const t0 = Date.now();
    try {
      await hubUser.use((mc) => run(mc, log));
    } catch (e) {
      log({ error: e.message, stack: String(e.stack || '').split('\n').slice(0, 4).join(' | ') });
    }
    console.log(`why-check2: done in ${Math.round((Date.now() - t0) / 1000)} s`);
  }, delayMs);
  t.unref?.();
}

export async function run(mc, log) {
  const today = localToday();
  // 1. The same "Why customers leave" as the first check (fills the cache for the reads below).
  const churn = await reportSection(mc, 'churn', { span: 24 });
  const totals = new Map();
  for (const r of churn.rows.filter((x) => !x.partial)) for (const [n, c] of Object.entries(r.lostBy)) totals.set(n, (totals.get(n) || 0) + c);
  const alias = new Map([...totals.entries()].sort((a, b) => b[1] - a[1]).map(([n], i) => [n, n === 'Not recorded' ? 'Not recorded' : `Person ${i + 1}`]));
  const who = (n) => {
    const k = n || 'Not recorded';
    if (!alias.has(k)) alias.set(k, `Person ${alias.size + 1}`);
    return alias.get(k);
  };
  log({ part: 'aliases', lossTotals: Object.fromEntries([...totals.entries()].map(([n, c]) => [who(n), c])), problems: churn.problems.length });

  // 2. Raw reads (cached by the section above): month-end windows, cancellations, Sales KPI.
  const blocks = monthBlocks(today, 24);
  const points = basePoints(blocks, today);
  const windows = await Promise.all(points.map((p) => R.serviceSets(mc, addDays(p.date, -(BASE_WINDOW - 1)), p.date).catch(() => null)));
  const pts = points.map((p, i) => (windows[i] ? { ...p, sets: windows[i].sets, members: recurringMembers(windows[i].sets) } : null)).filter(Boolean);
  while (pts.length > 1 && !pts[0].members.size) pts.shift();
  const trend = baseTrend(pts);
  const cancels = ((await R.cancellations(mc, addDays(blocks[0].from, -60), today)).list || []).filter((c) => R.intervalOf(c.frequency));
  const items = (await Promise.all(blocks.map((b) => R.sales(mc, b.from, b.to < today ? b.to : today)))).flatMap((x) => x.items || []);
  const cancelsByKey = new Map();
  for (const c of cancels) {
    const k = R.personKey(c.customer);
    if (!cancelsByKey.has(k)) cancelsByKey.set(k, []);
    cancelsByKey.get(k).push(c);
  }
  const lastFull = [...pts].reverse().find((p) => !p.partial);
  const latest = pts[pts.length - 1];

  // 3. Prices: is "current rate" as of the window or as of today, then rate changes by month.
  const seen = new Map();
  for (const p of pts) {
    for (const s of p.sets) {
      if (!R.intervalOf(s.frequency)) continue;
      const id = s.serviceSetId || `${R.personKey(s.customer)}|${s.home || ''}|${s.frequency}`;
      if (!seen.has(id)) seen.set(id, []);
      seen.get(id).push({ at: p.date, s });
    }
  }
  let several = 0;
  let differs = 0;
  for (const a of seen.values()) {
    if (a.length < 2) continue;
    several += 1;
    if (new Set(a.map((x) => `${x.s.fee}|${x.s.rateDate}`)).size > 1) differs += 1;
  }
  const changes = new Map(); // id|rateDate -> change
  for (const [id, a] of seen) {
    for (const { s } of a) {
      if (!s.rateDate) continue;
      const key = `${id}|${s.rateDate}`;
      if (changes.has(key)) continue;
      const sameFreq = !s.prevFrequency || s.prevFrequency === s.frequency;
      const moreHours = s.prevAllowedHours != null && s.allowedHours != null && s.allowedHours > s.prevAllowedHours + 0.01;
      let kind = 'first';
      if (s.prevFee > 0 && s.fee > 0) {
        if (!sameFreq) kind = 'frequency';
        else if (s.fee > s.prevFee * 1.005) kind = moreHours ? 'up with more hours' : 'price up';
        else if (s.fee < s.prevFee * 0.995) kind = 'price down';
        else kind = 'same price';
      }
      changes.set(key, { k: R.personKey(s.customer), date: s.rateDate, kind, upPct: kind === 'price up' ? ((s.fee - s.prevFee) / s.prevFee) * 100 : null });
    }
  }
  log({ part: 'rate-semantics', recurringSets: seen.size, seenInSeveralWindows: several, rateDiffersBetweenWindows: differs });
  const byMonth = {};
  for (const c of changes.values()) {
    const m = c.date.slice(0, 7);
    if (m < '2025-01') continue;
    const x = (byMonth[m] ||= { up: new Set(), upPct: [], down: new Set(), frequency: new Set(), upWithHours: new Set(), samePrice: new Set() });
    if (c.kind === 'price up') { x.up.add(c.k); x.upPct.push(c.upPct); }
    if (c.kind === 'price down') x.down.add(c.k);
    if (c.kind === 'frequency') x.frequency.add(c.k);
    if (c.kind === 'up with more hours') x.upWithHours.add(c.k);
    if (c.kind === 'same price') x.samePrice.add(c.k);
  }
  for (const year of [...new Set(Object.keys(byMonth).map((m) => m.slice(0, 4)))].sort()) {
    log({ part: 'rate-changes-by-month', year, months: Object.fromEntries(Object.keys(byMonth).filter((m) => m.startsWith(year)).sort().map((m) => {
      const x = byMonth[m];
      return [m, { up: x.up.size, medianUpPct: median(x.upPct), down: x.down.size, upWithHours: x.upWithHours.size, frequency: x.frequency.size, samePrice: x.samePrice.size }];
    })) });
  }
  const upDates = new Map();
  for (const c of changes.values()) {
    if (c.kind !== 'price up') continue;
    if (!upDates.has(c.k)) upDates.set(c.k, []);
    upDates.get(c.k).push(c.date);
  }
  const hadUp = (k, from, to) => (upDates.get(k) || []).some((d) => d >= from && d <= to);

  // 4. Each month's leavers: how they left, and against those who stayed.
  const groups = {};
  const teamStart = {};
  const teamLeft = {};
  const firstStart = new Map();
  for (const p of pts) for (const s of p.sets) {
    if (!R.intervalOf(s.frequency) || !s.startDate) continue;
    const k = R.personKey(s.customer);
    const f = firstStart.get(k);
    if (!f || s.startDate < f.startDate) firstStart.set(k, s);
  }
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const p = pts[i];
    const from = addDays(prev.date, 1);
    const per = p.partial ? null : periodOf(from);
    if (!per) continue;
    const g = (groups[per] ||= { months: 0, start: 0, left: 0, leftCancel: 0, exposedStart: 0, leftExposed: 0, leftUpAfter: 0, kinds: {} });
    g.months += 1;
    g.start += prev.members.size;
    const later = pts.slice(i + 1);
    for (const [k, m] of prev.members) {
      const exposed = hadUp(k, addDays(from, -120), addDays(p.date, 60));
      if (exposed) g.exposedStart += 1;
      const team = m.teams || 'No team';
      inc((teamStart[per] ||= {}), team);
      if (p.members.has(k)) continue;
      g.left += 1;
      if (exposed) g.leftExposed += 1;
      if (hadUp(k, addDays(p.date, 1), addDays(p.date, 60))) g.leftUpAfter += 1;
      inc((teamLeft[per] ||= {}), team);
      const withCancel = (cancelsByKey.get(k) || []).some((c) => c.cancelledOn >= addDays(from, -42) && c.cancelledOn <= addDays(p.date, 7));
      if (withCancel) g.leftCancel += 1;
      const kind = (g.kinds[withCancel ? 'cancelled' : 'noCancel'] ||= { n: 0, lastWindowAllSkipped: 0, lastWindowCancelledVisits: 0, lastWindowNothingDone: 0, oneTimeAfter: 0, cameBack: 0, frequency: {}, tenure: {}, weekly: 0 });
      kind.n += 1;
      const sets = prev.sets.filter((s) => R.intervalOf(s.frequency) && R.personKey(s.customer) === k);
      const done = sets.reduce((a, s) => a + (s.complete || 0), 0);
      const skipped = sets.reduce((a, s) => a + (s.skipped || 0), 0);
      const cancelledJobs = sets.reduce((a, s) => a + (s.cancelled || 0), 0);
      if (!done && skipped) kind.lastWindowAllSkipped += 1;
      if (cancelledJobs) kind.lastWindowCancelledVisits += 1;
      if (!done) kind.lastWindowNothingDone += 1;
      if (later.some((q) => q.sets.some((s) => !R.intervalOf(s.frequency) && R.personKey(s.customer) === k))) kind.oneTimeAfter += 1;
      if (later.some((q) => q.members.has(k))) kind.cameBack += 1;
      inc(kind.frequency, freqBucket(R.intervalOf(m.frequency) || 28));
      inc(kind.tenure, tenureOf(firstStart.get(k)?.startDate || null, p.date));
      kind.weekly += m.weekly || 0;
    }
  }
  for (const [per, g] of Object.entries(groups)) {
    for (const x of Object.values(g.kinds)) x.weekly = Math.round(x.weekly);
    log({ part: 'leavers', period: per, ...g, churnExposed: pct(g.leftExposed, g.exposedStart), churnOthers: pct(g.left - g.leftExposed, g.start - g.exposedStart) });
  }
  // Is leaving concentrated in a few teams?
  const teamTotal = {};
  for (const per of Object.keys(teamStart)) for (const [tm, n] of Object.entries(teamStart[per])) inc(teamTotal, tm, n);
  const teamAlias = new Map(Object.entries(teamTotal).sort((a, b) => b[1] - a[1]).map(([tm], i) => [tm, tm === 'No team' ? 'No team' : `Team ${i < 26 ? String.fromCharCode(65 + i) : i + 1}`]));
  for (const per of Object.keys(teamStart)) {
    const months = groups[per].months;
    const rows = Object.entries(teamStart[per]).map(([tm, n]) => ({ team: teamAlias.get(tm), customers: Math.round(n / months), left: teamLeft[per]?.[tm] || 0, churn: pct(teamLeft[per]?.[tm] || 0, n) })).sort((a, b) => b.left - a.left);
    log({ part: 'teams', period: per, teams: rows.length, top: rows.slice(0, 8) });
  }

  // 5. Each loss recorded in Sales KPI: who recorded it, and what it turned out to be.
  const keyed = (name) => R.personKey(name);
  const bookedBy = new Map();
  for (const x of items) if (/booked/i.test(x.status) && x.createdBy) {
    const k = keyed(x.customer);
    if (!bookedBy.has(k)) bookedBy.set(k, []);
    bookedBy.get(k).push(x);
  }
  const people = {};
  for (const x of items) {
    const per = periodOf(x.date);
    if (!per) continue;
    const pp = ((people[who(x.createdBy)] ||= {})[per] ||= { leads: 0, quoted: 0, booked: 0, lost: 0 });
    if (/needs/i.test(x.status)) pp.leads += 1;
    else if (/quoted/i.test(x.status)) pp.quoted += 1;
    else if (/booked/i.test(x.status)) pp.booked += 1;
    else if (/lost/i.test(x.status)) {
      pp.lost += 1;
      const k = keyed(x.customer);
      const o = (pp.losses ||= { recurringBefore: 0, checkable: 0, stillAfter5Weeks: 0, inBaseNow: 0, withCancellation: 0, otherReason: 0, under3Months: 0, themes: {}, bookedFound: 0, bookedBySame: 0, weekly: 0 });
      const before = [...pts].reverse().find((q) => q.date < x.date);
      if (before?.members.has(k)) o.recurringBefore += 1;
      const after = pts.find((q) => q.date >= addDays(x.date, BASE_WINDOW));
      if (after) {
        o.checkable += 1;
        if (after.members.has(k)) o.stillAfter5Weeks += 1;
      }
      if (latest.members.has(k)) o.inBaseNow += 1;
      const c = (cancelsByKey.get(k) || []).find((y) => Math.abs((new Date(y.cancelledOn) - new Date(x.date)) / 864e5) <= 14);
      if (c) {
        o.withCancellation += 1;
        if (NO_REASON.test(c.reason)) o.otherReason += 1;
        if (tenureOf(c.clientSince, c.cancelledOn) === '< 3 months') o.under3Months += 1;
        inc(o.themes, noteTag(c.notes));
      }
      const b = (bookedBy.get(k) || []).filter((y) => y.date <= x.date);
      if (b.length) {
        o.bookedFound += 1;
        if (b.some((y) => y.createdBy === x.createdBy)) o.bookedBySame += 1;
      }
      o.weekly += Math.abs(x.weekly || 0);
    }
  }
  for (const [p, per] of Object.entries(people)) {
    for (const v of Object.values(per)) if (v.losses) v.losses.weekly = Math.round(v.losses.weekly);
    log({ part: 'person', person: p, ...per });
  }

  // 6. New recurring customers: who booked them, where from, and how many left within 90 days.
  const cohorts = {};
  for (const [k, s] of firstStart) {
    const per = periodOf(s.startDate);
    if (!per) continue;
    const at = pts.find((q) => q.date >= addDays(s.startDate, 90));
    const c = (cohorts[per] ||= { customers: 0, checkable: 0, gone90: 0, byBooker: {}, bySource: {} });
    c.customers += 1;
    const b = ((c.byBooker[who(s.bookedBy)] ||= { n: 0, checkable: 0, gone90: 0 }));
    const src = ((c.bySource[s.source || 'Not set'] ||= { n: 0, checkable: 0, gone90: 0 }));
    b.n += 1;
    src.n += 1;
    if (at) {
      c.checkable += 1;
      b.checkable += 1;
      src.checkable += 1;
      if (!at.members.has(k)) {
        c.gone90 += 1;
        b.gone90 += 1;
        src.gone90 += 1;
      }
    }
  }
  for (const [per, c] of Object.entries(cohorts)) {
    const top = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1].n - a[1].n).slice(0, 8));
    log({ part: 'new-customers', period: per, customers: c.customers, checkable: c.checkable, gone90: c.gone90, gone90Share: pct(c.gone90, c.checkable), byBooker: top(c.byBooker), bySource: top(c.bySource) });
  }

  // 7. Cancellations: the customer's last scorecard before cancelling.
  const sc = {};
  for (const c of cancels) {
    const per = periodOf(c.cancelledOn);
    if (!per) continue;
    const x = (sc[per] ||= { cancellations: 0, withScore: 0, lastScoreConcern: 0, avgScores: [] });
    x.cancellations += 1;
    if (c.lastScore != null) {
      x.withScore += 1;
      if (c.lastScore <= 2) x.lastScoreConcern += 1;
    }
    if (c.avgScorecard != null) x.avgScores.push(c.avgScorecard);
  }
  for (const [per, x] of Object.entries(sc)) log({ part: 'cancel-scores', period: per, cancellations: x.cancellations, withScore: x.withScore, lastScoreConcern: x.lastScoreConcern, avgScorecard: x.avgScores.length ? Math.round((x.avgScores.reduce((a, b) => a + b, 0) / x.avgScores.length) * 100) / 100 : null });
  log({ part: 'points', lastFull: lastFull?.month, latest: latest?.label, latestCustomers: latest?.members.size, trendRows: trend.length });

  // 8. Quality month by month (12 months) and cleaners hired and leaving.
  const q = await reportSection(mc, 'qualityTrend', { months: 12 });
  for (const m of q.months) log({ part: 'quality', m: m.label, partial: m.partial || undefined, scoreAverage: m.scoreAverage, concernShare: m.concernShare, scorecards: m.scorecards, lateShare: m.lateShare, sameTeam: m.sameTeam, sameTime: m.sameTime, onTime: m.onTime, cleanersPerCustomer: m.cleanersPerCustomer, consistencyCustomers: m.consistencyCustomers, skipRate: m.skipRate, lockouts: m.lockouts, cancelledVisits: m.cancelledVisits, visits: m.visits });
  log({ part: 'quality-problems', problems: q.problems?.map((p) => p.report) || [] });
  const cl = await reportSection(mc, 'cleaners', { months: 12 });
  log({ part: 'cleaner-turnover', months: (cl.team?.months || []).map((m) => ({ m: m.label, hired: m.hired, left: m.terminated, headcount: m.headcount, rolling12: m.rolling12 })) });
  log({ part: 'cleaner-cohorts', cohorts: (cl.cohorts || []).map((m) => ({ m: m.month, hired: m.hired, quit30: m.quit30, quit90: m.quit90, stillHere: m.stillHere })) });
  log({ part: 'cleaner-months', months: (cl.months || []).map((m) => ({ m: m.label, cleaners: m.cleaners, paidHours: Math.round(m.paidHours || 0), late: m.late, scoreAverage: m.scoreAverage })) });
}
