import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixedExpenseActiveInPeriod } from '../lib/month/fixed-expense-history.ts';

test('resuelve altas y bajas por mes, incluyendo reactivaciones y límites', () => {
  const changes = [
    { period_year_month: '2025-02', is_active: true },
    { period_year_month: '2025-04', is_active: false },
    { period_year_month: '2025-06', is_active: true },
  ];
  assert.equal(fixedExpenseActiveInPeriod(changes, '2025-01'), false);
  assert.equal(fixedExpenseActiveInPeriod(changes, '2025-02'), true);
  assert.equal(fixedExpenseActiveInPeriod(changes, '2025-03'), true);
  assert.equal(fixedExpenseActiveInPeriod(changes, '2025-04'), false);
  assert.equal(fixedExpenseActiveInPeriod(changes, '2025-05'), false);
  assert.equal(fixedExpenseActiveInPeriod(changes, '2025-06'), true);
  assert.equal(fixedExpenseActiveInPeriod([...changes].reverse(), '2026-01'), true);
});