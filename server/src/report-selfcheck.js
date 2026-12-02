// One-off, temporary: after a deploy, runs each Reports tab once on the live MaidCentral data
// (as the Sales Hub user) and logs its totals, so the readers are checked against the real
// reports: counts, sums, rates, which columns were found, how many customers matched between
// reports. Never logged: any name, address, note or other text from a row (lead sources,
// reasons and frequencies are categories and are logged with counts).
//
// Reads only, once per start, until CHECK_UNTIL. Removed once the numbers are confirmed.
import { reportSection, cancellationSummary, monthBlocks } from './reports.js';
import * as R from './mc-reports.js';
import { localToday } from './geo.js';

const CHECK_UNTIL = '2026-12-09';
const iso = (t) => new Date(t).toISOString().slice(0, 10);

function lastMonth(today) {
  const [y, m] = today.split('-').map(Number);
  return { from: iso(Date.UTC(y, m - 2, 1)), to: iso(Date.UTC(y, m - 1, 0)) };
}

const pickNums = (o, keys) => Object.fromEntries(keys.map((k) => [k, o?.[k] ?? null]));

function summary(section, d) {
  const base = { section, period: `${d.period.from}..${d.period.to}`, problems: d.problems, missing: d.checked.filter((c) => c.missing.length).map((c) => `${c.name}: ${c.missing.join(', ')}`), reads: d.checked.map((c) => `${c.name} ${c.ms}ms`) };
  const jobs = (j) => j && { revenue: j.revenue, cleans: j.cleans, booked: j.booked.amount, skipped: j.skipped.amount, cancelled: j.cancelled.amount, lostShare: j.lostShare, pending: j.pending.n, moved: j.moved.n, workDays: j.workDays };
  if (section === 'overview') return { ...base, jobs: jobs(d.jobs.now), jobsBefore: jobs(d.jobs.before), staff: pickNums(d.staff.now, ['cleaners', 'daysWorked', 'jobHours', 'clockHours', 'onJobsShare', 'revenueMc', 'scoreAverage']), margin: d.margin.now, perPaidHour: d.perPaidHour, sales: d.sales.now, cancellations: pickNums(d.cancellations.now, ['count', 'recurring', 'monthlyLost', 'early', 'within60', 'noReason']), ahead: d.ahead && pickNums(d.ahead, ['revenue', 'weekAgo', 'jobs', 'jobsWeekAgo']), team: d.team, booked30: d.booked30, scores: d.scores && pickNums(d.scores.now, ['average', 'responses', 'responseRate', 'concernShare', 'sent']), insights: d.insights.length };
  if (section === 'money') return { ...base, months: d.months.map((m) => [m.label, m.revenue, m.booked, m.lostShare, m.paidHours, m.margin, m.perPaidHour]), weekdays: d.weekdays.map((w) => [w.day, w.days, w.averageRevenue]), recurring: d.recurring && { year: d.recurring.year, weeks: d.recurring.weeks.length, weeksWithDate: d.recurring.weeks.filter((w) => w.weekStart).length, firstWeek: d.recurring.weeks[0]?.label, firstWeekDate: d.recurring.weeks[0]?.weekStart, lastWeek: d.recurring.weeks[d.recurring.weeks.length - 1]?.label, period: d.recurring.period, yearToDate: d.recurring.yearToDate }, past: d.past?.map((x) => [x.date, x.revenue, x.jobs]), ahead: d.ahead?.days.map((x) => [x.date, x.revenue, x.revenueWeekAgo]), plan: d.plan && { days: d.plan.days.length, next7: d.plan.next7, next30: d.plan.next30, sample: d.plan.days.slice(0, 8).map((x) => [x.date, x.pendingJobs, x.revenue, x.allowedHours, x.scheduledHours, x.unusedHours]) } };
  if (section === 'profit') return { ...base, paidFactor: d.paidFactor, totals: d.totals, book: { ...d.book, byFrequency: d.book.byFrequency }, byFrequency: d.byFrequency.map((x) => [x.key, x.sets, x.visits, x.revenue, x.labourHours, x.perLabourHour, x.margin]), byTeam: d.byTeam.map((x) => [x.key, x.sets, x.margin]), fastCount: d.fastCount, reviewTop: d.review.slice(0, 5).map((r) => [r.frequency, r.fee, r.perVisitHours, r.allowedHours, r.margin, r.suggested]) };
  if (section === 'sales') return { ...base, now: d.now, before: d.before ? pickNums(d.before, ['leads', 'quotes', 'salesTotal', 'netGainWeekly']) : null, goals: d.goals, months: d.months.map((m) => [m.label, m.leads, m.quotes, m.salesTotal, m.salesRecurring, m.lossRecurring, m.netGainWeekly]), bySource: d.bySource.map((x) => [x.key, x.leads, x.quotes, x.sales, x.lost]), people: d.people.length, sold: d.sold.length, lost: d.lost.length, creators: d.byCreator.length };
  if (section === 'customers') return { ...base, base: d.base, book: d.book && pickNums(d.book, ['sets', 'weekly', 'monthly', 'averageFee']), newNow: d.newCustomers.now, newBefore: d.newCustomers.before, cancellations: d.cancellations.now && { ...pickNums(d.cancellations.now, ['count', 'recurring', 'monthlyLost', 'early', 'within60', 'noReason', 'lastScoreAverage']), reasons: d.cancellations.now.reasons.map((r) => [r.reason, r.count]), tenures: d.cancellations.now.tenures.map((t) => [t.tenure, t.count]), teams: d.cancellations.now.teams.map((t) => [t.team, t.count]) }, cancelRate: d.cancelRate, months: d.months.map((m) => [m.label, m.newRecurring, m.newOneTime, m.cancelled, m.net]), cohorts: d.cohorts.map((c) => [c.label, c.started, c.stillBooked, c.cancelled]), atRisk: { total: d.atRisk.length, nothingBooked: d.atRisk.filter((x) => !x.nextCleaning).length, priceRaised: d.atRisk.filter((x) => x.priceRaised).length }, joins: d.joins, bySource: d.bySource.map((s) => [s.source, s.customers, s.booked, Math.round(s.revenue12)]), top10Share: d.base.topTenShare };
  if (section === 'cleaners') return { ...base, now: d.now && pickNums(d.now, ['cleaners', 'daysWorked', 'late', 'off', 'unexcused', 'jobs', 'jobHours', 'clockHours', 'onJobsShare', 'revenueMc', 'scoreAverage', 'concernShare']), mcTotals: d.mcTotals && pickNums(d.mcTotals, ['worked', 'late', 'jobs', 'jobHours', 'clockHours', 'revenue', 'efficiency', 'npt', 'revPerClockHour', 'scorecardAvg', 'responseRate']), perPaidHour: d.perPaidHour, revenue: d.revenue, people: d.people.length, flags: d.people.flatMap((p) => p.flags).reduce((m, f) => ({ ...m, [f.replace(/\d+/g, 'N')]: (m[f.replace(/\d+/g, 'N')] || 0) + 1 }), {}), left: d.left.length, team: { ...d.team, months: d.team.months.map((m) => [m.label, m.headcount, m.hired, m.terminated, m.rolling12]) }, cohortTotal: d.cohortTotal, cohorts: d.cohorts.map((c) => [c.month, c.hired, c.quit30, c.quit90, c.stillHere]), months: d.months.map((m) => [m.label, m.cleaners, m.paidHours, m.onJobsShare, m.perPaidHour]) };
  if (section === 'quality') return { ...base, scores: d.scores && pickNums(d.scores.now, ['average', 'responses', 'responseRate', 'concernShare', 'sent']), followUp: d.scores?.followUp.length, themes: d.scores?.themes, consistency: d.consistency && { ...pickNums(d.consistency, ['customers', 'jobs', 'sameTeam', 'sameTime', 'onTime', 'cleanersPerCustomer']), byTeam: d.consistency.byTeam.map((t) => [t.team, t.customers, t.sameTeam]) }, skipRate: d.jobs.now?.skipRate, lockouts: d.jobs.now?.lockout.n, late: d.late };
  return base;
}

export function scheduleReportSelfCheck({ hubUser, delayMs = 100_000, gapMs = 3_000 }) {
  if (localToday() > CHECK_UNTIL || process.env.REPORT_SELFCHECK === 'off') return;
  const log = (o) => console.log(`report-check ${JSON.stringify(o)}`);
  const t = setTimeout(async () => {
    if (!hubUser.signedIn()) return console.log(`report-check: skipped, the Hub user is ${hubUser.status().state}`);
    const today = localToday();
    const q = { ...lastMonth(today), months: 6 };
    console.log(`report-check: start (${q.from}..${q.to}; totals only)`);
    for (const section of ['overview', 'money', 'profit', 'sales', 'customers', 'cleaners', 'quality']) {
      try {
        const t0 = Date.now();
        const d = await hubUser.use((mc) => reportSection(mc, section, q));
        log({ ...summary(section, d), ms: Date.now() - t0 });
      } catch (e) {
        log({ section, error: e.message, stack: String(e.stack || '').split('\n').slice(0, 4).join(' | ') });
      }
      await new Promise((ok) => setTimeout(ok, gapMs));
    }
    // Cross-checks against MaidCentral's own totals.
    try {
      await hubUser.use(async (mc) => {
        const from = monthBlocks(today, 6)[0].from;
        const cancels = await R.cancellations(mc, from, today);
        const all = cancellationSummary(cancels.list, from, today);
        const own = cancellationSummary(cancels.list, from, today, cancels.summary);
        log({ check: 'cancellations: own tables vs client-since', range: `${from}..${today}`, count: all.count, mcTenures: own.tenures.map((x) => [x.tenure, x.count]), clientSince: all.tenures.map((x) => [x.tenure, x.count]), mcTeams: cancels.summary?.teams?.map((t) => [t.team, t.count]), mcWithin60: cancels.summary?.within60, rowsWithin60: cancels.list.filter((x) => x.within60).length });
        const byWeek = await R.recurringByWeek(mc);
        const since = byWeek.weeks.filter((w) => w.weekStart && w.weekStart >= '2026-07-01');
        const salesJul = await R.sales(mc, '2026-07-01', today);
        log({ check: 'recurring gained/lost: Revenue by Week vs Sales KPI since Jul 1', byWeek: { gained: since.reduce((s, w) => s + w.gained, 0), gainedWeekly: Math.round(since.reduce((s, w) => s + w.gainedWeekly, 0)), lost: since.reduce((s, w) => s + w.lost, 0), lostWeekly: Math.round(since.reduce((s, w) => s + w.lostWeekly, 0)) }, salesKpi: { salesRecurring: salesJul.company.salesRecurring, salesRecurringWeekly: Math.round(salesJul.company.salesRecurringWeekly), lossRecurring: salesJul.company.lossRecurring, lossRecurringWeekly: Math.round(salesJul.company.lossRecurringWeekly) } });
        const leadsWithQuote = new Map();
        for (const x of salesJul.items) if (x.quoteId) leadsWithQuote.set(x.quoteId, [...(leadsWithQuote.get(x.quoteId) || []), x.status]);
        log({ check: 'sales items: one item per status change?', quotesWithSeveralStatuses: [...leadsWithQuote.values()].filter((v) => new Set(v).size > 1).length, quotes: leadsWithQuote.size });
      });
    } catch (e) {
      log({ check: 'cross-checks', error: e.message });
    }
    console.log('report-check: done');
  }, delayMs);
  t.unref?.();
}
