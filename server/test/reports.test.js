// Reports: sections built from MaidCentral's own reports (made-up data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './fixtures/mc-pages.js';
import {
  previousPeriod, monthBlocks, periodOf, jobsSummary, staffSummary, tenureOf, cancellationSummary,
  recurringBook, setRates, turnoverSummary, capacitySummary, buildOverview, buildCustomers, buildSales, buildCleaners, buildQuality, buildPricing,
  reportSection, recurringMembers, basePoints, baseTrend, baseSummary, settleMembers, weekPoints, uniqueSets, buildRecurring, noteTag, buildChurnAudit,
  consistencySummary, buildQualityTrend,
} from '../src/reports.js';

const TODAY = '2026-12-02';

test('the period compared with', () => {
  assert.deepEqual(previousPeriod('2026-11-01', '2026-11-30'), { from: '2026-10-01', to: '2026-10-31' }, 'last month: the whole month before');
  assert.deepEqual(previousPeriod('2026-12-01', '2026-12-09'), { from: '2026-11-01', to: '2026-11-09' }, 'month to date: same dates last month');
  assert.deepEqual(previousPeriod('2026-03-01', '2026-03-31'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(previousPeriod('2026-11-03', '2026-12-02'), { from: '2026-10-04', to: '2026-11-02' }, 'other periods: same length just before');
});

test('month blocks for the trend', () => {
  const b = monthBlocks('2026-12-02', 3);
  assert.deepEqual(b.map((x) => [x.label, x.from, x.to, x.partial]), [['Oct 2026', '2026-10-01', '2026-10-31', false], ['Nov 2026', '2026-11-01', '2026-11-30', false], ['Dec 2026', '2026-12-01', '2026-12-31', true]]);
});

test('periods stop at yesterday; on a first day, today so far', () => {
  assert.deepEqual(periodOf({ from: '2026-11-01', to: '2026-11-30' }, TODAY), { from: '2026-11-01', to: '2026-11-30', requestedTo: '2026-11-30', days: 30, includesToday: false });
  assert.equal(periodOf({ from: '2026-11-15', to: TODAY }, TODAY).to, '2026-12-01');
  const first = periodOf({ from: TODAY, to: TODAY }, TODAY);
  assert.deepEqual([first.to, first.includesToday], [TODAY, true]);
  assert.throws(() => periodOf({ from: '2026-12-05', to: '2026-12-09' }, TODAY), /started/);
  assert.throws(() => periodOf({ from: '2025-01-01', to: '2026-11-30' }, TODAY), /up to a year/);
  assert.equal(periodOf({}, TODAY).from, '2026-12-01');
});

const day = (date, done, extra = {}) => ({ date, total: { n: 0, amount: 0 }, done: { n: done[0], amount: done[1] }, pending: { n: 0, amount: 0 }, cancelled: { n: 0, amount: 0 }, moved: { n: 0, amount: 0 }, lockout: { n: 0, amount: 0 }, skipped: { n: 0, amount: 0 }, bumped: { n: 0, amount: 0 }, ...extra });

test('job counts: revenue, booked (without moved copies), lost to skips and cancellations', () => {
  const days = [
    day('2026-11-02', [20, 4000], { skipped: { n: 2, amount: 400 }, moved: { n: 1, amount: 200 } }),
    day('2026-11-03', [10, 2000], { cancelled: { n: 1, amount: 200 }, bumped: { n: 1, amount: 180 } }),
    day('2026-11-07', [0, 0]),
    day('2026-10-30', [5, 1000]),
  ];
  const s = jobsSummary(days, '2026-11-01', '2026-11-30');
  assert.deepEqual([s.revenue, s.cleans, s.avgClean, s.workDays, s.perWorkDay], [6000, 30, 200, 2, 3000]);
  assert.deepEqual(s.booked, { n: 33, amount: 6600 });
  assert.deepEqual(s.lost, { n: 3, amount: 600 });
  assert.equal(s.lostShare, 9.1);
  assert.equal(s.skipRate, 6.1);
});

const cleaner = (name, x) => ({ name, worked: 20, late: 0, off: 0, unexcused: 0, jobs: 40, jobHours: 120, clockHours: 160, revenue: 6000, s4: 10, s3: 0, s2: 0, s1: 0, s0: 0, ...x });

test('Employee Stats summed: only people who worked, time on jobs, scorecard average', () => {
  const s = staffSummary([cleaner('Ada Example'), cleaner('Bo Example', { jobHours: 60, clockHours: 100, s4: 2, s3: 1, s1: 1 }), cleaner('Cy Example', { worked: 0, jobs: 0, jobHours: 0, clockHours: 0, s4: 0 })]);
  assert.deepEqual([s.cleaners, s.jobHours, s.clockHours, s.onJobsShare], [2, 180, 260, 69.2]);
  assert.deepEqual(s.scorecards, { total: 0, s4: 12, s3: 1, s2: 0, s1: 1, s0: 0 });
  assert.equal(s.scoreAverage, 3.71); // (48 + 3 + 1) / 14
  assert.equal(s.concernShare, 7.1);
});

const cancel = (customer, cancelledOn, x = {}) => ({ customer, source: 'Google', clientSince: '2026-01-15', cancelledOn, teams: 'Blue', frequency: 'Every Two Weeks', billRate: 200, reason: 'Price', lastScore: 4, within60: false, ...x });

test('cancellations: tenure, reasons, value lost a month, teams split', () => {
  assert.deepEqual([tenureOf('2026-09-01', '2026-11-10'), tenureOf('2026-01-01', '2026-11-10'), tenureOf('2024-01-01', '2026-11-10'), tenureOf(null, '2026-11-10')], ['< 3 months', '6–12 months', '2–5 years', 'Unknown']);
  const list = [
    cancel('Ada Example', '2026-11-03', { clientSince: '2026-10-01', within60: true }),
    cancel('Bo Example', '2026-11-20', { reason: 'Other', frequency: 'Every Four Weeks', billRate: 280, teams: 'Blue, Grey' }),
    cancel('Cy Example', '2026-11-25', { reason: 'Moving', frequency: 'Single', billRate: 300 }),
    cancel('Di Example', '2026-10-20'),
  ];
  const s = cancellationSummary(list, '2026-11-01', '2026-11-30');
  assert.deepEqual([s.count, s.recurring, s.early, s.within60, s.noReason], [3, 2, 1, 1, 1]);
  // 200 every 2 weeks = 434.86 a month; 280 every 4 weeks = 304.4; one-time: 0.
  assert.equal(s.monthlyLost, 739.26);
  assert.deepEqual(s.teams, [{ team: 'Blue', count: 3 }, { team: 'Grey', count: 1 }]);
  assert.deepEqual(s.reasons.map((r) => [r.reason, r.count, r.tenures['< 3 months']]), [['Moving', 1, 0], ['Other', 1, 0], ['Price', 1, 1]]);
  assert.equal(s.list[0].customer, 'Cy Example', 'newest first');
  // With MaidCentral's own tables for the period, its buckets, teams and 60-day count are used.
  const own = cancellationSummary(list, '2026-11-01', '2026-11-30', { buckets: ['< 3 Months', '3-6 Months'], reasons: [{ reason: 'Price', count: 2, tenures: { '< 3 Months': 2, '3-6 Months': 0 } }, { reason: 'Other', count: 1, tenures: { '< 3 Months': 0, '3-6 Months': 1 } }], teams: [{ team: 'Grey', count: 1 }, { team: 'Blue', count: 2 }], within60: 4 });
  assert.deepEqual([own.early, own.within60, own.tenureSource], [2, 4, 'MaidCentral']);
  assert.deepEqual(own.tenures, [{ tenure: '< 3 Months', count: 2 }, { tenure: '3-6 Months', count: 1 }]);
  assert.deepEqual(own.teams.map((t) => t.team), ['Blue', 'Grey']);
  assert.deepEqual(own.reasons.map((r) => [r.reason, r.share]), [['Price', 66.7], ['Other', 33.3]]);
});

test('the recurring book and each service set\'s revenue per labour hour (no assumed costs)', () => {
  const sets = [
    { customer: 'Ada Example', frequency: 'Every Two Weeks', fee: 200, allowedHours: 4, complete: 2, closed: 0, revenue: 400, laborHours: 10, avgLaborHours: 5, lastRateChangeDays: 400 },
    { customer: 'Bo Example', frequency: 'Every Four Weeks', fee: 280, allowedHours: 5, complete: 1, closed: 1, revenue: 560, laborHours: 4, avgLaborHours: 4, lastRateChangeDays: 30 },
    { customer: 'Cy Example', frequency: 'Single', fee: 300, allowedHours: 6, complete: 1, closed: 0, revenue: 300, laborHours: 6, avgLaborHours: 6 },
  ];
  const b = recurringBook(sets);
  assert.deepEqual([b.sets, b.weekly, b.monthly], [2, 170, 736.67]);
  const e = setRates(sets, 63);
  const ada = e[0];
  // 5 h a clean at the usual $63 an hour = $315.
  assert.deepEqual([ada.visits, ada.labourHours, ada.perVisitHours, ada.overAllowed, ada.perLabourHour, ada.atUsual, ada.belowUsual], [2, 10, 5, 1, 40, 315, 115]);
  assert.equal(ada.margin, undefined, 'no margins: costs are not assumed');
  assert.deepEqual([e[1].visits, e[1].labourHours], [1, 4], "MaidCentral's closed cleans are completed ones already closed out: not counted twice");
  const p = buildPricing({ sets: { sets } }, { period: { from: '2026-11-01', to: '2026-11-30' } });
  // Usual rate: (400 + 560 + 300) / (10 + 4 + 6) = $63 a labour hour.
  assert.equal(p.usualRate, 63);
  assert.deepEqual(p.below.map((r) => r.customer), ['Ada Example'], 'Ada brings $40 an hour against the usual $63');
  assert.deepEqual(p.stale.map((r) => r.customer), ['Ada Example']);
  assert.deepEqual(p.slow.map((r) => r.customer), ['Ada Example'], '5 h against 4 allowed');
  assert.equal(p.totals.margin, undefined);
  assert.ok(p.insights.length >= 2);
});

test('headcount and turnover from the weekly rows; open hours ahead', () => {
  const weeks = [
    { weekStart: '2026-10-26', start: 35, hired: 0, terminated: 1, end: 34, mma3: 70, mma12: 100 },
    { weekStart: '2026-11-02', start: 34, hired: 2, terminated: 1, end: 35, mma3: 71, mma12: 101 },
    { weekStart: '2026-11-09', start: 35, hired: 0, terminated: 2, end: 33, mma3: 72, mma12: 103 },
  ];
  const t = turnoverSummary(weeks, '2026-11-01', '2026-11-30');
  assert.deepEqual([t.weeks, t.hired, t.terminated, t.headcountStart, t.headcountEnd, t.rolling12], [3, 2, 4, 35, 33, 103]);
  const c = capacitySummary([{ date: '2026-12-02', revenue: 5000, pendingJobs: 23, allowedHours: 88, scheduledHours: 96, unusedHours: 8 }, { date: '2026-12-03', revenue: 4000, pendingJobs: 20, allowedHours: 80, scheduledHours: 0, unusedHours: -80 }], '2026-12-02', '2026-12-08');
  assert.deepEqual([c.revenue, c.jobs, c.staffedDays, c.scheduledHours, c.openHours, c.lastStaffedDay], [9000, 43, 1, 96, 8, '2026-12-02']);
});

const ctx = { today: TODAY, period: { from: '2026-11-01', to: '2026-11-30', days: 30 }, previous: { from: '2026-10-01', to: '2026-10-31' }, blocks: monthBlocks(TODAY, 6), months: 6 };

test('overview: headline numbers and findings', () => {
  const jobs = { days: [day('2026-11-02', [400, 90000], { skipped: { n: 40, amount: 9000 }, cancelled: { n: 5, amount: 1000 } }), day('2026-10-02', [380, 85000])] };
  const staff = { cleaners: [cleaner('Ada Example', { jobHours: 1500, clockHours: 2500 })] };
  const o = buildOverview({ jobs, staff, staffPrev: staff, cancels: { list: [cancel('Ada Example', '2026-11-03', { clientSince: '2026-10-01' }), cancel('Bo Example', '2026-11-04', { clientSince: '2026-10-01', reason: 'Other' }), cancel('Cy Example', '2026-11-05', { reason: 'Other' })] }, sales: { company: { salesRecurring: 3, lossRecurring: 5, salesRecurringWeekly: 300, lossRecurringWeekly: 520, netGainWeekly: -220 } } }, ctx);
  assert.equal(o.jobs.now.revenue, 90000);
  assert.equal(o.margin, undefined, 'no gross margin: costs are not assumed');
  assert.equal(o.perPaidHour.now, 36);
  const text = o.insights.map((i) => i.text).join('\n');
  assert.doesNotMatch(text, /margin/i);
  assert.match(text, /Skipped and cancelled visits cost \$10,000/);
  assert.match(text, /shrank by \$220 a week/);
  assert.match(text, /2 of the 3 cancellations came within 3 months/);
  assert.match(text, /recorded as "Other"/);
  assert.match(text, /60% of their paid time on jobs/);
});

test('customers: at risk, cohorts, new and cancelled', () => {
  const base = { customers: [
    { name: 'Ada Example', lastName: 'Example', firstName: 'Ada', source: 'Google', last12: 5000, lastCleaning: '2026-11-20', nextCleaning: null },
    { name: 'Bo Example', lastName: 'Example', firstName: 'Bo', source: 'Referral', last12: 3000, lastCleaning: '2026-11-10', nextCleaning: '2027-01-20' },
    { name: 'Cy Example', lastName: 'Example', firstName: 'Cy', source: 'Google', last12: 2000, lastCleaning: '2026-11-25', nextCleaning: '2026-12-09' },
    { name: 'Di Example', lastName: 'Example', firstName: 'Di', source: 'Google', last12: 1000, lastCleaning: '2026-11-01', nextCleaning: null },
    { name: 'Ed Example', lastName: 'Example', firstName: 'Ed', source: 'Google', last12: 900, lastCleaning: '2026-11-02', nextCleaning: '2026-12-15' },
  ] };
  const set = (customer, frequency, fee) => ({ customer, frequency, fee, teams: 'Blue', zone: 'north' });
  const sets = { sets: [set('Example, Ada', 'Every Two Weeks', 200), set('Example, Bo', 'Every Two Weeks', 210), set('Example, Cy', 'Every Two Weeks', 220), set('Example, Di', 'Every Four Weeks', 250), set('Example, Ed', 'Single', 300)] };
  const cancels = { list: [cancel('Example, Di', '2026-11-05')] };
  const firsts = { visits: [{ customer: 'Ed Example', jobDate: '2026-11-02', frequency: 'Single', billRate: 300 }, { customer: 'Cy Example', jobDate: '2026-11-25', frequency: 'Every Two Weeks', billRate: 220 }, { customer: 'Bo Example', jobDate: '2026-10-05', frequency: 'Every Two Weeks', billRate: 210 }] };
  const c = buildCustomers({ base, sets, cancels, firsts }, ctx);
  assert.deepEqual(c.atRisk.map((x) => [x.customer, x.reason]), [['Example, Ada', 'Nothing booked'], ['Example, Bo', 'Next clean 71 days after the last']], 'Di cancelled, Cy booked as usual, Ed is one-time');
  assert.deepEqual([c.newCustomers.now.total, c.newCustomers.now.recurring, c.newCustomers.now.oneTime], [2, 1, 1]);
  assert.equal(c.cancellations.now.count, 1);
  assert.deepEqual([c.base.customers, c.base.booked], [5, 3]);
  const nov = c.cohorts.find((x) => x.label === 'Nov 2026');
  assert.deepEqual([nov.started, nov.stillBooked, nov.retained], [1, 1, 100]);
  assert.equal(c.book.sets, 4);
});

test('sales by lead source', () => {
  const s = buildSales({ sales: { company: { leads: 4, quotes: 1, salesTotal: 2, salesRecurring: 1, salesOneTime: 1, lossRecurring: 1, netGain: 0, netGainWeekly: 10, salesRecurringWeekly: 100, lossRecurringWeekly: 90 }, items: [
    { status: 'Needs Contacted', source: 'Google', date: '2026-11-02' }, { status: 'Needs Contacted', source: 'Google', date: '2026-11-03' }, { status: 'Needs Contacted', source: 'Referral', date: '2026-11-03' },
    { status: 'Quoted', source: 'Google', date: '2026-11-04' }, { status: 'Booked', source: 'Google', date: '2026-11-05', billRate: 200, weekly: 100, customer: 'Ada Example' },
    { status: 'Booked', source: 'Referral', date: '2026-11-06', billRate: 300, weekly: 300, customer: 'Bo Example' }, { status: 'Lost', source: 'Google', date: '2026-11-07', billRate: 180, weekly: -90, customer: 'Cy Example' },
  ], people: [] } }, ctx);
  assert.deepEqual(s.bySource.map((x) => [x.key, x.leads, x.quotes, x.sales, x.lost, x.salesValue, x.lostWeekly, x.closeRate]), [['Google', 2, 1, 1, 1, 200, 90, 50], ['Referral', 1, 0, 1, 0, 300, 0, 100]]);
  assert.deepEqual(s.sold.map((x) => x.customer), ['Bo Example', 'Ada Example']);
  assert.deepEqual(s.lost.map((x) => x.customer), ['Cy Example']);
});

test('cleaners: flags, people who left, hire cohorts', () => {
  const c = buildCleaners({
    staff: { cleaners: [cleaner('Ada Example', { late: 4 }), cleaner('Bo Example', { worked: 2, jobHours: 4, clockHours: 30, s4: 1, s1: 2, terminationDate: '2026-11-20' }), cleaner('Cy Example', { worked: 0, clockHours: 0, jobs: 0 })] },
    jobs: { days: [day('2026-11-02', [50, 12000])] },
    cohorts: { months: [{ month: '2026 Oct', hired: 4, quit30: 2, quit90: 3, quitTotal: 3, stillHere: 1 }, { month: '2026 Nov', hired: 2, quit30: 1, quit90: 1, quitTotal: 1, stillHere: 1 }] },
  }, ctx);
  assert.deepEqual(c.people.map((p) => p.name), ['Ada Example', 'Bo Example']);
  assert.deepEqual(c.people[0].flags, ['Late 4 days']);
  assert.deepEqual(c.people[1].flags, ['Little paid time on jobs', 'Low scorecards', 'Major concern']);
  assert.deepEqual(c.left.map((p) => p.name), ['Bo Example']);
  assert.deepEqual([c.cohortTotal.hired, c.cohortTotal.quit30, c.cohortTotal.quit30Share], [6, 3, 50]);
  assert.equal(c.perPaidHour.now, 63.16); // 12,000 / 190
});

test('quality: consistency shares by team', () => {
  const q = buildQuality({ consistency: { rows: [
    { customer: 'Ada Example', teams: 'Blue', jobs: 6, byTeam: 6, atTime: 5, uniqueTechs: 2, onTime: 3 },
    { customer: 'Bo Example', teams: 'Grey', jobs: 4, byTeam: 1, atTime: 2, uniqueTechs: 6, onTime: 1 },
  ] } }, ctx);
  assert.deepEqual([q.consistency.sameTeam, q.consistency.sameTime, q.consistency.onTime, q.consistency.cleanersPerCustomer], [70, 70, 40, 4]);
  assert.equal(q.consistency.lowest[0].customer, 'Bo Example');
  assert.deepEqual(q.consistency.byTeam.map((t) => [t.team, t.sameTeam]), [['Blue', 100], ['Grey', 25]]);
});

test('a section reads MaidCentral once per report and lists a report it could not read', async () => {
  const asked = [];
  const mc = {
    async getPage(path, q) {
      asked.push(path);
      if (path === '/Report/JobCountStatusByDate') return P.jobCountsPage([{ date: '2026-11-02', done: { n: 20, amount: 4000 } }]);
      if (path === '/Report/EmployeeStats') return P.cleanerStatsPage([{ firstName: 'Ada', lastName: 'Example', hireDate: '2026-01-01', worked: 20, late: 0, off: 0, jobs: 40, s4: 1, s3: 0, s2: 0, s1: 0, s0: 0, jobHours: 100, clockHours: 140, revenue: 4100 }]);
      if (path === '/Report/GrossProfitByServiceSet') return '<p>Not allowed</p>';
      throw new Error(`unexpected ${path} ${JSON.stringify(q)}`);
    },
  };
  const r = await reportSection(mc, 'pricing', { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(r.section, 'pricing');
  assert.deepEqual(r.problems.map((p) => p.report), ['Gross Profit by Service Set']);
  assert.equal(r.totals.sets, 0);
  await assert.rejects(reportSection(mc, 'nope', {}), /Unknown report/);
});

test('the recurring base at each month end: who joined, who left, and changes for those who stayed', () => {
  const set = (customer, frequency, fee) => ({ customer, frequency, fee });
  const jul = recurringMembers([set('Example, Ada', 'Every Two Weeks', 200), set('Example, Bo', 'Every Four Weeks', 280), set('Example, Cy', 'Every Two Weeks', 180), set('Example, Ed', 'Single', 300)]);
  assert.deepEqual([...jul.keys()].length, 3, 'one-time cleans are not part of the recurring base');
  assert.equal(jul.get('ada example').weekly, 100);
  // August: Bo left; Di and Flo joined; Ada moved from every 2 weeks to every 4 weeks (a new
  // service set in MaidCentral: a "loss" and a "sale" there, the same customer here).
  const aug = recurringMembers([set('Ada Example', 'Every Four Weeks', 240), set('Cy Example', 'Every Two Weeks', 180), set('Di Example', 'Every Two Weeks', 220), set('Flo Example', 'Every Week', 150)]);
  const trend = baseTrend([{ label: 'End of Jul 2026', date: '2026-07-31', members: jul }, { label: 'End of Aug 2026', date: '2026-08-31', members: aug }]);
  const a = trend[1];
  assert.deepEqual([a.customers, a.joined, a.left, a.net, a.weeklyJoined, a.weeklyLeft, a.weeklyChanged, a.downgrades], [4, 2, 1, 1, 260, 70, -40, 1]);
  assert.deepEqual(a.changedList.map((x) => [x.customer, x.beforeFrequency, x.frequency, x.change]), [['Ada Example', 'Every Two Weeks', 'Every Four Weeks', -40]]);
  const later = recurringMembers([set('Ada Example', 'Every Four Weeks', 240), set('Cy Example', 'Every Two Weeks', 180), set('Di Example', 'Every Two Weeks', 220), set('Flo Example', 'Every Week', 150)]);
  trend.push(...baseTrend([{ label: 'End of Aug 2026', date: '2026-08-31', members: aug }, { label: 'End of Sep 2026', date: '2026-09-30', members: later }]).slice(1));
  const b = baseSummary(trend, { members: later, cancellations: [{ customer: 'Example, Ada', cancelledOn: '2026-08-10', frequency: 'Every Two Weeks' }, { customer: 'Example, Bo', cancelledOn: '2026-08-12', frequency: 'Every Four Weeks' }, { customer: 'Example, Di', cancelledOn: '2026-09-20', frequency: 'Every Two Weeks' }] });
  assert.deepEqual([b.first.customers, b.last.customers, b.change, b.changeShare, b.joined, b.left, b.weeklyChange], [3, 4, 1, 33.3, 2, 1, 150]);
  assert.deepEqual(b.cancelledButStayed, { cancellations: 2, stillCustomers: 1 }, 'Ada cancelled a service but is still a recurring customer; Di cancelled too recently to tell');
});

test('month ends counted on, and this month up to yesterday', () => {
  assert.deepEqual(basePoints(monthBlocks('2026-12-02', 3), '2026-12-02').map((p) => [p.label, p.date]), [['End of Sep 2026', '2026-09-30'], ['End of Oct 2026', '2026-10-31'], ['End of Nov 2026', '2026-11-30'], ['Now (Dec 1)', '2026-12-01']], 'starting from the month end before the first month');
  assert.deepEqual(basePoints(monthBlocks('2026-12-01', 2), '2026-12-01').map((p) => p.date), ['2026-10-31', '2026-11-30'], 'on the 1st, "now" is the month end already counted');
});

test('week ends (Saturdays) for the weekly count, and the same service set counted once across weeks', () => {
  const w = weekPoints('2026-12-02', 2);
  assert.deepEqual(w.map((p) => [p.label, p.date, p.weekStart]), [['Week to Nov 14', '2026-11-14', '2026-11-08'], ['Week to Nov 21', '2026-11-21', '2026-11-15'], ['Week to Nov 28', '2026-11-28', '2026-11-22'], ['Now (Dec 1)', '2026-12-01', '2026-11-29']]);
  assert.equal(weekPoints('2026-11-29', 1).at(-1).date, '2026-11-28', 'on a Sunday the last week end is yesterday: no separate "now"');
  const sets = uniqueSets([{ serviceSetId: '1', customer: 'Example, Ada', frequency: 'Every Two Weeks', fee: 200 }, { serviceSetId: '1', customer: 'Example, Ada', frequency: 'Every Two Weeks', fee: 200 }, { serviceSetId: '2', customer: 'Example, Ada', frequency: 'Every Four Weeks', fee: 150 }]);
  assert.equal(sets.length, 2);
  const m = recurringMembers(sets);
  assert.deepEqual([m.size, m.get('ada example').sets, m.get('ada example').weekly], [1, 2, 137.5], 'one unique customer with two recurring services');
});

test('unique recurring customers over time: highest, lowest, frequency mix', () => {
  const set = (customer, frequency, fee) => ({ customer, frequency, fee });
  const p = (label, date, list) => ({ label, date, at: `at ${label}`, since: label, members: recurringMembers(list) });
  const r = buildRecurring({ points: [
    p('Jan', '2026-01-31', []),
    p('Feb', '2026-02-28', [set('Ada Example', 'Every Two Weeks', 200), set('Bo Example', 'Every Four Weeks', 280)]),
    p('Mar', '2026-03-31', [set('Ada Example', 'Every Two Weeks', 200), set('Bo Example', 'Every Four Weeks', 280), set('Cy Example', 'Every Four Weeks', 180)]),
    p('Apr', '2026-04-30', [set('Bo Example', 'Every Four Weeks', 280), set('Cy Example', 'Every Four Weeks', 180)]),
  ].slice(1) }, { by: 'month' });
  assert.deepEqual(r.points.map((x) => [x.label, x.customers, x.joined ?? null, x.left ?? null]), [['Feb', 2, null, null], ['Mar', 3, 1, 0], ['Apr', 2, 0, 1]]);
  assert.deepEqual([r.peak.label, r.peak.customers, r.low.label], ['Mar', 3, 'Feb']);
  assert.deepEqual(r.frequencies, ['Every Two Weeks', 'Every Four Weeks']);
  assert.deepEqual(r.points.at(-1).frequencies, { 'Every Two Weeks': 0, 'Every Four Weeks': 2 });
  assert.deepEqual(r.summary.months.at(-1).frequencies, r.points.at(-1).frequencies, 'the table rows carry the frequency mix');
  assert.match(r.insights.map((i) => i.text).join(' '), /every two weeks -1 \(1 → 0\), every four weeks \+1 \(1 → 2\)/);
});

test('monthly churn: left ÷ customers at the start, with returning customers and those who came back', () => {
  const set = (customer) => ({ customer, frequency: 'Every Two Weeks', fee: 200 });
  const pt = (label, date, names, partial = false) => ({ label, month: label, date, partial, members: recurringMembers(names.map(set)) });
  // Jun: A B C D. Jul: Bo left (came back in Sep), Di left for good, Ed joined. Aug: Flo joined.
  // Sep: Bo back (returning). Now (Dec 1, partial): no change.
  const points = [
    pt('Jun', '2026-06-30', ['Ada Example', 'Bo Example', 'Cy Example', 'Di Example']),
    pt('Jul', '2026-07-31', ['Ada Example', 'Cy Example', 'Ed Example']),
    pt('Aug', '2026-08-31', ['Ada Example', 'Cy Example', 'Ed Example', 'Flo Example']),
    pt('Sep', '2026-09-30', ['Ada Example', 'Bo Example', 'Cy Example', 'Ed Example', 'Flo Example']),
    pt('Now', '2026-10-01', ['Ada Example', 'Bo Example', 'Cy Example', 'Ed Example', 'Flo Example'], true),
  ];
  const t = baseTrend(points);
  assert.deepEqual([t[1].start, t[1].left, t[1].cameBack, t[1].notBack, t[1].churn, t[1].churnNotBack], [4, 2, 1, 1, 50, 25]);
  assert.deepEqual([t[3].joined, t[3].returning, t[3].brandNew], [1, 1, 0], 'Bo came back: a returning customer, not a new one');
  assert.deepEqual(t[1].leftList.map((x) => [x.customer, x.cameBack]).sort(), [['Bo Example', true], ['Di Example', false]]);
  const b = baseSummary(t);
  // Full months only (not the partial "now"): 2 left of 4 + 0 of 3 + 0 of 4 = 2 / 11.
  assert.deepEqual([b.churn.average, b.churn.averageNotBack, b.churn.steps, b.churn.last.label, b.churn.last.churn], [18.2, 9.1, 3, 'Sep', 0]);
  assert.deepEqual([b.returning, b.brandNew, b.cameBack], [1, 2, 1]);
});

test('churn: skips, breaks and long gaps are not losses; a loss is dated by its cancellation', () => {
  const set = ([customer, frequency = 'Every Two Weeks']) => ({ customer, frequency, fee: 200 });
  const pt = (month, date, names, partial = false) => ({ label: month, month, date, partial, members: recurringMembers(names.map((x) => set([].concat(x)))) });
  // Raw counts (a visit in the 5 weeks before each date), as MaidCentral's report gives them:
  // - Ann, Ben, Cal cancelled in October (10/12, 10/29, 10/27) but had a visit in the window to Oct 31.
  // - Dee cancelled 11/9 after her last visit in October: a November loss.
  // - Eve skipped two cleans in November and was cleaned again in December.
  // - Fay is skipping: nothing since 10/20, next clean booked 12/15.
  // - Gus cleans every 8 weeks: missing from the end of October only.
  // - Hal is away six months: last clean 10/25, next booked in April; no cancellation recorded.
  // - Ivy's visits stopped with no cancellation and nothing booked.
  // - Jo changed frequency (MaidCentral recorded a cancellation on 10/15) and kept going.
  // - Kim and Lou stayed throughout.
  const all = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay', 'Hal', 'Ivy', 'Jo', 'Kim', 'Lou'].map((x) => `${x} Example`);
  const gus = ['Gus Example', 'Every Eight Weeks'];
  const without = (...out) => all.filter((x) => !out.includes(x.split(' ')[0]));
  const raw = [
    pt('Sep 2026', '2026-09-30', [...all, gus]),
    pt('Oct 2026', '2026-10-31', all),
    pt('Nov 2026', '2026-11-30', [...without('Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay', 'Hal', 'Ivy'), gus]),
    pt('Now', '2026-12-09', [...without('Ann', 'Ben', 'Cal', 'Dee', 'Fay', 'Hal', 'Ivy'), gus], true),
  ];
  const cancellations = [['Ann', '2026-10-12'], ['Ben', '2026-10-29'], ['Cal', '2026-10-27'], ['Dee', '2026-11-09'], ['Jo', '2026-10-15']]
    .map(([x, cancelledOn]) => ({ customer: `${x} Example`, cancelledOn, frequency: 'Every Two Weeks' }));
  const customers = [
    { name: 'Fay Example', lastCleaning: '2026-10-20', nextCleaning: '2026-12-15' },
    { name: 'Hal Example', lastCleaning: '2026-10-25', nextCleaning: '2027-04-10' },
  ];
  const names = (list) => list.map((x) => x.customer.split(' ')[0]).sort();

  // Unsettled, as before the fix: October cancellations, skips and Gus all show up wrongly.
  const before = baseTrend(raw);
  assert.deepEqual(names(before[1].leftList), ['Gus']);
  assert.deepEqual(names(before[2].leftList), ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay', 'Hal', 'Ivy']);

  const points = settleMembers(raw, { cancellations, customers, today: '2026-12-10' });
  const t = baseTrend(points);
  assert.deepEqual(names(t[1].leftList), ['Ann', 'Ben', 'Cal'], 'October: the October cancellations');
  assert.deepEqual(names(t[2].leftList), ['Dee', 'Hal', 'Ivy'], 'November: no skips, no every-8-weeks customer');
  assert.deepEqual([t[1].start, t[1].churn, t[2].start, t[2].churn], [12, 25, 9, 33.3]);
  assert.deepEqual(names(t[3].joinedList), [], 'Eve coming back after a skip is not a new or returning customer');
  assert.deepEqual([t[2].customers, t[3].customers], [6, 6], 'Eve, Fay, Gus, Jo, Kim and Lou are customers at the end of November and now');
  assert.ok(points[3].members.get('example fay').bookedNext, 'Fay counts now because her next clean is booked');

  // Back after more than 90 days: a loss, then a returning customer.
  const long = settleMembers([pt('Jun', '2026-06-30', ['Max Example']), pt('Jul', '2026-07-31', []), pt('Aug', '2026-08-31', []), pt('Sep', '2026-09-30', []), pt('Oct', '2026-10-31', ['Max Example'])], {});
  const lt = baseTrend(long);
  assert.deepEqual([lt[1].left, lt[4].returning], [1, 1]);
});

test('months before MaidCentral has data are not problems; later unreadable months are', async () => {
  let n = 0;
  const mc = {
    async getPage(path, q) {
      assert.equal(path, '/Report/GrossProfitByServiceSet');
      n += 1;
      const [m, , y] = q.End.split('/').map(Number);
      if (y < 2026 || (y === 2026 && m < 9)) return '<p>No data</p>';
      if (y === 2026 && m === 10) return '<p>Oops</p>';
      return P.serviceSetsPage([{ id: 1, customer: 'Example, Ada', source: 'Google', startDate: '2026-01-01', zone: 'north', teams: 'Blue', lastRateChangeDays: 10, rateDate: '2026-11-01', fee: 200, allowedHours: 4, frequency: 'Every Two Weeks', complete: 2, closed: 0, revenue: 400, laborHours: 8 }]);
    },
    async getJson() {
      throw new Error('not used');
    },
  };
  const r = await reportSection(mc, 'recurring', { by: 'month', span: 12 });
  assert.ok(n >= 12);
  assert.deepEqual(r.problems.filter((p) => /Gross Profit/.test(p.report)).map((p) => p.report), ['Gross Profit by Service Set (5 weeks to 2026-10-31)'], 'only the unreadable month after the data starts');
  assert.equal(r.points[0].date, '2026-09-30', 'counted from the first month with visits');
});

test('cancellation notes sorted into themes (no text kept)', () => {
  assert.deepEqual(['Going on vacation until March', 'Switching to every 4 weeks', 'Moving to Seattle', 'Too expensive after the price increase', 'Kitchen was missed again', 'Hired another company', 'Card declined', 'In the hospital', 'See email', '', null].map(noteTag),
    ['Pause or break', 'Schedule or frequency change', 'Moving', 'Price', 'Quality', 'Another company or cleaner', 'Payment', 'Health', 'Other note', 'No note', 'No note']);
});

test('why customers leave: left with or without a cancellation, changes recorded as cancellations, whose customers were lost', () => {
  const set = (customer) => ({ customer, frequency: 'Every Two Weeks', fee: 200 });
  const pt = (month, date, names) => ({ label: `End of ${month}`, month, date, partial: false, members: recurringMembers(names.map(set)) });
  const points = [
    pt('May 2026', '2026-05-31', ['Ada Example', 'Bo Example', 'Cy Example', 'Di Example', 'Ed Example']),
    pt('Jun 2026', '2026-06-30', ['Ada Example', 'Bo Example', 'Cy Example', 'Di Example', 'Ed Example']),
    // July: Bo left with a cancellation, Cy left with none (visits stopped).
    pt('Jul 2026', '2026-07-31', ['Ada Example', 'Di Example', 'Ed Example']),
    // August: Di's service was "cancelled" on Aug 3 but Di is still a customer (a change).
    pt('Aug 2026', '2026-08-31', ['Ada Example', 'Di Example', 'Ed Example']),
    pt('Sep 2026', '2026-09-30', ['Ada Example', 'Di Example', 'Ed Example']),
  ];
  const cancels = { list: [
    { customer: 'Example, Bo', cancelledOn: '2026-07-10', frequency: 'Every Two Weeks', reason: 'Other', clientSince: '2026-06-01', notes: '' },
    { customer: 'Example, Di', cancelledOn: '2026-08-03', frequency: 'Every Two Weeks', reason: 'Other', clientSince: '2025-01-01', notes: 'Changing to every 4 weeks' },
  ] };
  const salesMonths = [{ items: [{ status: 'Lost', date: '2026-07-10', createdBy: 'Office One' }, { status: 'Lost', date: '2026-08-03', createdBy: 'Office Two' }] }];
  const jobs = { days: [day('2026-07-15', [20, 4000], { skipped: { n: 4, amount: 800 } }), day('2026-06-15', [20, 4000], { skipped: { n: 1, amount: 200 } })] };
  const a = buildChurnAudit({ points, cancels, salesMonths, jobs }, { since: '2026-07' });
  const jul = a.rows.find((r) => r.month === 'Jul 2026');
  assert.deepEqual([jul.start, jul.left, jul.leftCancelled, jul.leftNoCancel, jul.cancelled, jul.cancelledOther, jul.early, jul.skipped], [5, 2, 1, 1, 1, 1, 1, 4]);
  assert.deepEqual(jul.lostBy, { 'Office One': 1 });
  const aug = a.rows.find((r) => r.month === 'Aug 2026');
  assert.deepEqual([aug.cancelled, aug.stillCustomer, aug.stillCheckable, aug.themes['Schedule or frequency change']], [1, 1, 1, 1], 'Di was still a customer 5 weeks later');
  assert.equal(a.since, '2026-07');
  assert.deepEqual([a.groups.recent.label, a.groups.before.label], ['Jul 2026 – Sep 2026', 'Jun 2026']);
  assert.deepEqual([a.groups.recent.churn, a.groups.before.churn, a.groups.recent.leftNoCancelShare, a.groups.recent.stillShare], [18.2, 0, 50, 50]);
  assert.match(a.insights.map((i) => i.text).join(' '), /by who signed the customer up \(Sales KPI's "created by"\): Office One \(1\), Office Two \(1\)/);
});

test('quality over time: scorecards, consistency, skips and late days month by month', () => {
  const rows = (sameTeam) => [
    { customer: 'Ada Example', jobs: 4, byTeam: sameTeam, atTime: 4, uniqueTechs: 2, onTime: 3 },
    { customer: 'Bo Example', jobs: 6, byTeam: 6, atTime: 3, uniqueTechs: 1, onTime: 6 },
  ];
  assert.deepEqual(consistencySummary(rows(4)), { customers: 2, jobs: 10, sameTeam: 100, sameTime: 70, onTime: 90, cleanersPerCustomer: 1.5 });
  assert.deepEqual(consistencySummary(null), { customers: 0, jobs: 0, sameTeam: null, sameTime: null, onTime: null, cleanersPerCustomer: null });
  const blocks = monthBlocks(TODAY, 6); // Jul 2026 to Dec 2026 (so far)
  const staffMonths = blocks.map((b, i) => ({ from: b.from, cleaners: [cleaner('Ada Example', i === 4 ? { s4: 6, s2: 2, s0: 2, late: 4 } : {})] }));
  const consistencyMonths = blocks.map((b, i) => ({ from: b.from, rows: i === 0 ? null : rows(i === 4 ? 0 : 4) }));
  const jobs = { days: blocks.map((b, i) => day(b.from, [90, 18000], { skipped: { n: i === 4 ? 30 : 10, amount: 0 }, lockout: { n: 1, amount: 0 }, cancelled: { n: i === 1 ? 5 : 0, amount: 0 } })) };
  const q = buildQualityTrend({ staffMonths, jobs, consistencyMonths }, { blocks, today: TODAY });
  assert.deepEqual(q.months.map((m) => m.label), blocks.map((b) => b.label));
  const jul = q.months[0];
  assert.deepEqual([jul.scoreAverage, jul.concernShare, jul.scorecards, jul.sameTeam, jul.skipRate, jul.lockouts, jul.visits], [4, 0, 10, null, 9.9, 1, 101]);
  const aug = q.months[1];
  assert.deepEqual([aug.sameTeam, aug.onTime, aug.cleanersPerCustomer, aug.cancelledVisits], [100, 90, 1.5, 5]);
  const nov = q.months[4];
  assert.deepEqual([nov.scoreAverage, nov.concernShare, nov.lateShare, nov.sameTeam, nov.skipRate], [2.8, 40, 20, 60, 24.8]);
  assert.equal(q.months[5].partial, true);
  // November (the last full month) against the months before it.
  const said = q.insights.map((i) => i.text).join(' ');
  assert.match(said, /Nov 2026: 60% cleans by the usual team, against 100% on average/);
  assert.match(said, /Nov 2026: 24.8% booked visits skipped/);
  assert.match(said, /Nov 2026: 40% scorecards with concerns/);
  assert.ok(q.insights.every((i) => i.tone === 'warn'));
});
