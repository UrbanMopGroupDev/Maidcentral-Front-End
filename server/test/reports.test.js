// Reports: KPIs from made-up Dispatch Board rows and shifts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodKpis, customerHistory, atRisk, intervalOf, monthBlocks, previousPeriod } from '../src/reports.js';

const TODAY = '2026-12-02';
const add = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const row = (customer, date, { status = 'Completed', frequency = 'Every Two Weeks', price = 200, hours = 4, team = 'Blue', billingType = 'Fixed', address = `${customer} St` } = {}) => ({ customer, address, date, status, frequency, price, allowedHours: hours, team, billingType });
// A customer's visits every `step` days between two dates.
const series = (customer, first, last, step, opts) => {
  const out = [];
  for (let d = first; d <= last; d = add(d, step)) out.push(row(customer, d, { ...opts, status: d < TODAY ? 'Completed' : 'Pending' }));
  return out;
};
const shift = (employeeId, date, hours = 8, absent = false) => ({ date, employeeId, teamId: 1, hours, absent });
const days = (from, to, fn) => {
  const out = [];
  for (let d = from; d <= to; d = add(d, 1)) if (![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())) out.push(...fn(d));
  return out;
};

function data() {
  const rows = [
    // Ann: every 2 weeks all along (stays).
    ...series('Ann Stays', '2026-06-01', '2027-01-11', 14),
    // Bo: every 2 weeks until Oct 5, then nothing: lapses 35 days later (Nov 9).
    ...series('Bo Leaves', '2026-06-01', '2026-10-05', 14),
    // Cy: new in November (every 4 weeks), first visit Nov 3.
    ...series('Cy New', '2026-11-03', '2027-01-26', 28, { frequency: 'Every Four Weeks', price: 300, hours: 6 }),
    // Di: weekly, last visit Nov 12 and nothing booked: at risk on Dec 2 (20 days > 7 + 7).
    ...series('Di Risk', '2026-09-03', '2026-11-12', 7, { frequency: 'Every Week', price: 150, hours: 3 }),
    // A one-time clean in November, billed hourly ($60 an hour for the team, 4 cleaner-hours).
    row('Eve Once', '2026-11-20', { frequency: 'Single', price: 60, hours: 4, billingType: 'Hourly' }),
    // Skipped and cancelled in November; a moved copy that doesn't count.
    row('Ann Stays', '2026-11-04', { status: 'Skipped' }),
    row('Gone', '2026-11-05', { status: 'Cancelled' }),
    row('Ann Stays', '2026-11-06', { status: 'Moved' }),
  ];
  // Shifts: Pat works all along; Quinn stops after Oct 30; Rae starts Nov 2.
  const shifts = [
    ...days('2026-08-01', '2026-12-16', (d) => [shift(1, d, 8, d === '2026-11-11')]), // absent Nov 11: not paid time
    ...days('2026-08-01', '2026-10-30', (d) => [shift(2, d)]),
    ...days('2026-11-02', '2026-12-16', (d) => [shift(3, d)]),
  ];
  shifts.minDate = '2026-08-01';
  const customers = customerHistory(rows).map((c) => ({ ...c, loadedFrom: '2026-06-01' }));
  return { rows, shifts, customers };
}

test('frequencies to days between visits', () => {
  assert.deepEqual(['Every Week', 'Every Two Weeks', 'Every Four Weeks', 'Monthly', 'Single', 'On Demand'].map(intervalOf), [7, 14, 28, 30, null, null]);
});

test('a month of KPIs: revenue, hours, utilization, skips', () => {
  const { rows, shifts, customers } = data();
  const k = periodKpis({ rows, shifts, customers, from: '2026-11-01', to: '2026-11-30', today: TODAY });
  const done = rows.filter((r) => r.status === 'Completed' && r.date >= '2026-11-01' && r.date <= '2026-11-30');
  const fixed = done.filter((r) => r.billingType === 'Fixed').reduce((s, r) => s + r.price, 0);
  assert.equal(k.revenue, fixed + 60 * 2, 'hourly: rate x team hours (4 cleaner-hours / 2)');
  assert.equal(k.estimatedVisits, 1);
  assert.equal(k.visits, done.length);
  assert.equal(k.onsiteHours, done.reduce((s, r) => s + r.allowedHours, 0));
  // 21 weekdays in November; Pat and Rae on every one, Pat absent once.
  assert.equal(k.scheduledHours, (21 + 21 - 1) * 8);
  assert.equal(k.utilization, Math.round((k.onsiteHours / k.scheduledHours) * 1000) / 10);
  assert.equal(k.skipped, 1);
  assert.equal(k.cancelled, 1);
  assert.ok(!k.lists.churned.some((c) => c.customer === 'Ann Stays'));
});

test('customers: active, new, churned (lapse = twice the interval + a week), at risk', () => {
  const { rows, shifts, customers } = data();
  const nov = periodKpis({ rows, shifts, customers, from: '2026-11-01', to: '2026-11-30', today: TODAY });
  assert.deepEqual(nov.lists.churned.map((c) => c.customer), ['Bo Leaves'], 'last visit Oct 5 + 35 days = Nov 9');
  assert.deepEqual(nov.lists.new.map((c) => c.customer), ['Cy New']);
  // Active on Oct 31: Ann, Bo (Oct 5 is within 35 days), Di. Not Cy yet.
  assert.equal(nov.customersStart, 3);
  assert.equal(nov.churnRate, Math.round((1 / 3) * 1000) / 10);
  // Di's last visit Nov 12, weekly: 20 days ago, more than a week past the interval.
  const risk = atRisk(customers, TODAY);
  assert.deepEqual(risk.map((c) => [c.customer, c.daysSince]), [['Di Risk', 20]]);
  // October: nobody churned yet.
  const oct = periodKpis({ rows, shifts, customers, from: '2026-10-01', to: '2026-10-31', today: TODAY });
  assert.equal(oct.churnedCustomers, 0);
});

test('cleaners: headcount, left (3 weeks with no shift), started', () => {
  const { rows, shifts, customers } = data();
  const oct = periodKpis({ rows, shifts, customers, from: '2026-10-01', to: '2026-10-31', today: TODAY });
  assert.equal(oct.cleaners, 2);
  assert.deepEqual(oct.lists.left.map((p) => [p.employeeId, p.lastShift]), [[2, '2026-10-30']]);
  assert.equal(oct.cleanerTurnover, 50);
  const nov = periodKpis({ rows, shifts, customers, from: '2026-11-01', to: '2026-11-30', today: TODAY });
  assert.deepEqual(nov.lists.started.map((p) => p.employeeId), [3]);
  assert.equal(nov.cleanersLeft, 0);
});

test('this month so far stops at yesterday', () => {
  const { rows, shifts, customers } = data();
  const k = periodKpis({ rows, shifts, customers, from: '2026-12-01', to: '2026-12-31', today: TODAY });
  assert.equal(k.to, '2026-12-01');
  assert.equal(k.days, 1);
});

test('month blocks for the trend', () => {
  const b = monthBlocks('2026-12-02', 3);
  assert.deepEqual(b.map((x) => [x.label, x.from, x.to, x.partial]), [['Oct 2026', '2026-10-01', '2026-10-31', false], ['Nov 2026', '2026-11-01', '2026-11-30', false], ['Dec 2026', '2026-12-01', '2026-12-31', true]]);
});

test('the period compared with', () => {
  assert.deepEqual(previousPeriod('2026-11-01', '2026-11-30'), { from: '2026-10-01', to: '2026-10-31' }, 'last month: the whole month before');
  assert.deepEqual(previousPeriod('2026-12-01', '2026-12-09'), { from: '2026-11-01', to: '2026-11-09' }, 'month to date: same dates last month');
  assert.deepEqual(previousPeriod('2026-03-01', '2026-03-31'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(previousPeriod('2026-11-03', '2026-12-02'), { from: '2026-10-04', to: '2026-11-02' }, 'other periods: same length just before');
});
