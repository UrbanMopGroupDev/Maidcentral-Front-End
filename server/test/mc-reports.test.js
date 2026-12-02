// MaidCentral's own reports read into plain data, from pages laid out like the real ones
// (test/fixtures/mc-pages.js) with made-up rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './fixtures/mc-pages.js';
import {
  parseJobCounts, parseRevenuePast, parseRevenueFuture, parseRecurringByWeek, parsePlanning, parseServiceSets, parseSales,
  parseCancellations, parseCustomerStats, parseConsistency, parseCleanerStats, parseTurnoverCohorts, parseTurnoverWeeks, parseFirstCleans,
  intervalOf, visitsPerMonth, personKey, dateOfLabel, weekStartOf, monthsCovering, usDate, jobDays,
} from '../src/mc-reports.js';

const TODAY = '2026-12-02';

test('frequencies, visits a month, names and dates', () => {
  assert.deepEqual(['Every Week', 'Every Two Weeks', 'Every Four Weeks', 'Monthly', 'Single', 'On Demand', ''].map(intervalOf), [7, 14, 28, 30.44, null, null, null]);
  assert.equal(Math.round(visitsPerMonth('Every Two Weeks') * 100) / 100, 2.17);
  assert.equal(visitsPerMonth('Single'), 0);
  assert.equal(personKey('Smith, Ann'), personKey('Ann  Smith'));
  assert.notEqual(personKey('Ann Smith'), personKey('Ann Smyth'));
  assert.equal(dateOfLabel('Wed 12/2', TODAY), '2026-12-02');
  assert.equal(dateOfLabel('Tue 1/5', '2026-12-30'), '2027-01-05', 'next year when that is nearer');
  assert.equal(dateOfLabel('Mon 12/28', '2027-01-02'), '2026-12-28');
  assert.deepEqual(['5-Jan', '1/5', '1/5/2026', 'Jan 5', 'Week of Jan. 5', '2026-01-05', 'Week 2'].map((l) => weekStartOf(l, 2026)), ['2026-01-05', '2026-01-05', '2026-01-05', '2026-01-05', '2026-01-05', '2026-01-05', null]);
  assert.deepEqual(monthsCovering('2026-10-15', '2026-12-02').map((m) => [m.key, m.from, m.to]), [['2026-10', '2026-10-01', '2026-10-31'], ['2026-11', '2026-11-01', '2026-11-30'], ['2026-12', '2026-12-01', '2026-12-31']]);
  assert.equal(usDate('2026-03-07'), '3/7/2026');
});

test('Job Count Status by Date: the per-day table, not the branch total', () => {
  const html = P.jobCountsPage([
    { date: '2026-11-02', done: { n: 20, amount: 4400 }, skipped: { n: 2, amount: 430 }, moved: { n: 1, amount: 215 } },
    { date: '2026-11-03', done: { n: 18, amount: 3960.5 }, cancelled: { n: 1, amount: 180 }, lockout: { n: 1, amount: 115 } },
  ]);
  const r = parseJobCounts(html);
  assert.deepEqual(r.missing, []);
  assert.equal(r.days.length, 2);
  assert.deepEqual(r.days[0].done, { n: 20, amount: 4400 });
  assert.deepEqual(r.days[0].total, { n: 23, amount: 5045 });
  assert.deepEqual(r.days[1].cancelled, { n: 1, amount: 180 });
  assert.deepEqual(r.days[1].lockout, { n: 1, amount: 115 });
  assert.deepEqual(r.days[0].pending, { n: 0, amount: 0 });
});

test('Revenue Past and Future (Kiosk)', () => {
  const past = parseRevenuePast(P.revenuePastPage([{ date: '2026-12-02', revenue: 5174.5, jobs: 23 }, { date: '2026-12-01', revenue: 4981, jobs: 21 }, { date: '2026-11-26', revenue: 0, jobs: 0 }]), TODAY);
  assert.deepEqual(past.days.map((d) => [d.date, d.revenue, d.jobs]), [['2026-11-26', 0, 0], ['2026-12-01', 4981, 21], ['2026-12-02', 5174.5, 23]]);
  const fut = parseRevenueFuture(P.revenueFuturePage([{ date: '2026-12-02', revenue: 5174.5, revenueWeekAgo: 5469.5, jobs: 23, jobsWeekAgo: 24 }, { date: '2026-12-03', revenue: 4652, revenueWeekAgo: 4880, jobs: 22, jobsWeekAgo: 24 }]), TODAY);
  assert.deepEqual(fut.days.map((d) => [d.date, d.revenue, d.revenueWeekAgo, d.jobs, d.jobsWeekAgo]), [['2026-12-02', 5174.5, 5469.5, 23, 24], ['2026-12-03', 4652, 4880, 22, 24]]);
});

test('Revenue by Week ("28-Dec" labels): counts and weekly dollars told apart, losses positive', () => {
  const r = parseRecurringByWeek(P.byWeekPage([{ weekStart: '2025-12-28', gained: 1, gainedWeekly: 90, lost: 0, lostWeekly: 0 }, { weekStart: '2026-01-04', gained: 0, gainedWeekly: 0, lost: 0, lostWeekly: 0 }, { weekStart: '2026-11-02', gained: 3, gainedWeekly: 210.5, lost: 2, lostWeekly: 150 }, { weekStart: '2026-11-09', gained: 0, gainedWeekly: 0, lost: 1, lostWeekly: 87.5 }], 2026), TODAY);
  assert.equal(r.year, 2026);
  assert.deepEqual(r.weeks.map((w) => [w.weekStart, w.gained, w.gainedWeekly, w.lost, w.lostWeekly, w.net, w.netWeekly]), [['2025-12-28', 1, 90, 0, 0, 1, 90], ['2026-01-04', 0, 0, 0, 0, 0, 0], ['2026-11-02', 3, 210.5, 2, 150, 1, 60.5], ['2026-11-09', 0, 0, 1, 87.5, -1, -87.5]], 'the first week starts in December of the year before');
  assert.deepEqual(r.missing, []);
});

test('Revenue Production Planning: the Total columns per day', () => {
  const r = parsePlanning(P.planningPage([{ date: '2026-12-02', pendingJobs: 23, revenue: 5174.5, allowedHours: 88, scheduledHours: 96, unusedHours: 8 }, { date: '2026-12-03', pendingJobs: 22, revenue: 4652, allowedHours: 80, scheduledHours: 0, unusedHours: -80 }]));
  assert.deepEqual(r.days, [
    { date: '2026-12-02', pendingJobs: 23, revenue: 5174.5, allowedHours: 88, scheduledHours: 96, unusedHours: 8 },
    { date: '2026-12-03', pendingJobs: 22, revenue: 4652, allowedHours: 80, scheduledHours: 0, unusedHours: -80 },
  ]);
  assert.deepEqual(r.missing, []);
});

const SET = { id: 77, customer: 'Example, Ada', source: 'Google', startDate: '2025-04-01', zone: 'north', teams: 'Blue', lastRateChangeDays: 400, rateDate: '2025-10-28', fee: 200, allowedHours: 4, frequency: 'Every Two Weeks', prevRateDate: null, prevFee: null, complete: 2, closed: 0, revenue: 400, laborHours: 9.2 };

test('Gross Profit by Service Set', () => {
  const r = parseServiceSets(P.serviceSetsPage([SET, { ...SET, id: 78, customer: 'Example, Bo', frequency: 'Single', complete: 1, revenue: 300, laborHours: 6, fee: 300, allowedHours: 6 }]));
  assert.deepEqual(r.missing, []);
  assert.equal(r.sets.length, 2);
  const a = r.sets[0];
  assert.deepEqual([a.customer, a.frequency, a.fee, a.allowedHours, a.complete, a.revenue, a.laborHours, a.avgLaborHours, a.lastRateChangeDays, a.teams, a.zone, a.rateDate], ['Example, Ada', 'Every Two Weeks', 200, 4, 2, 400, 9.2, 4.6, 400, 'Blue', 'north', '2025-10-28']);
});

test('Sales KPI JSON', () => {
  const j = P.salesJson({
    company: { Leads: 10, Quotes: 5, SalesOneTime: 2, SalesRecurring: 2, SalesTotal: 4, LossOneTime: 0, LossRecurring: 1, LossTotal: 1, NetGain: 1, SalesOneTimeRevenue: 500, SalesRecurringRevenue: 180, SalesTotalRevenue: 680, LossRecurringRevenue: -90, LossOneTimeRevenue: 0, NetGainRevenue: 90, QuoteToLead: 0.5, SalesToQuoteTotal: 0.8, SalesToLeadTotal: 0.4 },
    items: [{ status: 'Needs Contacted', customer: 'Ada Example', date: '2026-11-03', source: 'Google' }, { status: 'Booked', customer: 'Bo Example', date: '2026-11-04', source: 'Referral', billRate: 200, weekly: 100 }, { status: 'Lost', customer: 'Cy Example', date: '2026-11-05', source: 'Google', billRate: 180, weekly: -90 }],
    people: [{ name: 'Office Person', leads: 10, quotes: 5, sales: 4, salesRecurring: 2, revenue: 680, weekly: 180 }],
  });
  const s = parseSales(j);
  assert.deepEqual([s.company.leads, s.company.salesTotal, s.company.lossRecurringWeekly, s.company.netGainWeekly], [10, 4, 90, 90]);
  assert.deepEqual(s.items.map((x) => [x.status, x.date, x.source, x.weekly]), [['Needs Contacted', '2026-11-03', 'Google', 0], ['Booked', '2026-11-04', 'Referral', 100], ['Lost', '2026-11-05', 'Google', -90]]);
  assert.equal(s.people[0].name, 'Office Person');
  assert.equal(s.items[1].customer, 'Bo Example');
});

test('Cancelled Service: the list (a check mark for 60 days), and MaidCentral\'s own summaries', () => {
  const r = parseCancellations(P.cancellationsPage([
    { customer: 'Example, Ada', source: 'Google', clientSince: '2026-09-01', cancelledOn: '2026-11-10', teams: 'Blue', frequency: 'Every Two Weeks', billRate: 200, reason: 'Price', avgScorecard: 90, lastScore: 3, within60: false },
    { customer: 'Example, Bo', source: 'Other', clientSince: null, cancelledOn: '2026-11-12', teams: 'Grey', frequency: 'Every Four Weeks', billRate: 250, reason: 'Other', within60: true, notes: 'Moving away' },
  ]));
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.list.map((x) => [x.customer, x.clientSince, x.cancelledOn, x.billRate, x.reason, x.lastScore, x.within60, x.avgScorecard]), [
    ['Example, Ada', '2026-09-01', '2026-11-10', 200, 'Price', 3, false, 90],
    ['Example, Bo', null, '2026-11-12', 250, 'Other', null, true, null],
  ]);
  assert.deepEqual(r.summary.buckets, ['< 3 Months', '3-6 Months', '6-12 Months', '1-2 Years', '2-5 Years', '5+ Years']);
  assert.deepEqual(r.summary.reasons.map((x) => [x.reason, x.count, x.tenures['< 3 Months']]), [['Other', 1, 1], ['Price', 1, 1]], 'a blank client-since counts in MaidCentral\'s newest bucket');
  assert.deepEqual(r.summary.teams, [{ team: 'Blue', count: 1 }, { team: 'Grey', count: 1 }]);
  assert.equal(r.summary.within60, 1);
});

test('Customer Stats, Consistency, First Time In Jobs', () => {
  const cs = parseCustomerStats(P.customerStatsPage([{ firstName: 'Ada', lastName: 'Example', source: 'Google', allTime: 5200, last12: 2600, startDate: '2024-03-01', lastCleaning: '2026-11-20', nextCleaning: '2026-12-04' }, { firstName: 'Bo', lastName: 'Example', allTime: 300, last12: 0, startDate: '2026-02-01', lastCleaning: '2026-02-01', nextCleaning: null }]));
  assert.deepEqual(cs.customers.map((c) => [c.name, c.source, c.last12, c.nextCleaning]), [['Ada Example', 'Google', 2600, '2026-12-04'], ['Bo Example', null, null, null]]);
  const co = parseConsistency(P.consistencyPage([{ customer: 'Example, Ada', frequency: 'Every Two Weeks', teams: 'Blue', jobs: 6, byTeam: 5, atTime: 4, uniqueTechs: 4, onTime: 2 }]));
  assert.deepEqual(co.missing, []);
  assert.deepEqual(co.rows.map((r) => [r.customer, r.jobs, r.byTeam, r.atTime, r.uniqueTechs, r.onTime]), [['Example, Ada', 6, 5, 4, 4, 2]]);
  const ft = parseFirstCleans(P.firstCleansPage([{ customer: 'Ada Example', jobDate: '2026-11-04', frequency: 'Every Two Weeks', allowedHours: 5, billRate: 260 }]));
  assert.deepEqual(ft.visits.map((v) => [v.customer, v.jobDate, v.frequency, v.billRate]), [['Ada Example', '2026-11-04', 'Every Two Weeks', 260]]);
});

test('Employee Stats: two header rows with Score and Jobs spanning both', () => {
  const c = { firstName: 'Ada', lastName: 'Example', hireDate: '2026-03-01', terminationDate: null, worked: 19, late: 2, off: 1, jobs: 40, s4: 10, s3: 1, s2: 0, s1: 1, s0: 0, jobHours: 120.5, clockHours: 160, revenue: 6100 };
  const r = parseCleanerStats(P.cleanerStatsPage([c, { ...c, firstName: 'Bo', terminationDate: '2026-11-20', worked: 3, jobs: 5, jobHours: 10, clockHours: 20, revenue: 500 }]));
  assert.deepEqual(r.missing, []);
  const a = r.cleaners[0];
  assert.deepEqual([a.name, a.hireDate, a.worked, a.late, a.jobs, a.s4, a.s1, a.jobHours, a.clockHours, a.revenue, a.score], ['Ada Example', '2026-03-01', 19, 2, 40, 10, 1, 120.5, 160, 6100, 90]);
  assert.deepEqual(a.productivity, { 'Residential Cleaning': 99, Single: 98 });
  assert.equal(r.cleaners[1].terminationDate, '2026-11-20');
  assert.equal(r.cleaners.length, 2, 'the totals line is not a cleaner');
});

test('Employee Turnover (three header rows) and Turnover Annual', () => {
  const t = parseTurnoverCohorts(P.turnoverCohortsPage([{ month: '2026 Jan', quit30: 1, quit90: 2, quitTotal: 3, stillHere: 1, hired: 4 }, { month: '2026 Feb', quit30: 0, quit90: 0, quitTotal: 0, stillHere: 2, hired: 2 }]));
  assert.deepEqual(t.missing, []);
  assert.deepEqual(t.months, [{ month: '2026 Jan', quit30: 1, quit90: 2, quitTotal: 3, stillHere: 1, hired: 4 }, { month: '2026 Feb', quit30: 0, quit90: 0, quitTotal: 0, stillHere: 2, hired: 2 }]);
  const w = parseTurnoverWeeks(P.turnoverWeeksPage([{ weekStart: '2026-11-23', yearWeek: '2026-48', start: 34, hired: 1, terminated: 0, end: 35, mma3: 71.2, mma12: 104.5 }, { weekStart: '2026-11-16', yearWeek: '2026-47', start: 35, hired: 0, terminated: 1, end: 34, mma3: 70, mma12: 104 }]));
  assert.deepEqual(w.weeks.map((x) => [x.weekStart, x.start, x.hired, x.terminated, x.end, x.mma12]), [['2026-11-16', 35, 0, 1, 34, 104], ['2026-11-23', 34, 1, 0, 35, 104.5]], 'oldest first');
});

test('a missing table is reported plainly, not as a crash', () => {
  assert.throws(() => parseJobCounts('<p>Not authorized</p>'), /Job Count Status by Date/);
  assert.throws(() => parseSales({}), /Sales KPI/);
});

test('job counts are read a month at a time and kept', async () => {
  const asked = [];
  const mc = {
    async getPage(path, q) {
      asked.push(`${path}?${q.StartDate}-${q.EndDate}`);
      await new Promise((ok) => setTimeout(ok, 5));
      const [m, , y] = q.StartDate.split('/');
      return P.jobCountsPage([{ date: `${y}-${String(m).padStart(2, '0')}-10`, done: { n: 10, amount: 2000 } }]);
    },
  };
  const a = await jobDays(mc, '2026-09-15', '2026-11-30');
  assert.deepEqual(a.days.map((d) => d.date), ['2026-10-10', '2026-11-10'], 'only days inside the range');
  assert.equal(asked.length, 3);
  const b = await jobDays(mc, '2026-10-01', '2026-11-30');
  assert.equal(b.days.length, 2);
  assert.equal(asked.length, 3, 'months already read are not read again');
});
