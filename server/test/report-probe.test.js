// The temporary report probe logs structure only, never the text in a row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlShape, jsonShape, kindOf } from '../src/report-probe.js';

test('value kinds', () => {
  assert.deepEqual(['$1,234.50', '(-$12)', '45.2%', '1,200', '11/3/2026', '9:30 AM', '3.5 hrs', 'Yes', 'Ada Example', ''].map(kindOf),
    ['money', 'money', 'percent', 'number', 'date', 'time', 'duration', 'yes/no', 'text', 'empty']);
});

test('a report table: columns and kinds, totals as numbers, no names', () => {
  const html = `<h3>Gross Profit</h3><table><thead><tr><th>Customer</th><th>Revenue</th><th>Margin</th></tr></thead>
    <tbody><tr><td>Ada Example</td><td>$200.00</td><td>40%</td></tr><tr><td>Bo Example</td><td>$100.00</td><td>35%</td></tr>
    <tr><td>Total</td><td>$300.00</td><td>38%</td></tr></tbody></table>`;
  const s = htmlShape(html);
  assert.deepEqual(s.titles, ['Gross Profit']);
  assert.equal(s.tables[0].rows, 3);
  assert.deepEqual(s.tables[0].columns, ['Customer: text', 'Revenue: money', 'Margin: percent']);
  assert.deepEqual(s.tables[0].totals, [['·', '$300.00', '38%']]);
  assert.ok(!JSON.stringify(s).includes('Example'));
});

test('JSON: keys and kinds only', () => {
  const shape = jsonShape({ Rows: [{ Name: 'Ada Example', Amount: 12.5, Date: '/Date(1793609100000)/' }], Total: 99 });
  assert.deepEqual(shape, { Rows: ['1 items', { Name: 'text', Amount: 'number', Date: 'date' }], Total: 'number' });
});
