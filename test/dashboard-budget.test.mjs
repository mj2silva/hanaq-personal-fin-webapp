import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardIndependentBudgetUsage } from '../lib/dashboard/budget.ts';

test('presupuestos independientes separan gastos y consideran vínculos históricos', () => {
  const budgets = [
    { id: 'old', name: 'Viaje', category_id: null, period_year_month: '2025-01' },
    { id: 'current', name: 'Viaje', category_id: null, period_year_month: '2025-02' },
    { id: 'future', name: 'Viaje', category_id: null, period_year_month: '2025-03' },
    { id: 'other', name: 'Hogar', category_id: null, period_year_month: '2025-02' },
  ];
  const base = { currency: 'PEN', transaction_date: '2025-02-10', is_installment: false, parent_transaction_id: null, shared_split_id: null };
  const transactions = [
    { ...base, id: 'expense', type: 'EXPENSE', amount: 100, budget_id: 'current' },
    { ...base, id: 'refund', type: 'REFUND', amount: 10, budget_id: null, parent_transaction_id: 'expense' },
    { ...base, id: 'plan', type: 'EXPENSE', amount: 300, budget_id: 'old', is_installment: true },
    { ...base, id: 'other', type: 'EXPENSE', amount: 500, budget_id: 'other' },
    { ...base, id: 'unassigned', type: 'EXPENSE', amount: 900, budget_id: null },
    { ...base, id: 'future', type: 'EXPENSE', amount: 700, budget_id: 'future' },
  ];
  const plans = [{ transaction_id: 'plan', start_period_year_month: '2025-01', total_installments: 3, monthly_principal_amount: 30, monthly_interest_amount: 5 }];
  const repayments = [{ amount: 20, currency: 'PEN', transaction_date: '2025-02-11', shared_split_id: 'split' }];
  const splits = [{ id: 'split', transaction_id: 'expense' }];
  assert.equal(dashboardIndependentBudgetUsage(budgets[1], budgets, transactions, plans, repayments, splits, 1), 105);
  assert.equal(dashboardIndependentBudgetUsage(budgets[3], budgets, transactions, plans, repayments, splits, 1), 500);
});