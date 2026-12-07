import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateIndependentBudgetUsage, independentBudgetIds, selectedBudgetPeriod } from '../lib/month/calculations.ts';

test('un presupuesto independiente suma gastos, cuotas y descuenta reembolsos y cobros propios', () => {
  const transactions = [
    { id: 'a', budgetId: 'navidad', type: 'EXPENSE', amount: 100, currency: 'PEN', transactionDate: '2026-12-10', isInstallment: false },
    { id: 'b', budgetId: 'otro', type: 'EXPENSE', amount: 300, currency: 'PEN', transactionDate: '2026-12-10', isInstallment: false },
    { id: 'c', budgetId: 'navidad', type: 'EXPENSE', amount: 200, currency: 'PEN', transactionDate: '2026-12-10', isInstallment: true },
    { id: 'd', budgetId: 'navidad', type: 'REFUND', amount: 20, currency: 'PEN', transactionDate: '2026-12-11', isInstallment: false },
  ];
  const installments = [{ budgetId: 'navidad', startPeriod: '2026-12', totalInstallments: 2, monthlyTotal: 50, currency: 'PEN' }];
  const repayments = [{ budgetId: 'navidad', amount: 10, currency: 'PEN', transactionDate: '2026-12-12' }];
  assert.equal(calculateIndependentBudgetUsage('navidad', '2026-12', transactions, installments, repayments, null), 120);
  assert.equal(calculateIndependentBudgetUsage('navidad', '2027-01', transactions, installments, repayments, null), 50);
});

test('relaciona solamente presupuestos independientes homónimos de meses anteriores o del mes seleccionado', () => {
  const budgets = [
    { id: 'dec', name: 'Navidad', category_id: null, period_year_month: '2026-12' },
    { id: 'jan', name: 'Navidad', category_id: null, period_year_month: '2027-01' },
    { id: 'future', name: 'Navidad', category_id: null, period_year_month: '2027-02' },
    { id: 'other', name: 'Viaje', category_id: null, period_year_month: '2026-12' },
    { id: 'category', name: null, category_id: 'c', period_year_month: '2026-12' },
  ];
  const ids = independentBudgetIds(budgets[1], budgets);
  const transactions = [{ budgetId: 'dec', type: 'REFUND', amount: 10, currency: 'PEN', transactionDate: '2027-01-15', isInstallment: false }];
  const installments = [{ budgetId: 'dec', startPeriod: '2026-12', totalInstallments: 2, monthlyTotal: 50, currency: 'PEN' }, { budgetId: 'other', startPeriod: '2027-01', totalInstallments: 1, monthlyTotal: 100, currency: 'PEN' }];
  const repayments = [{ budgetId: 'dec', amount: 5, currency: 'PEN', transactionDate: '2027-01-16' }];
  assert.deepEqual(ids, ['dec', 'jan']);
  assert.equal(calculateIndependentBudgetUsage(ids, '2027-01', transactions, installments, repayments, null), 35);
  assert.equal(calculateIndependentBudgetUsage(ids, '2027-02', transactions, installments, repayments, null), 0);
});

test('valida el mes seleccionado y recurre al actual si es inválido', () => {
  assert.equal(selectedBudgetPeriod('2028-01', '2027-12'), '2028-01');
  for (const invalid of ['2028-13', '2028-00', 'abc', ['2028-01'], undefined]) {
    assert.equal(selectedBudgetPeriod(invalid, '2027-12'), '2027-12');
  }
});