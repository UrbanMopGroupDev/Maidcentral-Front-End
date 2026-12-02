// The temporary report probe logs structure only, never the text in a person's row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kindOf } from '../src/report-probe.js';

test('value kinds', () => {
  assert.deepEqual(['$1,234.50', '(-$12)', '45.2%', '1,200', '11/3/2026', '9:30 AM', '3.5 hrs', 'Yes', 'Ada Example', ''].map(kindOf),
    ['money', 'money', 'percent', 'number', 'date', 'time', 'duration', 'yes/no', 'text', 'empty']);
});
