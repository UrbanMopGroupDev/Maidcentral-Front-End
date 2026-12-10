// Reports: the business's numbers from MaidCentral's own reports (mc-reports.js), arranged by
// the question they answer, for a period compared with the one before it and month by month.
//
//   overview   the headline numbers and what stands out
//   recurring  unique recurring customers over time, joined, left and monthly churn
//   money      revenue, what was lost to skips and cancellations, recurring revenue, outlook
//   pricing    revenue per labour hour per service set, cleans over their allowed hours
//   sales      leads, quotes, sales and losses, by lead source and by person
//   customers  new, cancelled (and why), at risk, recurring book, cohorts, top customers
//   cleaners   productivity, attendance, scorecards per cleaner, headcount and turnover
//   quality    scorecards, consistency (same team, same time, on time), skips and lock-outs
//
// Where MaidCentral works a number out, its figure is used (revenue = its Closed/Completed
// dollars; turnover = its rolling annual %). This module adds the comparisons, trends,
// combinations (revenue per paid hour, at-risk customers, cohort retention, churn) and
// findings. Nothing is estimated from assumed costs: MaidCentral's payroll isn't read.
import * as R from './mc-reports.js';
import { scorecards } from './scorecards.js';
import { localToday } from './geo.js';
import { McError } from './mc.js';

const DAY = 86_400_000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const ms = (d) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d, n) => iso(ms(d) + n * DAY);
const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
const r1 = (n) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10) / 10);
const r2 = (n) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
const pct = (a, b) => (b ? r1((a / b) * 100) : null);
const sum = (list, f) => list.reduce((s, x) => s + (f(x) || 0), 0);
const minDate = (...d) => d.filter(Boolean).sort()[0];
const money = (n) => `$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
// "2026 Jan" (Employee Turnover) -> "Jan 2026".
const monthLabel = (s) => String(s || '').replace(/^(\d{4})\s+(\w+)$/, '$2 $1');
const teamsOf = (s) => String(s || '').split(/\s*,\s*/).map((t) => t.trim()).filter(Boolean);

// ---------- Periods and assumptions ----------

// The period to compare with. A period starting on the 1st of a month compares with the
// same days of the month before (a whole month with the whole previous month; month to
// date with the same dates last month); anything else with the same number of days just
// before it.
export function previousPeriod(from, to) {
  const len = daysBetween(from, to) + 1;
  if (from.endsWith('-01')) {
    const [y, m] = from.split('-').map(Number);
    const pFrom = iso(Date.UTC(y, m - 2, 1));
    const prevLast = iso(Date.UTC(y, m - 1, 0));
    const monthEnd = iso(Date.UTC(y, m, 0));
    if (to === monthEnd) return { from: pFrom, to: prevLast };
    if (to < monthEnd) {
      const t = addDays(pFrom, len - 1);
      return { from: pFrom, to: t < prevLast ? t : prevLast };
    }
  }
  const pTo = addDays(from, -1);
  return { from: addDays(pTo, -(len - 1)), to: pTo };
}

// Calendar months covering the last `n` months up to today (the current one so far).
export function monthBlocks(today, n) {
  const out = [];
  const [y, m] = today.split('-').map(Number);
  for (let k = n - 1; k >= 0; k--) {
    const d = new Date(Date.UTC(y, m - 1 - k, 1));
    const from = iso(d.getTime());
    const last = iso(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    out.push({ label: `${d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })} ${d.getUTCFullYear()}`, from, to: last, partial: last >= today });
  }
  return out;
}

// The period asked for, up to yesterday (finished days, so a month so far compares fairly
// with the same days last month). On a period's first day: today so far.
export function periodOf(q, today) {
  const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(ms(d));
  const from = ok(q.from) ? q.from : `${today.slice(0, 7)}-01`;
  const requestedTo = ok(q.to) ? q.to : today;
  if (requestedTo < from) throw new McError('input', 'Choose a period (from and to).');
  if (from > today) throw new McError('input', 'Choose a period that has started.');
  let to = requestedTo < today ? requestedTo : addDays(today, -1);
  let includesToday = false;
  if (to < from) (to = today), (includesToday = true);
  if (daysBetween(from, to) > 400) throw new McError('input', 'Choose a period of up to a year.');
  return { from, to, requestedTo, days: daysBetween(from, to) + 1, includesToday };
}

// ---------- Building blocks (pure, exported for tests) ----------

// Job Count Status by Date, summed over from..to.
export function jobsSummary(days, from, to) {
  const s = Object.fromEntries(R.STATUSES.map(([k]) => [k, { n: 0, amount: 0 }]));
  const worked = new Set();
  for (const d of days || []) {
    if (d.date < from || d.date > to) continue;
    for (const [k] of R.STATUSES) {
      s[k].n += d[k]?.n || 0;
      s[k].amount += d[k]?.amount || 0;
    }
    if (d.done?.n > 0) worked.add(d.date);
  }
  for (const k of Object.keys(s)) s[k].amount = r2(s[k].amount);
  // On the books: every visit except the old copies of moved and bumped ones.
  const bookedKeys = ['done', 'pending', 'cancelled', 'lockout', 'skipped'];
  const booked = { n: sum(bookedKeys, (k) => s[k].n), amount: r2(sum(bookedKeys, (k) => s[k].amount)) };
  const lost = { n: s.skipped.n + s.cancelled.n, amount: r2(s.skipped.amount + s.cancelled.amount) };
  return {
    ...s,
    booked,
    lost,
    revenue: s.done.amount,
    cleans: s.done.n,
    avgClean: s.done.n ? r2(s.done.amount / s.done.n) : null,
    workDays: worked.size,
    perWorkDay: worked.size ? r2(s.done.amount / worked.size) : null,
    lostShare: pct(lost.amount, booked.amount),
    skipShare: pct(s.skipped.amount, booked.amount),
    cancelShare: pct(s.cancelled.amount, booked.amount),
    skipRate: pct(s.skipped.n, booked.n),
  };
}

// Employee Stats rows summed (people who worked or were paid in the period).
export function staffSummary(cleaners) {
  const worked = (cleaners || []).filter((c) => (c.worked || 0) > 0 || (c.clockHours || 0) > 0 || (c.jobs || 0) > 0);
  const t = (k) => r2(sum(worked, (c) => c[k]));
  const sc = { total: t('scorecards'), s4: t('s4'), s3: t('s3'), s2: t('s2'), s1: t('s1'), s0: t('s0') };
  const scored = sc.s4 + sc.s3 + sc.s2 + sc.s1 + sc.s0;
  const jobHours = t('jobHours');
  const clockHours = t('clockHours');
  return {
    cleaners: worked.length,
    daysWorked: t('worked'),
    late: t('late'),
    off: t('off'),
    unexcused: t('unexcused'),
    excused: t('excused'),
    jobs: t('jobs'),
    jobHours,
    clockHours,
    onJobsShare: pct(jobHours, clockHours),
    revenueMc: t('revenue'),
    scorecards: sc,
    scoreAverage: scored ? r2((4 * sc.s4 + 3 * sc.s3 + 2 * sc.s2 + sc.s1) / scored) : null,
    concernShare: scored ? pct(sc.s2 + sc.s1 + sc.s0, scored) : null,
  };
}

// Cancellations: how long the customer had been with us when they cancelled.
const BUCKETS = [['< 3 months', 3], ['3–6 months', 6], ['6–12 months', 12], ['1–2 years', 24], ['2–5 years', 60], ['5+ years', Infinity]];
export const TENURES = [...BUCKETS.map(([b]) => b), 'Unknown'];
export function tenureOf(since, on) {
  if (!since || !on) return 'Unknown';
  const months = daysBetween(since, on) / 30.44;
  return BUCKETS.find(([, m]) => months < m)[0];
}
const countBy = (list, keysOf) => {
  const m = new Map();
  for (const x of list) for (const k of keysOf(x)) m.set(k, (m.get(k) || 0) + 1);
  return [...m.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
};
const NO_REASON = /^(other|not given|none|n\/a)$/i;

// `mc`: MaidCentral's own summary of the same period (Cancelled Service read for exactly it):
// its reasons by tenure, teams and 60-day count are used as they are.
export function cancellationSummary(list, from, to, mc = null) {
  const inP = (list || []).filter((x) => x.cancelledOn >= from && x.cancelledOn <= to).sort((a, b) => b.cancelledOn.localeCompare(a.cancelledOn));
  const recurring = inP.filter((x) => R.intervalOf(x.frequency));
  const withTenure = inP.map((x) => ({ ...x, tenure: tenureOf(x.clientSince, x.cancelledOn), monthlyValue: r2((x.billRate || 0) * R.visitsPerMonth(x.frequency)) }));
  const reasons = countBy(withTenure, (x) => [x.reason]).map(({ key, count }) => ({
    reason: key,
    count,
    share: pct(count, inP.length),
    tenures: Object.fromEntries(TENURES.map((b) => [b, withTenure.filter((x) => x.reason === key && x.tenure === b).length])),
  }));
  const scored = inP.filter((x) => x.lastScore != null);
  const own = mc?.reasons?.length ? mc : null;
  const total = own ? sum(own.reasons, (r) => r.count) : inP.length;
  return {
    count: inP.length,
    recurring: recurring.length,
    monthlyLost: r2(sum(withTenure, (x) => x.monthlyValue)),
    early: own ? sum(own.reasons, (r) => r.tenures[own.buckets[0]] || 0) : withTenure.filter((x) => x.tenure === '< 3 months').length,
    within60: own?.within60 ?? inP.filter((x) => x.within60).length,
    noReason: inP.filter((x) => NO_REASON.test(x.reason)).length,
    lastScoreAverage: scored.length ? r2(sum(scored, (x) => x.lastScore) / scored.length) : null,
    tenureSource: own ? 'MaidCentral' : 'client since',
    reasons: own ? own.reasons.map((r) => ({ reason: r.reason, count: r.count, share: pct(r.count, total), tenures: r.tenures })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)) : reasons,
    tenures: own ? own.buckets.map((b) => ({ tenure: b, count: sum(own.reasons, (r) => r.tenures[b] || 0) })) : TENURES.map((b) => ({ tenure: b, count: withTenure.filter((x) => x.tenure === b).length })),
    teams: own?.teams?.length ? [...own.teams].sort((a, b) => b.count - a.count) : countBy(inP, (x) => (teamsOf(x.teams).length ? teamsOf(x.teams) : ['No team'])).map(({ key, count }) => ({ team: key, count })),
    sources: countBy(inP, (x) => [x.source || 'Not set']).map(({ key, count }) => ({ source: key, count })),
    frequencies: countBy(inP, (x) => [x.frequency || 'Not set']).map(({ key, count }) => ({ frequency: key, count })),
    list: withTenure,
  };
}

// The recurring book: recurring service sets and what they bring in a week and a month.
export function recurringBook(sets) {
  const rec = (sets || []).filter((s) => R.intervalOf(s.frequency) && (s.fee || 0) > 0);
  const weeklyOf = (s) => s.fee / (R.intervalOf(s.frequency) / 7);
  const weekly = sum(rec, weeklyOf);
  const byFrequency = countBy(rec, (s) => [s.frequency]).map(({ key, count }) => {
    const these = rec.filter((s) => s.frequency === key);
    return { frequency: key, sets: count, weekly: r2(sum(these, weeklyOf)), averageFee: r2(sum(these, (s) => s.fee) / count) };
  });
  return { sets: rec.length, weekly: r2(weekly), monthly: r2((weekly * 52) / 12), averageFee: rec.length ? r2(sum(rec, (s) => s.fee) / rec.length) : null, byFrequency };
}

// Weekly headcount rows (Employee Turnover Annual) over a period.
export function turnoverSummary(weeks, from, to) {
  const w = (weeks || []).filter((x) => x.weekStart >= addDays(from, -6) && x.weekStart <= to);
  if (!w.length) return null;
  const hired = sum(w, (x) => x.hired);
  const terminated = sum(w, (x) => x.terminated);
  const avgHeadcount = sum(w, (x) => ((x.start || 0) + (x.end || 0)) / 2) / w.length;
  const last = w[w.length - 1];
  return { weeks: w.length, headcountStart: w[0].start, headcountEnd: last.end, hired, terminated, avgHeadcount: r1(avgHeadcount), periodTurnover: avgHeadcount ? r1((terminated / avgHeadcount) * 100) : null, rolling3: last.mma3, rolling12: last.mma12 };
}

// Weekly headcount rows grouped by calendar month.
export function turnoverByMonth(weeks, blocks) {
  return blocks.map((b) => {
    const w = (weeks || []).filter((x) => x.weekStart >= b.from && x.weekStart <= b.to);
    return { ...b, hired: sum(w, (x) => x.hired), terminated: sum(w, (x) => x.terminated), headcount: w.length ? w[w.length - 1].end : null, rolling12: w.length ? w[w.length - 1].mma12 : null };
  });
}

// The next 7 days from Revenue Future.
export function nextWeek(days) {
  if (!days?.length) return null;
  return { days, revenue: r2(sum(days, (d) => d.revenue)), weekAgo: r2(sum(days, (d) => d.revenueWeekAgo)), jobs: sum(days, (d) => d.jobs), jobsWeekAgo: sum(days, (d) => d.jobsWeekAgo) };
}

// Open capacity ahead (Revenue Production Planning), on days with cleaners on the schedule.
export function capacitySummary(days, from, to) {
  const d = (days || []).filter((x) => x.date >= from && x.date <= to);
  const staffed = d.filter((x) => (x.scheduledHours || 0) > 0);
  return {
    days: d.length,
    staffedDays: staffed.length,
    revenue: r2(sum(d, (x) => x.revenue)),
    jobs: sum(d, (x) => x.pendingJobs),
    allowedHours: r1(sum(d, (x) => x.allowedHours)),
    scheduledHours: r1(sum(staffed, (x) => x.scheduledHours)),
    openHours: r1(sum(staffed, (x) => Math.max(x.unusedHours || 0, 0))),
    lastStaffedDay: staffed.length ? staffed[staffed.length - 1].date : null,
  };
}

// Each service set's revenue per labour hour (MaidCentral's Gross Profit by Service Set): its
// labour per clean is the period's own (Total Labor Hrs ÷ completed cleans; "Closed Jobs" are
// completed cleans already closed out, so they aren't counted twice). `usualRate`: the
// business's own revenue per labour hour, for "at your usual rate" prices.
export function setRates(sets, usualRate = null) {
  return (sets || []).map((s) => {
    const visits = s.complete || 0;
    const perVisit = visits > 0 && s.laborHours > 0 ? s.laborHours / visits : s.avgLaborHours > 0 ? s.avgLaborHours : null;
    const labourHours = s.laborHours > 0 ? s.laborHours : perVisit ? perVisit * visits : 0;
    const revenue = s.revenue || 0;
    const atUsual = usualRate && perVisit ? Math.ceil((perVisit * usualRate) / 5) * 5 : null;
    return {
      ...s,
      teams: s.teams || null,
      recurring: Boolean(R.intervalOf(s.frequency)),
      visits,
      labourHours: r2(labourHours),
      perVisitHours: r2(perVisit),
      overAllowed: perVisit && s.allowedHours > 0 ? r2(perVisit - s.allowedHours) : null,
      perLabourHour: labourHours > 0 ? r2(revenue / labourHours) : null,
      atUsual,
      belowUsual: atUsual && s.fee ? r2(atUsual - s.fee) : null,
      monthlyBelow: atUsual && s.fee && atUsual > s.fee ? r2((atUsual - s.fee) * R.visitsPerMonth(s.frequency)) : 0,
    };
  });
}

const groupRates = (rows, keysOf) => {
  const m = new Map();
  for (const r of rows) for (const k of keysOf(r)) {
    const share = 1 / Math.max(keysOf(r).length, 1);
    const x = m.get(k) || { key: k, sets: 0, visits: 0, revenue: 0, labourHours: 0 };
    x.sets += 1;
    x.visits += r.visits * share;
    x.revenue += (r.revenue || 0) * share;
    x.labourHours += r.labourHours * share;
    m.set(k, x);
  }
  return [...m.values()]
    .map((x) => ({ ...x, visits: r1(x.visits), revenue: r2(x.revenue), labourHours: r1(x.labourHours), perLabourHour: x.labourHours ? r2(x.revenue / x.labourHours) : null, perVisit: x.visits ? r2(x.revenue / x.visits) : null }))
    .sort((a, b) => b.revenue - a.revenue);
};

// ---------- The recurring customer base, month by month ----------
//
// Is the recurring base growing or shrinking? Sales KPI's "sold" and "lost" can't say on their
// own: a customer who changes frequency or price shows in MaidCentral as one service set
// cancelled and another booked. So the base is counted directly: at each month end, the
// customers (by name) with a recurring service set that had a visit in the 5 weeks before it
// (done, skipped or booked: they're on the books), from Gross Profit by Service Set for those
// weeks. 5 weeks covers every-4-weeks customers. Comparing one month end with the one before
// shows who joined, who left, and how much the customers who stayed changed (price or
// frequency), in weekly value (a $200 clean every 2 weeks is $100 a week).
export const BASE_WINDOW = 35;

// Recurring customers in a list of service sets: name key -> { customer, weekly, fee, frequency }.
export function recurringMembers(sets) {
  const m = new Map();
  for (const s of sets || []) {
    const interval = R.intervalOf(s.frequency);
    const k = R.personKey(s.customer);
    if (!interval || !k) continue;
    const x = m.get(k) || { customer: s.customer, weekly: 0, sets: 0, fee: 0, frequency: s.frequency, teams: s.teams || null, zone: s.zone || null, source: s.source || null };
    x.weekly += (s.fee || 0) / (interval / 7);
    x.sets += 1;
    if ((s.fee || 0) >= x.fee) Object.assign(x, { fee: s.fee || 0, frequency: s.frequency });
    m.set(k, x);
  }
  for (const x of m.values()) x.weekly = r2(x.weekly);
  return m;
}

// The dates the base is counted on: the end of the month before the trend starts (so the
// first month's joins and leaves show), each month end, and yesterday for this month.
export function basePoints(blocks, today) {
  const yesterday = addDays(today, -1);
  const out = [];
  if (blocks.length) {
    const start = addDays(blocks[0].from, -1);
    const d = new Date(`${start}T00:00:00Z`);
    const month = `${d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })} ${d.getUTCFullYear()}`;
    out.push(monthPoint(month, start, false));
  }
  for (const b of blocks) {
    const date = b.partial ? yesterday : b.to;
    if (out.length && date <= out[out.length - 1].date) continue;
    out.push(b.partial ? { label: `Now (${b.label.split(' ')[0]} ${Number(date.slice(8))})`, month: b.label, date, partial: true, tick: 'Now', at: 'now', since: 'now' } : monthPoint(b.label, date, false));
  }
  return out;
}
const monthPoint = (month, date, partial) => ({ label: `End of ${month}`, month, date, partial, tick: month.split(' ')[0], at: `at the end of ${month}`, since: `end of ${month}` });

// Week ends (Saturdays: MaidCentral's weeks run Sunday to Saturday) for the last n weeks, the
// week before them (so the first week's joins and leaves show), and yesterday for this week.
export function weekPoints(today, n) {
  const yesterday = addDays(today, -1);
  const lastSaturday = addDays(today, -(new Date(`${today}T00:00:00Z`).getUTCDay() + 1));
  const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
  const name = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const out = [];
  for (let k = n; k >= 0; k--) {
    const end = addDays(lastSaturday, -7 * k);
    out.push({ label: `Week to ${name(end)}`, date: end, weekStart: addDays(end, -6), partial: false, tick: md(end), at: `in the week to ${name(end)}`, since: name(end) });
  }
  if (yesterday > lastSaturday) out.push({ label: `Now (${name(yesterday)})`, date: yesterday, weekStart: addDays(lastSaturday, 1), partial: true, tick: 'Now', at: 'now', since: 'now' });
  return out;
}

// The same service set read in several windows counts once.
export function uniqueSets(sets) {
  const m = new Map();
  for (const s of sets || []) m.set(s.serviceSetId || `${R.personKey(s.customer)}|${s.frequency}|${s.fee}|${s.home || ''}`, s);
  return [...m.values()];
}

// A customer is only lost after this many days without a clean (the same rule as UrbanMop's
// KPI scorecard): a skip, a pause or a long gap between cleans is not a loss.
export const GRACE_DAYS = 90;

// The raw counts above only see visits in the 5 weeks before each date, so on their own they
// count a customer who skips a few cleans (or cleans every 6 or 8 weeks, or monthly while away)
// as lost, and date a loss to the month their last visit fell out of the window, not the month
// they cancelled. Settling fixes both, per customer, before churn is counted:
// - Gaps: missing from a count but counted again within GRACE_DAYS → a customer throughout.
// - Booked: missing from the last count but with a next clean booked now (Customer Stats), and
//   no more than GRACE_DAYS between their last clean and that next one → still a customer.
// - Date of the loss: a customer who is lost and has a recurring cancellation recorded around
//   then (Cancelled Service) is lost on that date: an October cancellation is October churn.
// points: [{ date, members }] in date order; cancellations: Cancelled Service rows; customers:
// Customer Stats rows ({ name, lastCleaning, nextCleaning }); today: ISO date.
export function settleMembers(points, { cancellations = [], customers = [], today = null } = {}) {
  if (!points?.length) return points || [];
  const n = points.length;
  const members = points.map((p) => new Map(p.members));
  const keys = new Set(points.flatMap((p) => [...p.members.keys()]));
  const stats = new Map();
  for (const c of customers || []) {
    const k = R.personKey(c.name);
    if (k) stats.set(k, [...(stats.get(k) || []), c]);
  }
  const cancels = new Map();
  for (const c of cancellations || []) {
    const k = R.personKey(c.customer);
    if (k && c.cancelledOn && R.intervalOf(c.frequency)) cancels.set(k, [...(cancels.get(k) || []), c.cancelledOn]);
  }
  const copy = (k, from, extra) => ({ ...members[from].get(k), ...extra });
  for (const k of keys) {
    const at = () => members.map((m) => m.has(k));
    // Booked now: still a customer at the last count.
    if (today && !members[n - 1].has(k)) {
      const seen = at().lastIndexOf(true);
      const next = (stats.get(k) || [])
        .filter((c) => c.nextCleaning && c.nextCleaning >= today)
        .find((c) => daysBetween(c.lastCleaning || points[seen].date, c.nextCleaning) <= GRACE_DAYS);
      if (next) members[n - 1].set(k, copy(k, seen, { bookedNext: next.nextCleaning }));
    }
    // Gaps of up to GRACE_DAYS between counts: a customer throughout.
    let present = at();
    let last = -1;
    for (let i = 0; i < n; i++) {
      if (!present[i]) continue;
      if (last >= 0 && i - last > 1 && daysBetween(points[last].date, points[i].date) <= GRACE_DAYS) {
        for (let j = last + 1; j < i; j++) members[j].set(k, copy(k, last, { onBreak: true }));
      }
      last = i;
    }
    // Each loss (counted, then not at the next count) dated by its recorded cancellation.
    present = at();
    const dates = cancels.get(k) || [];
    for (let e = 0; e < n - 1; e++) {
      if (!present[e] || present[e + 1]) continue;
      const from = addDays(points[e].date, -(BASE_WINDOW - 1));
      const to = addDays(points[e + 1].date, 31);
      const on = dates.filter((d) => d >= from && d <= to).sort().pop();
      if (!on) continue;
      let start = e;
      while (start > 0 && present[start - 1]) start--;
      // Cancelled before this count: lost in the month of the cancellation, not the next one.
      // (Never earlier than their first count, so a customer who joined still shows joining.)
      for (let j = e; j > start && points[j].date >= on; j--) members[j].delete(k);
      // Cancelled after the count that first missed them: still a customer until that date.
      for (let j = e + 1; j < n && !present[j] && points[j].date < on; j++) members[j].set(k, copy(k, e, { cancelledOn: on }));
    }
  }
  return points.map((p, i) => ({ ...p, members: members[i] }));
}

// Base counts and the change between one count and the next. points: [{ label, date, members }]
// Churn = customers who left ÷ customers at the count before. Of those who joined, "returning"
// were customers at an earlier count (back after a break); of those who left, "came back" are
// customers again at a later count, so churn "not back" leaves out breaks. Points are settled
// (settleMembers) first, so a break shorter than GRACE_DAYS is neither a loss nor a return.
export function baseTrend(points) {
  const out = [];
  let prev = null;
  const keysAt = points.map((p) => new Set(p.members.keys()));
  const union = (from, to) => {
    const u = new Set();
    for (let j = Math.max(from, 0); j <= Math.min(to, keysAt.length - 1); j++) for (const k of keysAt[j]) u.add(k);
    return u;
  };
  for (const [i, p] of points.entries()) {
    const members = [...p.members.values()];
    const weekly = sum(members, (x) => x.weekly);
    const byFrequency = countBy(members, (x) => [x.frequency]).map(({ key, count }) => ({ frequency: key, customers: count }));
    const row = { label: p.label, month: p.month, tick: p.tick, at: p.at, since: p.since, date: p.date, partial: p.partial, customers: p.members.size, sets: sum(members, (x) => x.sets), weekly: r2(weekly), monthly: r2((weekly * 52) / 12), averageWeekly: members.length ? r2(weekly / members.length) : null, byFrequency };
    if (prev) {
      const joined = [...p.members.keys()].filter((k) => !prev.members.has(k));
      const left = [...prev.members.keys()].filter((k) => !p.members.has(k));
      const stayed = [...p.members.keys()].filter((k) => prev.members.has(k));
      const change = (k) => p.members.get(k).weekly - prev.members.get(k).weekly;
      const up = stayed.filter((k) => change(k) > 1);
      const down = stayed.filter((k) => change(k) < -1);
      const who = (map) => (k) => ({ customer: map.get(k).customer, frequency: map.get(k).frequency, fee: map.get(k).fee, weekly: map.get(k).weekly, teams: map.get(k).teams, source: map.get(k).source });
      const earlier = union(0, i - 2);
      const later = union(i + 1, points.length - 1);
      const returning = new Set(joined.filter((k) => earlier.has(k)));
      const cameBack = new Set(left.filter((k) => later.has(k)));
      Object.assign(row, {
        joined: joined.length,
        returning: returning.size,
        brandNew: joined.length - returning.size,
        left: left.length,
        cameBack: cameBack.size,
        notBack: left.length - cameBack.size,
        start: prev.members.size,
        churn: prev.members.size ? r1((left.length / prev.members.size) * 100) : null,
        churnNotBack: prev.members.size ? r1(((left.length - cameBack.size) / prev.members.size) * 100) : null,
        net: joined.length - left.length,
        weeklyJoined: r2(sum(joined, (k) => p.members.get(k).weekly)),
        weeklyLeft: r2(sum(left, (k) => prev.members.get(k).weekly)),
        weeklyChanged: r2(sum(stayed, change)),
        upgrades: up.length,
        downgrades: down.length,
        weeklyNet: r2(weekly - sum([...prev.members.values()], (x) => x.weekly)),
        joinedList: joined.map((k) => ({ ...who(p.members)(k), returning: returning.has(k) })).sort((a, b) => b.weekly - a.weekly),
        leftList: left.map((k) => ({ ...who(prev.members)(k), cameBack: cameBack.has(k) })).sort((a, b) => b.weekly - a.weekly),
        changedList: [...up, ...down].map((k) => ({ ...who(p.members)(k), before: prev.members.get(k).weekly, beforeFrequency: prev.members.get(k).frequency, beforeFee: prev.members.get(k).fee, change: r2(change(k)) })).sort((a, b) => a.change - b.change),
      });
    }
    out.push(row);
    prev = p;
  }
  return out;
}

// From the first count to the last: the answer to "growing or shrinking?". `members`: the last
// count's customers; `cancellations`: Cancelled Service rows covering the same months.
export function baseSummary(trend, { members = null, cancellations = [] } = {}) {
  const rows = (trend || []).filter((r) => r.customers > 0);
  if (!rows.length) return null;
  const first = rows[0];
  const last = rows[rows.length - 1];
  const steps = rows.slice(1);
  if (!steps.length) return { first, last, months: rows };
  const full = steps.filter((r) => !r.partial);
  const starts = sum(full, (r) => r.start);
  const lastFull = full[full.length - 1] || null;
  const beforeFull = full[full.length - 2] || null;
  return {
    churn: {
      average: starts ? r1((sum(full, (r) => r.left) / starts) * 100) : null,
      averageNotBack: starts ? r1((sum(full, (r) => r.notBack) / starts) * 100) : null,
      last: lastFull && { label: lastFull.label, month: lastFull.month, tick: lastFull.tick, churn: lastFull.churn, churnNotBack: lastFull.churnNotBack, left: lastFull.left, start: lastFull.start, cameBack: lastFull.cameBack },
      before: beforeFull && { label: beforeFull.label, month: beforeFull.month, churn: beforeFull.churn, churnNotBack: beforeFull.churnNotBack },
      steps: full.length,
    },
    returning: sum(steps, (r) => r.returning),
    brandNew: sum(steps, (r) => r.brandNew),
    cameBack: sum(steps, (r) => r.cameBack),
    first: { label: first.label, month: first.month, at: first.at, since: first.since, date: first.date, customers: first.customers, sets: first.sets, weekly: first.weekly, monthly: first.monthly },
    last: { label: last.label, at: last.at, date: last.date, customers: last.customers, sets: last.sets, weekly: last.weekly, monthly: last.monthly },
    change: last.customers - first.customers,
    changeShare: pct(last.customers - first.customers, first.customers),
    weeklyChange: r2(last.weekly - first.weekly),
    weeklyChangeShare: pct(last.weekly - first.weekly, first.weekly),
    joined: sum(steps, (r) => r.joined),
    left: sum(steps, (r) => r.left),
    weeklyJoined: r2(sum(steps, (r) => r.weeklyJoined)),
    weeklyLeft: r2(sum(steps, (r) => r.weeklyLeft)),
    weeklyChanged: r2(sum(steps, (r) => r.weeklyChanged)),
    upgrades: sum(steps, (r) => r.upgrades),
    downgrades: sum(steps, (r) => r.downgrades),
    averageJoined: r1(sum(steps, (r) => r.joined) / steps.length),
    averageLeft: r1(sum(steps, (r) => r.left) / steps.length),
    // Cancellations since the first count whose customer is still a recurring customer now
    // (they changed service rather than leaving).
    // Only cancellations at least 5 weeks before the last count, so a customer counted now had
    // a visit after cancelling (not just before it).
    cancelledButStayed: members && cancellations.length ? (() => {
      const since = cancellations.filter((x) => x.cancelledOn > first.date && x.cancelledOn <= addDays(last.date, -BASE_WINDOW) && R.intervalOf(x.frequency));
      return { cancellations: since.length, stillCustomers: since.filter((x) => members.has(R.personKey(x.customer))).length };
    })() : null,
    months: rows,
  };
}

function baseInsights(b) {
  if (!b?.months || b.months.length < 2) return [];
  const out = [];
  const grew = b.change > 0;
  out.push({
    tone: b.change > 0 ? 'good' : b.change < 0 ? 'bad' : 'info',
    tab: 'recurring',
    text: `The recurring customer base ${b.change === 0 ? 'held steady' : grew ? 'grew' : 'shrank'}: ${b.first.customers} unique recurring customers ${b.first.at}, ${b.last.customers} now (${b.change > 0 ? '+' : ''}${b.change}, ${b.changeShare > 0 ? '+' : ''}${b.changeShare}%). Their weekly value went from ${money(b.first.weekly)} to ${money(b.last.weekly)} (${b.weeklyChange >= 0 ? '+' : '−'}${money(b.weeklyChange)} a week, about ${b.weeklyChange >= 0 ? '+' : '−'}${money((b.weeklyChange * 52) / 12)} a month).`,
  });
  if (b.joined || b.left) out.push({ tone: 'info', tab: 'recurring', text: `${b.joined && b.left ? 'You are gaining as well as losing: ' : ''}${b.joined} recurring customers joined and ${b.left} left since ${b.first.since} (about ${b.averageJoined} joined and ${b.averageLeft} left a ${b.unit || 'month'}). New ones brought +${money(b.weeklyJoined)} a week, the ones who left took −${money(b.weeklyLeft)}, and price and frequency changes for those who stayed ${b.weeklyChanged >= 0 ? 'added' : 'took'} ${money(b.weeklyChanged)} a week.` });
  if (b.churn?.average != null) {
    const per = b.unit === 'week' ? 'week' : 'month';
    const l = b.churn.last;
    out.push({ tone: b.churn.average >= 5 ? 'warn' : 'info', tab: 'recurring', text: `${per === 'week' ? 'Weekly' : 'Monthly'} churn: on average ${b.churn.average}% of recurring customers left each ${per} (${b.churn.averageNotBack}% without coming back since)${l ? `; ${per === 'week' ? `the ${l.label.toLowerCase()}` : l.month} ${l.churn}% (${l.left} of ${l.start})` : ''}.` });
  }
  if (b.cancelledButStayed?.stillCustomers) out.push({ tone: 'info', tab: 'recurring', text: `${b.cancelledButStayed.stillCustomers} of the ${b.cancelledButStayed.cancellations} recurring cancellations since ${b.first.since} (up to 5 weeks ago) were customers who are still recurring today: they changed their service (frequency, home or price) rather than leaving.` });
  return out;
}

// Unique recurring customers over time (month ends or week ends), the change between counts,
// the frequency mix, and the highest and lowest counts.
export function buildRecurring(d, { by }) {
  const trend = d.points?.length ? baseTrend(d.points) : [];
  const unit = by === 'week' ? 'week' : 'month';
  const b = trend.length ? baseSummary(trend, { members: d.points[d.points.length - 1].members, cancellations: d.cancels?.list || [] }) : null;
  const rows = b?.months || [];
  const peak = rows.reduce((m, r) => (!m || r.customers > m.customers ? r : m), null);
  const low = rows.reduce((m, r) => (!m || r.customers < m.customers ? r : m), null);
  const frequencies = [...new Set(rows.flatMap((r) => r.byFrequency.map((f) => f.frequency)))].sort((a, c) => (R.intervalOf(a) || 99) - (R.intervalOf(c) || 99));
  const freqOf = (r, f) => r.byFrequency.find((x) => x.frequency === f)?.customers || 0;
  const points = rows.map((r) => ({ ...r, frequencies: Object.fromEntries(frequencies.map((f) => [f, freqOf(r, f)])) }));
  const out = {
    by: unit,
    summary: b && { ...b, unit, months: points },
    points,
    frequencies,
    peak: peak && { label: peak.label, customers: peak.customers, date: peak.date },
    low: low && { label: low.label, customers: low.customers, date: low.date },
    firstData: rows[0]?.date || null,
  };
  const ins = baseInsights(out.summary);
  if (peak && rows.length > 2 && peak.customers !== low.customers && peak !== rows[rows.length - 1]) ins.push({ tone: 'info', text: `The most was ${peak.customers} ${peak.at}; the fewest ${low.customers} ${low.at}.` });
  if (rows.length > 1) {
    const f = rows[0];
    const l = rows[rows.length - 1];
    const moves = frequencies.map((q) => [q, freqOf(l, q) - freqOf(f, q)]).filter(([, n]) => n).sort((a, c) => a[1] - c[1]);
    if (moves.length) ins.push({ tone: 'info', text: `By frequency since ${f.since}: ${moves.map(([q, n]) => `${q.toLowerCase()} ${n > 0 ? '+' : ''}${n} (${freqOf(f, q)} → ${freqOf(l, q)})`).join(', ')}.` });
  }
  out.insights = ins;
  return out;
}

// ---------- Why customers leave: what's behind the churn, month by month ----------
//
// For each month: customers who left (no visit in 5 weeks) and of them, how many had a recurring
// cancellation recorded in MaidCentral (from 6 weeks before the month to a week after it), how
// many had none (their visits stopped) and how many came back later; MaidCentral's recurring
// cancellations dated in the month, how many give "Other" or no reason, how many were customers
// still on the books 5 weeks or more later (a change recorded as a cancellation), how many came
// within 60 days of starting, and what their notes are about (themes only); whose customers the
// losses were (Sales KPI's "created by" on each loss: who created the customer's quote, which is
// not who recorded the cancellation); and the skip rate (Job Count). Then a recent
// stretch against the months before it and the same months a year earlier.
const NOTE_TAGS = [
  ['Pause or break', /\b(hold|paus|break|vacation|travel|out of town|snowbird|surgery|baby|temporar|for now|resume|restart|will call|call (back|when))/i],
  ['Schedule or frequency change', /\b(frequen|every (2|two|3|three|4|four|other)|monthly|bi-?weekly|weekly|switch|chang|reschedul|new day|different day|time slot|less often|more often|new (service|set))/i],
  ['Moving', /\b(mov(e|ed|ing)|relocat|sold (the |their )?house|new (house|home)|selling)/i],
  ['Price', /\b(price|expens|afford|cost|budget|raise|increase|cheaper|money)/i],
  ['Quality', /\b(quality|not clean|missed|unhappy|complain|poor|damag|dirty|disappoint|careless|rush)/i],
  ['Another company or cleaner', /\b(another (company|service|cleaner)|other company|competitor|hired|own cleaner|family|daughter|do it (themselves|herself|himself))/i],
  ['Payment', /\b(pay|card|declin|collections|owe)/i],
  ['Health', /\b(sick|health|hospital|passed away|died|illness|cancer|assisted living)/i],
];
export const NOTE_THEMES = [...NOTE_TAGS.map(([t]) => t), 'Other note', 'No note'];
export function noteTag(note) {
  const t = String(note || '').trim();
  if (!t) return 'No note';
  const hit = NOTE_TAGS.find(([, re]) => re.test(t));
  return hit ? hit[0] : 'Other note';
}

export function buildChurnAudit(d, { since } = {}) {
  const points = d.points || [];
  const trend = points.length ? baseTrend(points) : [];
  const cancels = (d.cancels?.list || []).filter((c) => R.intervalOf(c.frequency));
  const byKey = new Map();
  for (const c of cancels) {
    const k = R.personKey(c.customer);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(c);
  }
  const items = (d.salesMonths || []).flatMap((m) => m.items || []);
  const days = d.jobs?.days || [];
  const rows = [];
  for (let i = 1; i < trend.length; i++) {
    const r = trend[i];
    const from = addDays(trend[i - 1].date, 1);
    const to = r.date;
    const leftKeys = (r.leftList || []).map((x) => R.personKey(x.customer));
    const hadCancel = (k) => (byKey.get(k) || []).some((c) => c.cancelledOn >= addDays(from, -42) && c.cancelledOn <= addDays(to, 7));
    const leftCancelled = leftKeys.filter(hadCancel).length;
    const inMonth = cancels.filter((c) => c.cancelledOn >= from && c.cancelledOn <= to);
    // A count at least 5 weeks after the cancellation: still a recurring customer there?
    const later = (c) => points.find((p) => p.date >= addDays(c.cancelledOn, BASE_WINDOW)) || null;
    const checkable = inMonth.filter(later);
    const stillCustomer = checkable.filter((c) => later(c).members.has(R.personKey(c.customer))).length;
    const lost = items.filter((x) => /lost/i.test(x.status) && x.date >= from && x.date <= to);
    const j = jobsSummary(days, from, to);
    rows.push({
      label: r.label,
      month: r.month,
      from,
      to,
      partial: r.partial,
      start: r.start,
      joined: r.joined,
      returning: r.returning,
      left: r.left,
      cameBack: r.cameBack,
      churn: r.churn,
      churnNotBack: r.churnNotBack,
      leftCancelled,
      leftNoCancel: r.left - leftCancelled,
      cancelled: inMonth.length,
      cancelledOther: inMonth.filter((c) => NO_REASON.test(c.reason)).length,
      stillCustomer,
      stillCheckable: checkable.length,
      early: inMonth.filter((c) => tenureOf(c.clientSince, c.cancelledOn) === '< 3 months').length,
      within60: inMonth.filter((c) => c.within60).length,
      themes: Object.fromEntries(NOTE_THEMES.map((t) => [t, inMonth.filter((c) => noteTag(c.notes) === t).length])),
      lost: lost.length,
      lostBy: Object.fromEntries(countBy(lost, (x) => [x.createdBy || 'Not recorded']).map(({ key, count }) => [key, count])),
      skipped: j.skipped.n,
      visits: j.booked.n,
      skipRate: j.skipRate,
      cancelledVisits: j.cancelled.n,
    });
  }
  const full = rows.filter((r) => !r.partial);
  // The recent stretch: from `since` (a month, "2026-07") to the last full month; else the last 5.
  const sinceAt = since ? full.findIndex((r) => r.from.slice(0, 7) === since) : -1;
  const startAt = sinceAt >= 0 ? sinceAt : Math.max(full.length - 5, 0);
  const recent = full.slice(startAt);
  const before = full.slice(Math.max(startAt - 6, 0), startAt);
  const lastYear = full.filter((r) => recent.some((x) => x.from.slice(0, 7) === `${Number(r.from.slice(0, 4)) + 1}${r.from.slice(4, 7)}`));
  const name = (rs) => (rs.length ? `${rs[0].month}${rs.length > 1 ? ` – ${rs[rs.length - 1].month}` : ''}` : null);
  const agg = (rs) => {
    if (!rs.length) return null;
    const t = (k) => sum(rs, (r) => r[k]);
    const merge = (k) => {
      const m = {};
      for (const r of rs) for (const [key, n] of Object.entries(r[k])) m[key] = (m[key] || 0) + n;
      return m;
    };
    return {
      label: name(rs),
      months: rs.length,
      churn: pct(t('left'), t('start')),
      churnNotBack: pct(t('left') - t('cameBack'), t('start')),
      leftPerMonth: r1(t('left') / rs.length),
      joinedPerMonth: r1(t('joined') / rs.length),
      leftNoCancelShare: pct(t('leftNoCancel'), t('left')),
      cameBackShare: pct(t('cameBack'), t('left')),
      cancelledPerMonth: r1(t('cancelled') / rs.length),
      cancellationsPer100: pct(t('cancelled'), t('start')),
      otherShare: pct(t('cancelledOther'), t('cancelled')),
      stillShare: pct(t('stillCustomer'), t('stillCheckable')),
      earlyShare: pct(t('early'), t('cancelled')),
      within60Share: pct(t('within60'), t('cancelled')),
      skipRate: pct(t('skipped'), t('visits')),
      lostPerMonth: r1(t('lost') / rs.length),
      themes: merge('themes'),
      lostBy: merge('lostBy'),
      cancelled: t('cancelled'),
      left: t('left'),
    };
  };
  const groups = { before: agg(before), recent: agg(recent), lastYear: agg(lastYear) };
  const out = { rows, groups, since: recent[0]?.from.slice(0, 7) || null, months: full.map((r) => ({ value: r.from.slice(0, 7), label: r.month })) };
  out.insights = churnAuditInsights(groups);
  return out;
}

function churnAuditInsights({ before: b, recent: r, lastYear: y }) {
  const out = [];
  if (!r) return out;
  const vs = (k, unit = '%') => [b?.[k] != null && `${b[k]}${unit} in ${b.label}`, y?.[k] != null && `${y[k]}${unit} in ${y.label}`].filter(Boolean).join(' and ') || 'no earlier figure';
  out.push({ tone: b && r.churn > b.churn + 1 ? 'bad' : 'info', text: `${r.churn}% of recurring customers left each month in ${r.label} (${r.leftPerMonth} a month), against ${vs('churn')}. ${r.joinedPerMonth} joined a month, against ${[b && `${b.joinedPerMonth} in ${b.label}`, y && `${y.joinedPerMonth} in ${y.label}`].filter(Boolean).join(' and ')}.` });
  if (b && r.leftNoCancelShare != null) out.push({ tone: r.leftNoCancelShare > (b.leftNoCancelShare ?? 0) + 10 ? 'warn' : 'info', text: `Of the customers who left in ${r.label}, ${r.leftNoCancelShare}% had no cancellation recorded in MaidCentral (their visits just stopped), against ${vs('leftNoCancelShare')}. ${r.cameBackShare}% have come back since (recent months have had less time to).` });
  if (b && r.cancelledPerMonth != null) out.push({ tone: r.cancellationsPer100 > (b.cancellationsPer100 ?? 0) + 1 ? 'warn' : 'info', text: `MaidCentral recorded ${r.cancelledPerMonth} recurring cancellations a month in ${r.label} (${r.cancellationsPer100} per 100 customers), against ${vs('cancelledPerMonth', '')} a month.` });
  if (b && r.otherShare != null) out.push({ tone: r.otherShare > (b.otherShare ?? 0) + 15 ? 'warn' : 'info', text: `${r.otherShare}% of those cancellations give "Other" or no reason, against ${vs('otherShare')}.` });
  if (b && r.stillShare != null) out.push({ tone: r.stillShare > (b.stillShare ?? 0) + 10 ? 'warn' : 'info', text: `${r.stillShare}% of the cancellations were customers still on the books 5 weeks later (a frequency, price or home change recorded as a cancellation, not a loss), against ${vs('stillShare')}.` });
  if (b && r.skipRate != null) out.push({ tone: r.skipRate > (b.skipRate ?? 0) + 2 ? 'warn' : 'info', text: `${r.skipRate}% of booked visits were skipped in ${r.label}, against ${vs('skipRate')}.` });
  if (b && r.earlyShare != null) out.push({ tone: r.earlyShare > (b.earlyShare ?? 0) + 10 ? 'warn' : 'info', text: `${r.earlyShare}% of the cancellations came within 3 months of starting, against ${vs('earlyShare')}.` });
  const top = (g) => Object.entries(g?.themes || {}).filter(([t]) => t !== 'No note').sort((a, c) => c[1] - a[1]).filter(([, n]) => n).slice(0, 3);
  const noNote = (g) => (g?.cancelled ? pct(g.themes['No note'] || 0, g.cancelled) : null);
  if (r.cancelled) out.push({ tone: 'info', text: `Cancellation notes in ${r.label}: ${top(r).map(([t, n]) => `${t.toLowerCase()} (${n})`).join(', ') || 'none with a theme'}; ${noNote(r)}% have no note${noNote(b) != null ? ` (${noNote(b)}% in ${b.label})` : ''}.` });
  const people = (g) => Object.entries(g?.lostBy || {}).sort((a, c) => c[1] - a[1]);
  if (b && people(r).length) {
    const newcomers = people(r).filter(([n]) => !(b.lostBy || {})[n] && n !== 'Not recorded');
    out.push({ tone: 'info', text: `Losses in ${r.label} by who signed the customer up (Sales KPI's "created by"): ${people(r).slice(0, 4).map(([n, c]) => `${n} (${c})`).join(', ')}; in ${b.label}: ${people(b).slice(0, 4).map(([n, c]) => `${n} (${c})`).join(', ') || 'nobody'}.${newcomers.length ? ` ${newcomers.map(([n]) => n).join(' and ')} had none before.` : ''}` });
  }
  return out;
}

// ---------- Sections ----------

export function buildOverview(d, { period: P, previous: Q, today }) {
  const jobsNow = d.jobs ? jobsSummary(d.jobs.days, P.from, P.to) : null;
  const jobsBefore = d.jobs ? jobsSummary(d.jobs.days, Q.from, Q.to) : null;
  const staffNow = d.staff ? staffSummary(d.staff.cleaners) : null;
  const staffBefore = d.staffPrev ? staffSummary(d.staffPrev.cleaners) : null;
  const perHour = (j, s) => (j && s?.clockHours ? r2(j.revenue / s.clockHours) : null);
  const cancelNow = d.cancelsNow ? cancellationSummary(d.cancelsNow.list, P.from, P.to, d.cancelsNow.summary) : d.cancels ? cancellationSummary(d.cancels.list, P.from, P.to) : null;
  const cancelBefore = d.cancels ? cancellationSummary(d.cancels.list, Q.from, Q.to) : null;
  const ahead = d.future ? nextWeek(d.future.days) : null;
  const team = d.turnover ? turnoverSummary(d.turnover.weeks, P.from, P.to) : null;
  const latestTurnover = d.turnover?.weeks?.length ? d.turnover.weeks[d.turnover.weeks.length - 1] : null;
  const booked30 = d.plan ? capacitySummary(d.plan.days, today, addDays(today, 29)) : null;
  const scores = d.scores ? { now: d.scores.now, before: d.scores.before, followUp: d.scores.followUp?.length || 0 } : null;
  const base = d.basePoints?.length ? baseSummary(baseTrend(d.basePoints), { members: d.basePoints[d.basePoints.length - 1].members, cancellations: d.cancels?.list || [] }) : null;
  const out = {
    base: base && { ...base, months: base.months.map(({ joinedList, leftList, changedList, ...r }) => r) },
    jobs: { now: jobsNow, before: jobsBefore },
    perPaidHour: { now: perHour(jobsNow, staffNow), before: perHour(jobsBefore, staffBefore) },
    staff: { now: staffNow, before: staffBefore },
    sales: { now: d.sales?.company || null, before: d.salesPrev?.company || null },
    cancellations: { now: cancelNow && { ...cancelNow, list: undefined, reasons: undefined }, before: cancelBefore && { count: cancelBefore.count, monthlyLost: cancelBefore.monthlyLost, early: cancelBefore.early } },
    ahead,
    team: team && { ...team, latest12: latestTurnover?.mma12 ?? null, headcountNow: latestTurnover?.end ?? null },
    booked30,
    scores,
  };
  out.insights = [...baseInsights(base).slice(0, 2), ...overviewInsights(out, { cancelNow })];
  return out;
}

function overviewInsights(o, { cancelNow }) {
  const out = [];
  const j = o.jobs.now;
  if (j && j.lostShare >= 5) out.push({ tone: j.lostShare >= 10 ? 'bad' : 'warn', tab: 'money', text: `Skipped and cancelled visits cost ${money(j.lost.amount)}: ${j.lostShare}% of what was booked (skips ${money(j.skipped.amount)}, cancellations ${money(j.cancelled.amount)}).` });
  const s = o.sales.now;
  if (s && (s.salesRecurring || s.lossRecurring)) {
    const net = s.netGainWeekly;
    out.push({ tone: net < 0 ? 'bad' : 'good', tab: 'sales', text: `Recurring business ${net < 0 ? 'shrank' : 'grew'} by ${money(net)} a week: ${plural(s.salesRecurring, 'recurring customer')} sold (+${money(s.salesRecurringWeekly)}/wk) and ${s.lossRecurring} lost (−${money(s.lossRecurringWeekly)}/wk).` });
  }
  if (cancelNow?.count >= 3) {
    if (cancelNow.early / cancelNow.count >= 0.3) out.push({ tone: 'warn', tab: 'customers', text: `${cancelNow.early} of the ${cancelNow.count} cancellations came within 3 months of starting. The first few cleans decide whether a customer stays.` });
    if (cancelNow.noReason / cancelNow.count >= 0.5) out.push({ tone: 'warn', tab: 'customers', text: `${pct(cancelNow.noReason, cancelNow.count)}% of cancellations are recorded as "Other" or with no reason, so MaidCentral can't show why customers leave. Picking the real reason when cancelling would.` });
  }
  const st = o.staff.now;
  if (st?.onJobsShare != null && st.onJobsShare < 75) out.push({ tone: 'warn', tab: 'cleaners', text: `Cleaners spent ${st.onJobsShare}% of their paid time on jobs. The other ${Math.round(st.clockHours - st.jobHours).toLocaleString('en-US')} paid hours went on driving, waiting and gaps between cleans.` });
  if (o.ahead && o.ahead.weekAgo > 0) {
    const ch = o.ahead.revenue - o.ahead.weekAgo;
    if (Math.abs(ch) / o.ahead.weekAgo >= 0.02) out.push({ tone: ch < 0 ? 'warn' : 'good', tab: 'money', text: `The next 7 days are booked at ${money(o.ahead.revenue)}, ${money(ch)} ${ch < 0 ? 'less' : 'more'} than the same days looked a week ago.` });
  }
  if (o.team?.latest12 != null && o.team.latest12 >= 60) out.push({ tone: 'warn', tab: 'cleaners', text: `Cleaner turnover is running at ${o.team.latest12}% a year (MaidCentral's 12-month average)${o.team.terminated ? `; ${o.team.terminated} left in this period and ${o.team.hired} started` : ''}.` });
  const sc = o.scores?.now;
  if (sc?.responses) {
    if (sc.concernShare >= 5) out.push({ tone: 'warn', tab: 'quality', text: `${sc.concernShare}% of scorecards raised concerns (0–2). ${o.scores.followUp} customer${o.scores.followUp === 1 ? '' : 's'} to follow up in Quality.` });
    else out.push({ tone: 'good', tab: 'quality', text: `Customers scored cleans ${sc.average} out of 4 on average (${sc.responses} scorecards).` });
  }
  return out;
}

export function buildMoney(d, { period: P, previous: Q, blocks, today }) {
  const days = d.jobs?.days || [];
  const now = jobsSummary(days, P.from, P.to);
  const before = jobsSummary(days, Q.from, Q.to);
  const yesterday = addDays(today, -1);
  const staffBy = new Map((d.staffMonths || []).map((x) => [x.from, staffSummary(x.cleaners)]));
  const months = blocks.map((b) => {
    const to = b.to < yesterday ? b.to : yesterday;
    const j = jobsSummary(days, b.from, to);
    const st = staffBy.get(b.from);
    return { label: b.label, from: b.from, to, partial: b.partial, revenue: j.revenue, booked: j.booked.amount, cleans: j.cleans, avgClean: j.avgClean, skipped: j.skipped.amount, cancelled: j.cancelled.amount, lostShare: j.lostShare, paidHours: st?.clockHours ?? null, perPaidHour: st?.clockHours ? r2(j.revenue / st.clockHours) : null };
  });
  const firstWithData = months.findIndex((m) => m.booked > 0);
  const daily = days.filter((x) => x.date >= P.from && x.date <= P.to).map((x) => ({ date: x.date, revenue: x.done.amount, cleans: x.done.n, skipped: x.skipped.amount, cancelled: x.cancelled.amount, booked: r2(x.done.amount + x.pending.amount + x.cancelled.amount + x.lockout.amount + x.skipped.amount) }));
  const wd = new Map();
  for (const x of daily) {
    if (!x.cleans) continue;
    const k = new Date(`${x.date}T00:00:00Z`).getUTCDay();
    const w = wd.get(k) || { day: k, days: 0, revenue: 0, cleans: 0 };
    w.days += 1;
    w.revenue += x.revenue;
    w.cleans += x.cleans;
    wd.set(k, w);
  }
  const weekdays = [1, 2, 3, 4, 5, 6, 0].filter((k) => wd.has(k)).map((k) => {
    const w = wd.get(k);
    return { day: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][k], days: w.days, averageRevenue: r2(w.revenue / w.days), averageCleans: r1(w.cleans / w.days) };
  });
  const weeks = d.byWeek?.weeks || [];
  const inP = weeks.filter((w) => w.weekStart && w.weekStart >= P.from && w.weekStart <= P.to);
  const recurring = d.byWeek && {
    year: d.byWeek.year,
    weeks,
    yearToDate: { gained: sum(weeks, (w) => w.gained), gainedWeekly: r2(sum(weeks, (w) => w.gainedWeekly)), lost: sum(weeks, (w) => w.lost), lostWeekly: r2(sum(weeks, (w) => w.lostWeekly)), netWeekly: r2(sum(weeks, (w) => w.netWeekly)) },
    period: { gained: sum(inP, (w) => w.gained), gainedWeekly: r2(sum(inP, (w) => w.gainedWeekly)), lost: sum(inP, (w) => w.lost), lostWeekly: r2(sum(inP, (w) => w.lostWeekly)), netWeekly: r2(sum(inP, (w) => w.netWeekly)), weeks: inP.length },
  };
  const staffNow = d.staff ? staffSummary(d.staff.cleaners) : null;
  const staffBefore = d.staffPrev ? staffSummary(d.staffPrev.cleaners) : null;
  const out = {
    now,
    before,
    perPaidHour: { now: staffNow?.clockHours ? r2(now.revenue / staffNow.clockHours) : null, before: staffBefore?.clockHours ? r2(before.revenue / staffBefore.clockHours) : null },
    paidHours: { now: staffNow?.clockHours ?? null, before: staffBefore?.clockHours ?? null },
    months: firstWithData > 0 ? months.slice(firstWithData) : months,
    daily,
    weekdays,
    recurring,
    past: d.past?.days || null,
    ahead: d.future ? nextWeek(d.future.days) : null,
    plan: d.plan ? { days: d.plan.days, next7: capacitySummary(d.plan.days, today, addDays(today, 6)), next30: capacitySummary(d.plan.days, today, addDays(today, 29)) } : null,
  };
  out.insights = moneyInsights(out);
  return out;
}

function moneyInsights(o) {
  const out = [];
  const n = o.now;
  if (n.booked.amount > 0) {
    if (n.skipShare >= 5) out.push({ tone: n.skipShare >= 10 ? 'bad' : 'warn', text: `Skips took ${money(n.skipped.amount)} (${n.skipShare}% of booked revenue, ${plural(n.skipped.n, 'visit')}). Filling skipped spots from the waitlist or charging a late-skip fee would recover part of it.` });
    if (n.cancelShare >= 2) out.push({ tone: 'warn', text: `Cancelled visits took ${money(n.cancelled.amount)} (${n.cancelShare}%).` });
  }
  const wk = o.weekdays.filter((w) => w.days >= 2);
  if (wk.length >= 3) {
    const best = [...wk].sort((a, b) => b.averageRevenue - a.averageRevenue)[0];
    const worst = [...wk].sort((a, b) => a.averageRevenue - b.averageRevenue)[0];
    if (best.averageRevenue > worst.averageRevenue * 1.15) out.push({ tone: 'info', text: `${worst.day}s bring the least (${money(worst.averageRevenue)} a day on average) and ${best.day}s the most (${money(best.averageRevenue)}). ${worst.day}s are the easiest day to sell.` });
  }
  if (o.recurring?.period?.weeks) {
    const p = o.recurring.period;
    if (p.netWeekly) out.push({ tone: p.netWeekly < 0 ? 'bad' : 'good', text: `Recurring revenue ${p.netWeekly < 0 ? 'fell' : 'rose'} by ${money(p.netWeekly)} a week over the period: ${p.gained} recurring service${p.gained === 1 ? '' : 's'} gained (+${money(p.gainedWeekly)}/wk), ${p.lost} lost (−${money(p.lostWeekly)}/wk).` });
  }
  return out;
}

// Pricing: revenue per labour hour for each service set, with no assumed costs. "Your usual
// rate" is the business's own revenue per labour hour across the service sets in the period;
// a clean's price "at your usual rate" is its usual hours × that rate, rounded up to $5.
export function buildPricing(d, { period: P }) {
  const base = setRates(d.sets?.sets || []);
  const withLabour = base.filter((r) => r.labourHours > 0);
  const labourHours = sum(withLabour, (r) => r.labourHours);
  const usualRate = labourHours ? r2(sum(withLabour, (r) => r.revenue) / labourHours) : null;
  const rows = setRates(d.sets?.sets || [], usualRate);
  const recurring = rows.filter((r) => r.recurring);
  // Well below the usual rate: a recurring clean whose revenue per labour hour is under 85% of it.
  const below = recurring.filter((r) => r.perLabourHour != null && r.complete > 0 && usualRate && r.perLabourHour < usualRate * 0.85 && r.belowUsual >= 5).sort((a, b) => b.monthlyBelow - a.monthlyBelow);
  const stale = recurring.filter((r) => (r.lastRateChangeDays || 0) >= 365).sort((a, b) => b.lastRateChangeDays - a.lastRateChangeDays);
  const slow = rows.filter((r) => r.overAllowed != null && r.complete >= 2 && r.overAllowed > 0.15 * r.allowedHours).sort((a, b) => b.overAllowed - a.overAllowed);
  const fast = rows.filter((r) => r.overAllowed != null && r.complete >= 2 && -r.overAllowed > 0.25 * r.allowedHours);
  const withRates = rows.filter((r) => r.labourHours > 0);
  const out = {
    period: P,
    usualRate,
    totals: {
      sets: rows.length,
      recurringSets: recurring.length,
      visits: sum(rows, (r) => r.visits),
      revenue: r2(sum(rows, (r) => r.revenue)),
      labourHours: r1(labourHours),
      perLabourHour: usualRate,
      belowCount: below.length,
      belowMonthly: r2(sum(below, (r) => r.monthlyBelow)),
      staleCount: stale.length,
      slowCount: slow.length,
      fastCount: fast.length,
    },
    book: recurringBook(rows),
    byFrequency: groupRates(withRates, (r) => [r.frequency || 'Not set']),
    byZone: groupRates(withRates, (r) => [r.zone || 'No zone']),
    byTeam: groupRates(withRates, (r) => (teamsOf(r.teams).length ? teamsOf(r.teams) : ['No team'])),
    bySource: groupRates(withRates, (r) => [r.source || 'Not set']),
    below: below.slice(0, 200),
    stale: stale.slice(0, 200),
    slow: slow.slice(0, 200),
    sets: rows.sort((a, b) => (a.perLabourHour ?? 9999) - (b.perLabourHour ?? 9999)),
  };
  out.insights = pricingInsights(out);
  return out;
}

function pricingInsights(o) {
  const out = [];
  const t = o.totals;
  if (t.perLabourHour) out.push({ tone: 'info', text: `Cleans brought $${t.perLabourHour} for each hour on the job across ${t.sets} service sets (MaidCentral's revenue and labour hours).` });
  if (t.belowCount) out.push({ tone: 'warn', text: `${plural(t.belowCount, 'recurring customer pays', 'recurring customers pay')} well under that rate for the time their clean takes. Bringing them to your usual rate would add about ${money(t.belowMonthly)} a month (list below).` });
  if (t.slowCount) out.push({ tone: 'warn', text: `${plural(t.slowCount, 'clean takes', 'cleans take')} more than 15% longer than its allowed hours on average. Their allowed hours (or price) may need updating.` });
  if (t.staleCount) out.push({ tone: 'info', text: `${plural(t.staleCount, 'recurring customer has', 'recurring customers have')} had the same price for a year or more.` });
  return out;
}

export function buildSales(d, { period: P }) {
  const now = d.sales?.company || null;
  const before = d.salesPrev?.company || null;
  const items = (d.sales?.items || []).filter((x) => !x.date || (x.date >= P.from && x.date <= P.to));
  const by = (keyOf) => {
    const m = new Map();
    for (const x of items) {
      const k = keyOf(x);
      const g = m.get(k) || { key: k, leads: 0, quotes: 0, sales: 0, lost: 0, salesValue: 0, lostWeekly: 0 };
      if (/needs contact/i.test(x.status)) g.leads += 1;
      else if (/quot/i.test(x.status)) g.quotes += 1;
      else if (/book/i.test(x.status)) (g.sales += 1), (g.salesValue += x.billRate);
      else if (/lost/i.test(x.status)) (g.lost += 1), (g.lostWeekly += Math.abs(x.weekly));
      m.set(k, g);
    }
    return [...m.values()].map((g) => ({ ...g, salesValue: r2(g.salesValue), lostWeekly: r2(g.lostWeekly), closeRate: pct(g.sales, g.leads) })).sort((a, b) => b.sales - a.sales || b.leads - a.leads);
  };
  const statusOf = (re) => items.filter((x) => re.test(x.status)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const out = {
    now,
    before,
    goals: d.sales?.goals || null,
    bySource: by((x) => x.source),
    byCreator: by((x) => x.createdBy || 'Not recorded'),
    people: (d.sales?.people || []).filter((p) => p.visible || p.leads || p.quotes || p.sales).sort((a, b) => b.sales - a.sales || b.leads - a.leads),
    months: (d.months || []).map((m) => ({ label: m.label, from: m.from, to: m.to, partial: m.partial, ...m.company })),
    sold: statusOf(/book/i),
    lost: statusOf(/lost/i),
  };
  const firstWithData = out.months.findIndex((m) => m.leads || m.salesTotal || m.lossTotal);
  if (firstWithData > 0) out.months = out.months.slice(firstWithData);
  out.insights = salesInsights(out);
  return out;
}

function salesInsights(o) {
  const out = [];
  const n = o.now;
  if (!n) return out;
  if (n.leads) out.push({ tone: 'info', text: `${plural(n.leads, 'lead')}, ${plural(n.quotes, 'quote')} and ${plural(n.salesTotal, 'sale')} (${n.salesRecurring} recurring, ${n.salesOneTime} one-time): ${pct(n.salesTotal, n.leads)}% of leads became a sale.` });
  if (n.salesRecurring || n.lossRecurring) out.push({ tone: n.netGainWeekly < 0 ? 'bad' : 'good', text: `Net recurring change: ${n.netGain > 0 ? '+' : ''}${n.netGain} customers, ${n.netGainWeekly < 0 ? '−' : '+'}${money(n.netGainWeekly)} a week (${n.salesRecurring} sold, ${n.lossRecurring} lost).` });
  const src = o.bySource.filter((s) => s.leads >= 5);
  if (src.length >= 2) {
    const best = [...src].sort((a, b) => (b.closeRate ?? 0) - (a.closeRate ?? 0))[0];
    const worst = [...src].sort((a, b) => (a.closeRate ?? 0) - (b.closeRate ?? 0))[0];
    if (best.key !== worst.key) out.push({ tone: 'info', text: `${best.key.trim()} leads close best (${best.closeRate}% of ${best.leads}); ${worst.key.trim()} leads close at ${worst.closeRate ?? 0}% (${worst.leads} leads).` });
  }
  const notSet = o.bySource.find((s) => /^(other|not set)$/i.test(s.key.trim()));
  const all = o.bySource.reduce((s, x) => s + x.leads + x.sales, 0);
  if (notSet && all && (notSet.leads + notSet.sales) / all >= 0.3) out.push({ tone: 'warn', text: `${pct(notSet.leads + notSet.sales, all)}% of leads and sales have the source "${notSet.key.trim()}", so it isn't clear which marketing brings customers. Choosing the real source when adding a lead fixes that.` });
  if (o.goals?.recurringSales) out.push({ tone: n.salesRecurring >= o.goals.recurringSales ? 'good' : 'warn', text: `Recurring sales: ${n.salesRecurring} against a goal of ${o.goals.recurringSales}.` });
  return out;
}

export function buildCustomers(d, { period: P, previous: Q, blocks, today }) {
  const base = d.base?.customers || [];
  const booked = base.filter((c) => c.nextCleaning && c.nextCleaning >= today);
  const recent = base.filter((c) => c.lastCleaning && c.lastCleaning >= addDays(today, -90));
  const byKey = new Map();
  for (const c of base) {
    const k = R.personKey(c.name);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(c);
  }
  const lookup = (name) => byKey.get(R.personKey(name)) || [];
  const isBooked = (name) => lookup(name).some((c) => c.nextCleaning && c.nextCleaning >= today);
  const cancelNow = d.cancelsNow ? cancellationSummary(d.cancelsNow.list, P.from, P.to, d.cancelsNow.summary) : d.cancels ? cancellationSummary(d.cancels.list, P.from, P.to) : null;
  const cancelBefore = d.cancels ? cancellationSummary(d.cancels.list, Q.from, Q.to) : null;
  const firsts = d.firsts?.visits || [];
  const newIn = (from, to) => {
    const v = firsts.filter((x) => x.jobDate >= from && x.jobDate <= to);
    const rec = v.filter((x) => R.intervalOf(x.frequency));
    return { total: v.length, recurring: rec.length, oneTime: v.length - rec.length, value: r2(sum(v, (x) => x.billRate)), monthlyRecurring: r2(sum(rec, (x) => x.billRate * R.visitsPerMonth(x.frequency))), list: v.sort((a, b) => b.jobDate.localeCompare(a.jobDate)) };
  };
  const newNow = newIn(P.from, P.to);
  const newBefore = newIn(Q.from, Q.to);
  const book = d.sets ? recurringBook(d.sets.sets) : null;
  const cancelled = new Set((d.cancels?.list || []).filter((x) => x.cancelledOn >= addDays(today, -180)).map((x) => R.personKey(x.customer)));
  // At risk: recurring customers cleaned in the last 60 days with nothing booked (and not
  // cancelled), or with their next clean much later than usual.
  const atRisk = [];
  const seen = new Set();
  const joins = { recurringCustomers: 0, foundInCustomerStats: 0 };
  for (const s of d.sets?.sets || []) {
    const interval = R.intervalOf(s.frequency);
    const k = R.personKey(s.customer);
    if (!interval || seen.has(k) || cancelled.has(k)) continue;
    seen.add(k);
    joins.recurringCustomers += 1;
    const c = lookup(s.customer)[0];
    if (!c) continue;
    joins.foundInCustomerStats += 1;
    const next = c.nextCleaning && c.nextCleaning >= today ? c.nextCleaning : null;
    const last = c.lastCleaning || null;
    const gap = next && last ? daysBetween(last, next) : null;
    const reason = !next ? 'Nothing booked' : gap > interval * 1.5 + 7 ? `Next clean ${gap} days after the last` : null;
    if (!reason) continue;
    const raised = s.prevFee && s.fee > s.prevFee && s.rateDate && s.rateDate >= addDays(today, -90);
    atRisk.push({ customer: s.customer, frequency: s.frequency, teams: s.teams, zone: s.zone, fee: s.fee, monthlyValue: r2(s.fee * R.visitsPerMonth(s.frequency)), lastCleaning: last, nextCleaning: next, daysSince: last ? daysBetween(last, today) : null, reason, priceRaised: raised ? { from: s.prevFee, to: s.fee, on: s.rateDate } : null });
  }
  atRisk.sort((a, b) => (a.nextCleaning ? 1 : 0) - (b.nextCleaning ? 1 : 0) || b.monthlyValue - a.monthlyValue);
  // Cohorts: new recurring customers by the month of their first clean, and how many are
  // still booked today.
  const cohorts = blocks.map((b) => {
    const v = firsts.filter((x) => x.jobDate >= b.from && x.jobDate <= b.to && R.intervalOf(x.frequency));
    const stillBooked = v.filter((x) => isBooked(x.customer)).length;
    const gone = v.filter((x) => cancelled.has(R.personKey(x.customer))).length;
    return { label: b.label, from: b.from, partial: b.partial, started: v.length, stillBooked, cancelled: gone, retained: pct(stillBooked, v.length) };
  });
  const months = blocks.map((b) => {
    const to = b.to < today ? b.to : today;
    const c = d.cancels ? cancellationSummary(d.cancels.list, b.from, to) : null;
    const n = newIn(b.from, to);
    return { label: b.label, from: b.from, to, partial: b.partial, newRecurring: n.recurring, newOneTime: n.oneTime, cancelled: c?.count ?? null, monthlyLost: c?.monthlyLost ?? null, monthlyGained: n.monthlyRecurring, net: c ? n.recurring - c.recurring : null };
  });
  const firstWithData = months.findIndex((m) => m.newRecurring || m.newOneTime || m.cancelled);
  const recurringBase = d.basePoints?.length ? baseSummary(baseTrend(d.basePoints), { members: d.basePoints[d.basePoints.length - 1].members, cancellations: d.cancels?.list || [] }) : null;
  // Top customers and how much of the revenue they bring.
  const byRevenue = [...base].filter((c) => (c.last12 || 0) > 0).sort((a, b) => b.last12 - a.last12);
  const total12 = sum(byRevenue, (c) => c.last12);
  const topTen = byRevenue.slice(0, Math.max(1, Math.ceil(byRevenue.length / 10)));
  // By lead source: customers booked, revenue in the last 12 months, new and cancelled now.
  const srcMap = new Map();
  const src = (k) => srcMap.get(k) || srcMap.set(k, { source: k, customers: 0, booked: 0, revenue12: 0, newNow: 0, cancelledNow: 0 }).get(k);
  for (const c of base) {
    const s = src(c.source || 'Not set');
    s.customers += 1;
    if (c.nextCleaning && c.nextCleaning >= today) s.booked += 1;
    s.revenue12 += c.last12 || 0;
  }
  for (const v of newNow.list) src(lookup(v.customer)[0]?.source || 'Not set').newNow += 1;
  for (const x of cancelNow?.list || []) src(x.source || 'Not set').cancelledNow += 1;
  const out = {
    recurringBase,
    base: { customers: base.length, booked: booked.length, cleanedLast90: recent.length, revenue12: r2(total12), averagePerCustomer: byRevenue.length ? r2(total12 / byRevenue.length) : null, topTenShare: pct(sum(topTen, (c) => c.last12), total12), topTenCount: topTen.length },
    book,
    newCustomers: { now: { ...newNow, list: undefined }, before: { ...newBefore, list: undefined } },
    cancellations: { now: cancelNow && { ...cancelNow, list: undefined }, before: cancelBefore && { count: cancelBefore.count, recurring: cancelBefore.recurring, monthlyLost: cancelBefore.monthlyLost, early: cancelBefore.early } },
    cancelRate: book && cancelNow ? { now: pct(cancelNow.recurring, book.sets + cancelNow.recurring), base: book.sets } : null,
    months: firstWithData > 0 ? months.slice(firstWithData) : months,
    cohorts: cohorts.filter((c) => c.started),
    atRisk: atRisk.slice(0, 300),
    joins: { ...joins, firstCleans: firsts.length, firstCleansFound: firsts.filter((x) => lookup(x.customer).length).length },
    bySource: [...srcMap.values()].map((s) => ({ ...s, revenue12: r2(s.revenue12) })).sort((a, b) => b.revenue12 - a.revenue12),
    top: byRevenue.slice(0, 25).map((c) => ({ name: c.name, source: c.source, startDate: c.startDate, last12: c.last12, allTime: c.allTime, lastCleaning: c.lastCleaning, nextCleaning: c.nextCleaning })),
    lists: { cancelled: cancelNow?.list || [], newCustomers: newNow.list },
  };
  out.insights = [...baseInsights(recurringBase), ...customerInsights(out)];
  return out;
}

function customerInsights(o) {
  const out = [];
  const c = o.cancellations.now;
  const n = o.newCustomers.now;
  if (c && (c.recurring || n.recurring)) {
    const net = n.recurring - c.recurring;
    out.push({ tone: net < 0 ? 'bad' : 'good', text: `${plural(n.recurring, 'new recurring customer')} had their first clean and ${plural(c.recurring, 'recurring customer')} cancelled: ${net >= 0 ? '+' : ''}${net} overall, about ${money(n.monthlyRecurring - c.monthlyLost)} a month ${n.monthlyRecurring - c.monthlyLost < 0 ? 'less' : 'more'} in recurring revenue.` });
  }
  if (c?.count >= 3) {
    const top = c.reasons.filter((r) => !NO_REASON.test(r.reason))[0];
    if (top && top.count >= 2) out.push({ tone: 'info', text: `The most common recorded reason for cancelling is ${top.reason.toLowerCase()} (${top.count} of ${c.count}).` });
    if (c.early) out.push({ tone: 'warn', text: `${c.early} cancellation${c.early === 1 ? '' : 's'} came from customers in their first 3 months${c.within60 ? ` (${c.within60} within 60 days)` : ''}.` });
  }
  if (o.atRisk.length) {
    const raised = o.atRisk.filter((x) => x.priceRaised).length;
    out.push({ tone: 'warn', text: `${plural(o.atRisk.length, 'recurring customer has', 'recurring customers have')} no next clean booked or a long gap before it, worth about ${money(sum(o.atRisk, (x) => x.monthlyValue))} a month${raised >= 2 ? `; ${raised} of them had a price rise in the last 90 days` : ''}. A call now may keep them (list below).` });
  }
  const coh = o.cohorts.filter((x) => !x.partial && x.started >= 3);
  if (coh.length) {
    const avg = r1(sum(coh, (x) => x.retained) / coh.length);
    out.push({ tone: avg < 70 ? 'warn' : 'info', text: `Of new recurring customers since ${coh[0].label}, ${avg}% are still booked today (average of the months).` });
  }
  if (o.base.topTenShare) out.push({ tone: 'info', text: `The top ${o.base.topTenCount} customers (10%) brought ${o.base.topTenShare}% of the last 12 months' revenue.` });
  return out;
}

export function buildCleaners(d, { period: P, previous: Q, blocks, today }) {
  const now = d.staff ? staffSummary(d.staff.cleaners) : null;
  const before = d.staffPrev ? staffSummary(d.staffPrev.cleaners) : null;
  const jobsNow = d.jobs ? jobsSummary(d.jobs.days, P.from, P.to) : null;
  const jobsBefore = d.jobs ? jobsSummary(d.jobs.days, Q.from, Q.to) : null;
  const people = (d.staff?.cleaners || [])
    .filter((c) => (c.worked || 0) > 0 || (c.clockHours || 0) > 0 || (c.terminationDate && c.terminationDate >= P.from && c.terminationDate <= P.to))
    .map((c) => {
      const scored = (c.s4 || 0) + (c.s3 || 0) + (c.s2 || 0) + (c.s1 || 0) + (c.s0 || 0);
      const scoreAverage = scored ? r2((4 * (c.s4 || 0) + 3 * (c.s3 || 0) + 2 * (c.s2 || 0) + (c.s1 || 0)) / scored) : null;
      const onJobs = c.clockHours ? pct(c.jobHours || 0, c.clockHours) : null;
      const flags = [];
      if ((c.late || 0) >= 3) flags.push(`Late ${c.late} days`);
      if ((c.unexcused || 0) > 0) flags.push(`${c.unexcused} unexcused`);
      if (onJobs != null && c.clockHours >= 20 && onJobs < 60) flags.push('Little paid time on jobs');
      if (scored >= 3 && scoreAverage < 3.5) flags.push('Low scorecards');
      if ((c.s1 || 0) + (c.s0 || 0) > 0) flags.push('Major concern');
      return { name: c.name, hireDate: c.hireDate, terminationDate: c.terminationDate, worked: c.worked, late: c.late, off: c.off, unexcused: c.unexcused, jobs: c.jobs, jobHours: c.jobHours, clockHours: c.clockHours, onJobs, revenue: c.revenue, revPerClockHour: c.revPerClockHour, efficiency: c.efficiency, scorecards: scored, scoreAverage, concerns: (c.s2 || 0) + (c.s1 || 0) + (c.s0 || 0), productivity: c.productivity, flags };
    })
    .sort((a, b) => (b.clockHours || 0) - (a.clockHours || 0));
  const left = people.filter((p) => p.terminationDate && p.terminationDate >= P.from && p.terminationDate <= P.to);
  const yesterday = addDays(today, -1);
  const jobsAll = d.jobs?.days || [];
  const staffMonths = (d.staffMonths || []).map((m) => {
    const s = staffSummary(m.cleaners);
    const to = m.to < yesterday ? m.to : yesterday;
    const j = jobsSummary(jobsAll, m.from, to);
    return { label: m.label, from: m.from, partial: m.partial, cleaners: s.cleaners, paidHours: s.clockHours, jobHours: s.jobHours, onJobsShare: s.onJobsShare, perPaidHour: s.clockHours ? r2(j.revenue / s.clockHours) : null, late: s.late, scoreAverage: s.scoreAverage };
  });
  const firstWithData = staffMonths.findIndex((m) => m.paidHours);
  const weeks = d.turnover?.weeks || [];
  const latest = weeks.length ? weeks[weeks.length - 1] : null;
  const cohorts = (d.cohorts?.months || []).filter((m) => m.hired).map((m) => ({ ...m, quit30Share: pct(m.quit30, m.hired), quit90Share: pct(m.quit90, m.hired), stayShare: pct(m.stillHere, m.hired) }));
  const cohortTotal = cohorts.length ? { hired: sum(cohorts, (m) => m.hired), quit30: sum(cohorts, (m) => m.quit30), quit90: sum(cohorts, (m) => m.quit90), quitTotal: sum(cohorts, (m) => m.quitTotal), stillHere: sum(cohorts, (m) => m.stillHere) } : null;
  if (cohortTotal) Object.assign(cohortTotal, { quit30Share: pct(cohortTotal.quit30, cohortTotal.hired), quit90Share: pct(cohortTotal.quit90, cohortTotal.hired), stayShare: pct(cohortTotal.stillHere, cohortTotal.hired) });
  const out = {
    now,
    before,
    perPaidHour: { now: jobsNow && now?.clockHours ? r2(jobsNow.revenue / now.clockHours) : null, before: jobsBefore && before?.clockHours ? r2(jobsBefore.revenue / before.clockHours) : null },
    revenue: { now: jobsNow?.revenue ?? null, before: jobsBefore?.revenue ?? null },
    mcTotals: d.staff?.mcTotals || null,
    people,
    left,
    months: firstWithData > 0 ? staffMonths.slice(firstWithData) : staffMonths,
    team: { period: turnoverSummary(weeks, P.from, P.to), headcountNow: latest?.end ?? null, rolling12: latest?.mma12 ?? null, rolling3: latest?.mma3 ?? null, months: turnoverByMonth(weeks, blocks).filter((m) => m.headcount != null) },
    cohorts,
    cohortTotal,
  };
  out.insights = cleanerInsights(out);
  return out;
}

function cleanerInsights(o) {
  const out = [];
  const n = o.now;
  if (n?.clockHours) out.push({ tone: n.onJobsShare < 75 ? 'warn' : 'info', text: `${plural(n.cleaners, 'cleaner')} were paid ${Math.round(n.clockHours).toLocaleString('en-US')} hours and spent ${Math.round(n.jobHours).toLocaleString('en-US')} of them on jobs (${n.onJobsShare}%). Each point more on jobs is about ${Math.round(n.clockHours / 100)} paid hours in a period like this.` });
  if (o.cohortTotal?.hired >= 5 && o.cohortTotal.quit30Share >= 30) out.push({ tone: 'bad', text: `Of the ${o.cohortTotal.hired} cleaners hired since ${monthLabel(o.cohorts[0]?.month)}, ${o.cohortTotal.quit30} (${o.cohortTotal.quit30Share}%) left within 30 days and ${o.cohortTotal.stillHere} are still here. The first month (training, first teams, first pay) is where most are lost.` });
  if (o.team.rolling12 != null) out.push({ tone: o.team.rolling12 >= 60 ? 'warn' : 'info', text: `MaidCentral's rolling turnover is ${o.team.rolling12}% a year${o.team.headcountNow != null ? ` with ${o.team.headcountNow} cleaners now` : ''}.` });
  const lates = o.people.filter((p) => (p.late || 0) >= 3);
  if (lates.length) out.push({ tone: 'warn', text: `${lates.length} cleaner${lates.length === 1 ? ' was' : 's were'} late 3 days or more: ${lates.slice(0, 4).map((p) => `${p.name} (${p.late})`).join(', ')}${lates.length > 4 ? ` and ${lates.length - 4} more` : ''}.` });
  const low = o.people.filter((p) => p.flags.includes('Low scorecards') || p.flags.includes('Major concern'));
  if (low.length) out.push({ tone: 'warn', text: `Scorecards to look at for ${low.slice(0, 4).map((p) => p.name).join(', ')}${low.length > 4 ? ` and ${low.length - 4} more` : ''}.` });
  if (o.left.length) out.push({ tone: 'info', text: `${plural(o.left.length, 'cleaner')} left in this period.` });
  return out;
}

// Consistency rows summed: cleans by the usual team, at the usual time, arriving in the window,
// and different cleaners per customer.
export function consistencySummary(list) {
  const jobs = sum(list || [], (r) => r.jobs);
  return { customers: (list || []).length, jobs, sameTeam: pct(sum(list || [], (r) => r.byTeam), jobs), sameTime: pct(sum(list || [], (r) => r.atTime), jobs), onTime: pct(sum(list || [], (r) => r.onTime), jobs), cleanersPerCustomer: list?.length ? r1(sum(list, (r) => r.uniqueTechs) / list.length) : null };
}

// Quality month by month: scorecards and late days (Employee Stats), consistency (Consistency,
// read a month at a time), skips, lock-outs and cancelled visits (Job Count).
export function buildQualityTrend(d, { blocks, today }) {
  const yesterday = addDays(today, -1);
  const staffBy = new Map((d.staffMonths || []).map((x) => [x.from, staffSummary(x.cleaners)]));
  const consBy = new Map((d.consistencyMonths || []).map((x) => [x.from, x.rows ? consistencySummary(x.rows) : null]));
  const months = blocks.map((b) => {
    const to = b.to < yesterday ? b.to : yesterday;
    const st = staffBy.get(b.from);
    const c = consBy.get(b.from);
    const j = jobsSummary(d.jobs?.days || [], b.from, to);
    return {
      label: b.label,
      from: b.from,
      to,
      partial: b.partial,
      scoreAverage: st?.scoreAverage ?? null,
      concernShare: st?.concernShare ?? null,
      scorecards: st ? st.scorecards.s4 + st.scorecards.s3 + st.scorecards.s2 + st.scorecards.s1 + st.scorecards.s0 : null,
      lateShare: st?.daysWorked ? pct(st.late, st.daysWorked) : null,
      late: st?.late ?? null,
      sameTeam: c?.sameTeam ?? null,
      sameTime: c?.sameTime ?? null,
      onTime: c?.onTime ?? null,
      cleanersPerCustomer: c?.cleanersPerCustomer ?? null,
      consistencyCustomers: c?.customers ?? null,
      skipRate: j.skipRate,
      skipped: j.skipped.n,
      lockouts: j.lockout.n,
      cancelledVisits: j.cancelled.n,
      visits: j.booked.n,
    };
  });
  const firstWithData = months.findIndex((m) => m.visits || m.scorecards);
  const rows = firstWithData > 0 ? months.slice(firstWithData) : months;
  const full = rows.filter((m) => !m.partial);
  const out = { months: rows };
  const ins = [];
  if (full.length >= 3) {
    const last = full[full.length - 1];
    const earlier = full.slice(0, -1);
    const avg = (k) => {
      const v = earlier.map((m) => m[k]).filter((x) => x != null);
      return v.length ? r1(v.reduce((a, b) => a + b, 0) / v.length) : null;
    };
    const say = [
      ['sameTeam', 'cleans by the usual team', '%', false],
      ['onTime', 'arrivals in the window', '%', false],
      ['cleanersPerCustomer', 'different cleaners per customer', '', true],
      ['skipRate', 'booked visits skipped', '%', true],
      ['concernShare', 'scorecards with concerns', '%', true],
      ['lateShare', 'days late', '%', true],
    ];
    for (const [k, what, unit, lowerIsBetter] of say) {
      const a = avg(k);
      if (a == null || last[k] == null) continue;
      const diff = last[k] - a;
      const big = unit === '%' ? Math.abs(diff) >= 3 : Math.abs(diff) >= 0.5;
      if (big) ins.push({ tone: (diff > 0) === lowerIsBetter ? 'warn' : 'good', text: `${last.label}: ${last[k]}${unit} ${what}, against ${a}${unit} on average in the ${earlier.length} months before.` });
    }
  }
  out.insights = ins;
  return out;
}

export function buildQuality(d, { period: P, previous: Q }) {
  const rows = d.consistency?.rows || [];
  const c = consistencySummary;
  const teams = new Map();
  for (const r of rows) for (const t of teamsOf(r.teams).length ? teamsOf(r.teams) : ['No team']) {
    if (!teams.has(t)) teams.set(t, []);
    teams.get(t).push(r);
  }
  const lowest = rows
    .filter((r) => (r.jobs || 0) >= 3)
    .map((r) => ({ customer: r.customer, home: r.home, frequency: r.frequency, teams: r.teams, jobs: r.jobs, sameTeam: pct(r.byTeam, r.jobs), sameTime: pct(r.atTime, r.jobs), onTime: pct(r.onTime, r.jobs), cleaners: r.uniqueTechs }))
    .sort((a, b) => (a.sameTeam ?? 100) - (b.sameTeam ?? 100) || (b.cleaners || 0) - (a.cleaners || 0))
    .slice(0, 40);
  const jobsNow = d.jobs ? jobsSummary(d.jobs.days, P.from, P.to) : null;
  const jobsBefore = d.jobs ? jobsSummary(d.jobs.days, Q.from, Q.to) : null;
  const staffNow = d.staff ? staffSummary(d.staff.cleaners) : null;
  const sc = d.scores || null;
  const out = {
    scores: sc && { now: sc.now, before: sc.before, followUp: (sc.followUp || []).slice(0, 50), themes: sc.themes || [], trend: sc.trend || [] },
    consistency: rows.length ? { ...c(rows), byTeam: [...teams.entries()].map(([team, list]) => ({ team, ...c(list) })).sort((a, b) => b.customers - a.customers), lowest } : null,
    jobs: { now: jobsNow, before: jobsBefore },
    late: staffNow ? { days: staffNow.late, daysWorked: staffNow.daysWorked, share: pct(staffNow.late, staffNow.daysWorked) } : null,
  };
  out.insights = qualityInsights(out);
  return out;
}

function qualityInsights(o) {
  const out = [];
  const s = o.scores?.now;
  if (s?.responses) out.push({ tone: s.concernShare >= 5 ? 'warn' : 'good', text: `Scorecards average ${s.average} out of 4 from ${s.responses} answers (${s.responseRate}% of those sent); ${s.concernShare}% raised concerns.` });
  const c = o.consistency;
  if (c) {
    out.push({ tone: c.sameTeam < 80 ? 'warn' : 'info', text: `Customers had their usual team on ${c.sameTeam}% of cleans and saw ${c.cleanersPerCustomer} different cleaners each on average. Customers who see the same faces stay longer.` });
    if (c.onTime != null && c.onTime < 60) out.push({ tone: 'warn', text: `Only ${c.onTime}% of arrivals were inside the arrival window MaidCentral shows the customer.` });
  }
  if (o.jobs.now?.lockout?.n) out.push({ tone: 'info', text: `${plural(o.jobs.now.lockout.n, 'lock-out')} (${money(o.jobs.now.lockout.amount)}).` });
  if (o.late?.share >= 5) out.push({ tone: 'warn', text: `Cleaners were late on ${o.late.share}% of days worked (${o.late.days} days).` });
  return out;
}

// ---------- Loading a section ----------

export const SECTIONS = ['overview', 'recurring', 'churn', 'money', 'pricing', 'sales', 'customers', 'cleaners', 'quality', 'qualityTrend'];

// One report that couldn't be read doesn't stop the others: it's listed in `problems`.
async function attempt(problems, label, p) {
  try {
    return await p;
  } catch (e) {
    if (e?.code === 'expired' || e?.code === 'blocked') throw e;
    problems.push({ report: label, message: e?.message || String(e) });
    return null;
  }
}

export async function reportSection(mc, section, q = {}) {
  if (!SECTIONS.includes(section)) throw new McError('input', 'Unknown report.');
  const today = localToday();
  const yesterday = addDays(today, -1);
  const P = periodOf(q, today);
  const Q = previousPeriod(P.from, P.to);
  const months = Number(q.months) === 12 ? 12 : 6;
  const blocks = monthBlocks(today, months);
  const ctx = { today, period: P, previous: Q, blocks, months };
  const problems = [];
  const t = (label, p) => attempt(problems, label, p);
  const trendFrom = blocks[0].from;
  const cancelRange = [minDate(Q.from, trendFrom), today];
  const staffMonths = () => R.cleanerStatsByMonth(mc, blocks);
  // The recurring base at each month end (5 weeks of Gross Profit by Service Set before it).
  const basePointsLoaded = async () => {
    const points = basePoints(blocks, today);
    const windows = await Promise.all(points.map((p) => t(`Gross Profit by Service Set (5 weeks to ${p.date})`, R.serviceSets(mc, addDays(p.date, -(BASE_WINDOW - 1)), p.date))));
    const usable = points.map((p, i) => ({ ...p, members: windows[i] ? recurringMembers(windows[i].sets) : null })).filter((p) => p.members);
    while (usable.length > 1 && !usable[0].members.size) usable.shift(); // before MaidCentral had any
    return usable;
  };
  // Unique recurring customers at week ends: 5 one-week windows combined per count.
  const weekPointsLoaded = async (n) => {
    const points = weekPoints(today, n);
    const weeks = [];
    for (let w = addDays(points[0].weekStart, -28); w <= yesterday; w = addDays(w, 7)) weeks.push({ from: w, to: addDays(w, 6) < yesterday ? addDays(w, 6) : yesterday });
    const windows = await Promise.all(weeks.map((w) => t(`Gross Profit by Service Set (week of ${w.from})`, R.serviceSets(mc, w.from, w.to))));
    // This week so far: the same 5 weeks as the month view (one read), not whole weeks.
    const nowWindow = points[points.length - 1]?.partial ? await t('Gross Profit by Service Set (last 5 weeks)', R.serviceSets(mc, addDays(yesterday, -(BASE_WINDOW - 1)), yesterday)) : null;
    return points
      .map((p) => {
        if (p.partial) return nowWindow ? { ...p, members: recurringMembers(nowWindow.sets) } : null;
        const inside = weeks.map((w, i) => (w.from >= addDays(p.date, -(BASE_WINDOW - 1)) && w.from <= p.date ? windows[i] : undefined)).filter((x) => x !== undefined);
        return inside.every(Boolean) ? { ...p, members: recurringMembers(uniqueSets(inside.flatMap((x) => x.sets))) } : null;
      })
      .filter(Boolean);
  };
  let body;
  // Counts settled per customer (skips and breaks bridged, losses dated by their cancellation).
  const settled = (points, cancels, base) => (points ? settleMembers(points, { cancellations: cancels?.list || [], customers: base?.customers || [], today }) : points);
  // Unique recurring customers at month ends (5 weeks of Gross Profit by Service Set each).
  const monthPointsLoaded = async (span) => {
    const points = basePoints(monthBlocks(today, span), today);
    // Months before the business used MaidCentral can't be read: that's no data, not a problem.
    const windows = await Promise.all(points.map((p) => R.serviceSets(mc, addDays(p.date, -(BASE_WINDOW - 1)), p.date).then((v) => ({ v }), (e) => {
      if (e?.code === 'expired' || e?.code === 'blocked') throw e;
      return { e };
    })));
    const firstOk = windows.findIndex((w) => w.v?.sets?.length);
    windows.forEach((w, i) => {
      if (w.e && (firstOk < 0 || i > firstOk)) problems.push({ report: `Gross Profit by Service Set (5 weeks to ${points[i].date})`, message: w.e.message });
    });
    const out = points.map((p, i) => (windows[i].v ? { ...p, members: recurringMembers(windows[i].v.sets) } : null)).filter(Boolean);
    while (out.length > 1 && !out[0].members.size) out.shift();
    return out;
  };
  if (section === 'qualityTrend') {
    const [sm, jobs, consistencyMonths] = await Promise.all([
      t('Employee Stats (by month)', staffMonths()),
      t('Job Count Status by Date', R.jobDays(mc, blocks[0].from, yesterday)),
      Promise.all(blocks.map((b) => {
        const to = b.to < yesterday ? b.to : yesterday;
        if (to < b.from) return { from: b.from, rows: null };
        return t(`Consistency (${b.label})`, R.consistency(mc, b.from, to)).then((x) => ({ from: b.from, rows: x?.rows || null }));
      })),
    ]);
    body = buildQualityTrend({ staffMonths: sm, jobs, consistencyMonths }, ctx);
  } else if (section === 'churn') {
    const span = [12, 24].includes(Number(q.span)) ? Number(q.span) : 24;
    const blocks2 = monthBlocks(today, span);
    const [raw, cancels, salesMonths, jobs, base] = await Promise.all([
      monthPointsLoaded(span),
      t('Cancelled Service', R.cancellations(mc, addDays(blocks2[0].from, -60), today)),
      t('Sales KPI (by month)', Promise.all(blocks2.map((b) => R.sales(mc, b.from, b.to < today ? b.to : today).then((x) => ({ ...b, items: x.items }))))),
      t('Job Count Status by Date', R.jobDays(mc, addDays(blocks2[0].from, -31), yesterday)),
      t('Customer Stats', R.customerBase(mc)),
    ]);
    const points = settled(raw, cancels, base);
    body = { ...buildChurnAudit({ points, cancels, salesMonths, jobs }, { since: /^\d{4}-\d{2}$/.test(q.since || '') ? q.since : null }), span };
  } else if (section === 'recurring') {
    const by = q.by === 'week' ? 'week' : 'month';
    const span = by === 'week' ? ([13, 26, 52].includes(Number(q.span)) ? Number(q.span) : 26) : ([12, 24, 36, 60].includes(Number(q.span)) ? Number(q.span) : 12);
    const pointsP = by === 'week' ? weekPointsLoaded(span) : monthPointsLoaded(span);
    const [raw, cancels, base] = await Promise.all([pointsP, t('Cancelled Service', R.cancellations(mc, addDays(today, by === 'week' ? -7 * (span + 6) : -31 * (span + 2)), today)), t('Customer Stats', R.customerBase(mc))]);
    const points = settled(raw, cancels, base);
    while (points.length > 1 && !points[0].members.size) points.shift(); // before MaidCentral had any
    body = { ...buildRecurring({ points, cancels }, { by }), span };
  } else if (section === 'overview') {
    const [jobs, staff, staffPrev, sales, salesPrev, cancels, cancelsNow, future, turnover, scores, plan, points, base] = await Promise.all([
      t('Job Count Status by Date', R.jobDays(mc, minDate(Q.from, P.from), P.to)),
      t('Employee Stats', R.cleanerStats(mc, P.from, P.to)),
      t('Employee Stats (period before)', R.cleanerStats(mc, Q.from, Q.to)),
      t('Sales KPI', R.sales(mc, P.from, P.to)),
      t('Sales KPI (period before)', R.sales(mc, Q.from, Q.to)),
      t('Cancelled Service', R.cancellations(mc, ...cancelRange)),
      t('Cancelled Service (period)', R.cancellations(mc, P.from, P.to)),
      t('Revenue Future', R.revenueFuture(mc)),
      t('Employee Turnover Annual', R.turnoverWeeks(mc, addDays(today, -364), today)),
      t('Scorecard Results', scorecards(mc, { from: P.from, to: P.to })),
      t('Revenue Production Planning', R.planning(mc, today, addDays(today, 29))),
      basePointsLoaded(),
      t('Customer Stats', R.customerBase(mc)),
    ]);
    body = buildOverview({ jobs, staff, staffPrev, sales, salesPrev, cancels, cancelsNow, future, turnover, scores, plan, basePoints: settled(points, cancels, base) }, ctx);
  } else if (section === 'money') {
    const [jobs, staff, staffPrev, sm, byWeek, past, future, plan] = await Promise.all([
      t('Job Count Status by Date', R.jobDays(mc, minDate(Q.from, trendFrom), P.to > yesterday ? P.to : yesterday)),
      t('Employee Stats', R.cleanerStats(mc, P.from, P.to)),
      t('Employee Stats (period before)', R.cleanerStats(mc, Q.from, Q.to)),
      t('Employee Stats (by month)', staffMonths()),
      t('Revenue by Week', R.recurringByWeek(mc)),
      t('Revenue Past', R.revenuePast(mc)),
      t('Revenue Future', R.revenueFuture(mc)),
      t('Revenue Production Planning', R.planning(mc, today, addDays(today, 29))),
    ]);
    body = buildMoney({ jobs, staff, staffPrev, staffMonths: sm, byWeek, past, future, plan }, ctx);
  } else if (section === 'pricing') {
    const sets = await t('Gross Profit by Service Set', R.serviceSets(mc, P.from, P.to));
    body = buildPricing({ sets }, ctx);
  } else if (section === 'sales') {
    const [sales, salesPrev, monthly] = await Promise.all([
      t('Sales KPI', R.sales(mc, P.from, P.to)),
      t('Sales KPI (period before)', R.sales(mc, Q.from, Q.to)),
      t('Sales KPI (by month)', R.salesByMonth(mc, blocks)),
    ]);
    body = buildSales({ sales, salesPrev, months: monthly }, ctx);
  } else if (section === 'customers') {
    const [base, cancels, cancelsNow, firsts, sets, points] = await Promise.all([
      t('Customer Stats', R.customerBase(mc)),
      t('Cancelled Service', R.cancellations(mc, ...cancelRange)),
      t('Cancelled Service (period)', R.cancellations(mc, P.from, P.to)),
      t('First Time In Jobs', R.firstCleans(mc, minDate(Q.from, trendFrom), today)),
      t('Gross Profit by Service Set (last 60 days)', R.serviceSets(mc, addDays(today, -60), yesterday)),
      basePointsLoaded(),
    ]);
    body = buildCustomers({ base, cancels, cancelsNow, firsts, sets, basePoints: settled(points, cancels, base) }, ctx);
  } else if (section === 'cleaners') {
    const [staff, staffPrev, sm, jobs, turnover, cohorts] = await Promise.all([
      t('Employee Stats', R.cleanerStats(mc, P.from, P.to)),
      t('Employee Stats (period before)', R.cleanerStats(mc, Q.from, Q.to)),
      t('Employee Stats (by month)', staffMonths()),
      t('Job Count Status by Date', R.jobDays(mc, minDate(Q.from, trendFrom), P.to > yesterday ? P.to : yesterday)),
      t('Employee Turnover Annual', R.turnoverWeeks(mc, addDays(today, -364), today)),
      t('Employee Turnover', R.turnoverCohorts(mc)),
    ]);
    body = buildCleaners({ staff, staffPrev, staffMonths: sm, jobs, turnover, cohorts }, ctx);
  } else if (section === 'quality') {
    const [scores, cons, jobs, staff] = await Promise.all([
      t('Scorecard Results', scorecards(mc, { from: P.from, to: P.to })),
      t('Consistency', R.consistency(mc, P.from, P.to)),
      t('Job Count Status by Date', R.jobDays(mc, minDate(Q.from, P.from), P.to)),
      t('Employee Stats', R.cleanerStats(mc, P.from, P.to)),
    ]);
    body = buildQuality({ scores, consistency: cons, jobs, staff }, ctx);
  }
  return { section, today, period: P, previous: Q, months, ...body, problems, checked: [...R.lastChecks(mc).values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

export const reportsStatus = (mc) => R.readingNow(mc);
export const reportsChecked = (mc) => [...R.lastChecks(mc).values()].sort((a, b) => a.name.localeCompare(b.name));
