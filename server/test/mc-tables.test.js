// MaidCentral report tables: merged header cells, totals rows, values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grids, readRows, toNumber, toIsoDate, findColumn } from '../src/mc-tables.js';

test('two header rows with merged cells: each column gets its path', () => {
  const html = `<table><thead>
    <tr><th rowspan="2">Date</th><th colspan="2">Total</th><th colspan="2">Closed/Completed</th></tr>
    <tr><th>No.</th><th>$</th><th>No.</th><th>$</th></tr></thead>
    <tbody><tr><td>11/2/2026</td><td>20</td><td>$4,000.00</td><td>18</td><td>$3,600.00</td></tr>
    <tr><td>Total</td><td>20</td><td>$4,000.00</td><td>18</td><td>$3,600.00</td></tr></tbody></table>`;
  const [g] = grids(html);
  assert.deepEqual(g.columns, ['Date', 'Total › No.', 'Total › $', 'Closed/Completed › No.', 'Closed/Completed › $']);
  assert.equal(g.rows.length, 1);
  assert.equal(g.totals.length, 1);
  const r = readRows(g, { date: { tests: ['Date'], as: 'date' }, done: { tests: ['Closed/Completed › $'], as: 'number' } });
  assert.deepEqual(r.rows, [{ date: '2026-11-02', done: 3600 }]);
  assert.deepEqual(r.missing, []);
});

test('a blank corner cell spanning two columns and two rows', () => {
  const html = `<table><thead>
    <tr><th colspan="2" rowspan="2"></th><th colspan="3">Wed 12/2</th></tr>
    <tr><th>Today</th><th>7 Days Ago</th><th>Variance</th></tr></thead>
    <tbody><tr><td rowspan="2">Clean Bee</td><td>Jobs</td><td>20</td><td>21</td><td>(1)</td></tr>
    <tr><td>Revenue</td><td>$5,174.50</td><td>$5,469.50</td><td>($295.00)</td></tr></tbody></table>`;
  const [g] = grids(html);
  assert.deepEqual(g.columns, ['', '', 'Wed 12/2 › Today', 'Wed 12/2 › 7 Days Ago', 'Wed 12/2 › Variance']);
  assert.deepEqual(g.rows.map((l) => l.slice(0, 2)), [['Clean Bee', 'Jobs'], ['Clean Bee', 'Revenue']], 'the merged label repeats on the row it covers');
  assert.equal(toNumber(g.rows[1][4]), -295);
});

test('no thead: leading rows of th are the header', () => {
  const [g] = grids('<table><tr><th>Team</th><th>Total</th><th>Percent</th></tr><tr><td>Blue</td><td>4</td><td>23.5%</td></tr></table>');
  assert.deepEqual(g.columns, ['Team', 'Total', 'Percent']);
  assert.deepEqual(g.rows, [['Blue', '4', '23.5%']]);
});

test('values and column lookup', () => {
  assert.deepEqual(['$1,234.50', '($295.00)', '-$12.00', '88%', '1,734.83', '3.5 hrs', '', 'n/a', '−4'].map(toNumber), [1234.5, -295, -12, 88, 1734.83, 3.5, null, null, -4]);
  assert.deepEqual(['11/3/2026', '1/2/26 9:30 AM', '2026-11-03T00:00', 'Nov 3'].map(toIsoDate), ['2026-11-03', '2026-01-02', '2026-11-03', null]);
  assert.equal(findColumn(['Customer', 'Cleaning Professionals › Hired', 'Hired'], 'Cleaning Professionals › Hired'), 1);
  assert.equal(findColumn(['Customer', 'Pending › No.'], /^pending › no/i), 1);
  assert.equal(findColumn(['A'], 'B'), -1);
});
