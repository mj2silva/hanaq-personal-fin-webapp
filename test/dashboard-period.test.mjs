import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardPeriods, resolveDashboardPeriod } from '../lib/dashboard/period.ts';
import { calculateMonthTotals } from '../lib/dashboard/calculations.ts';

test('includes every month from the earliest record through the current month', () => {
  assert.deepEqual(dashboardPeriods('2026-02', ['2025-11-15', '2026-01', '2027-01']), ['2026-02', '2026-01', '2025-12', '2025-11']);
});

test('uses the current month when no valid earlier record exists', () => {
  assert.deepEqual(dashboardPeriods('2026-02', [null, 'invalid', '2026-13', '2027-01']), ['2026-02']);
});

test('rejects invalid, future, out-of-range and repeated period parameters', () => {
  const periods = ['2026-02', '2026-01'];
  assert.equal(resolveDashboardPeriod('2026-01', periods), '2026-01');
  for (const value of [undefined, '2026-03', '2025-12', '2026-13', ['2026-01']]) {
    assert.equal(resolveDashboardPeriod(value, periods), '2026-02');
  }
});

test('selected historical month uses its own transactions and active installments', () => {
  const transactions = [
    { type: 'INCOME', amount: 500, currency: 'PEN', transactionDate: '2025-12-10', isInstallment: false },
    { type: 'EXPENSE', amount: 100, currency: 'PEN', transactionDate: '2025-12-11', isInstallment: false },
    { type: 'INCOME', amount: 900, currency: 'PEN', transactionDate: '2026-01-10', isInstallment: false },
  ];
  const installments = [{ startPeriod: '2025-11', totalInstallments: 2, monthlyTotal: 50, currency: 'PEN' }];
  assert.deepEqual(calculateMonthTotals('2025-12', transactions, installments, 3.8), { income: 500, expenses: 150, net: 350 });
  assert.deepEqual(calculateMonthTotals('2026-01', transactions, installments, 3.8), { income: 900, expenses: 0, net: 900 });
});