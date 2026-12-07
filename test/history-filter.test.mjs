import test from 'node:test';
import assert from 'node:assert/strict';
import { filterHistoryInput, resolveHistorySource } from '../lib/history/filter.ts';
import { calculateHistoryMonth } from '../lib/history/calculations.ts';

const tx = (id, type, amount, accountId, creditCardId, extra = {}) => ({ id, type, amount, accountId, creditCardId, currency: 'PEN', categoryId: 'food', transactionDate: '2026-01-01', isInstallment: false, parentTransactionId: null, sharedSplitId: null, ...extra });
const input = {
  transactions: [tx('purchase', 'EXPENSE', 100, null, 'card', { isInstallment: true }), tx('fixed', 'EXPENSE', 30, 'account', null), tx('refund', 'REFUND', 5, 'account', null, { parentTransactionId: 'purchase', categoryId: null })],
  installments: [{ transactionId: 'purchase', categoryId: 'food', startPeriod: '2026-01', totalInstallments: 2, monthlyTotal: 50, currency: 'PEN' }],
  fixedExpenses: [{ transactionId: 'fixed', categoryId: 'food', amount: 30, currency: 'PEN', period: '2026-01' }, { transactionId: null, categoryId: 'food', amount: 10, currency: 'PEN', period: '2026-01' }],
  repayments: [], budgets: [], rate: null,
};

test('filters account and card movements, installments and linked fixed payments', () => {
  const account = filterHistoryInput(input, { kind: 'account', id: 'account' });
  assert.equal(calculateHistoryMonth('2026-01', account).expenses, 25);
  assert.equal(calculateHistoryMonth('2026-01', account).categories[0].usage, 25);
  const card = filterHistoryInput(input, { kind: 'card', id: 'card' });
  assert.equal(calculateHistoryMonth('2026-01', card).expenses, 50);
  assert.equal(calculateHistoryMonth('2026-02', card).expenses, 50);
  assert.equal(filterHistoryInput(input, null), input);
});

test('validates source against the user-owned options', () => {
  const accounts = [{ id: 'a' }];
  const cards = [{ id: 'c' }];
  assert.deepEqual(resolveHistorySource('account:a', accounts, cards), { kind: 'account', id: 'a' });
  assert.deepEqual(resolveHistorySource('card:c', accounts, cards), { kind: 'card', id: 'c' });
  assert.equal(resolveHistorySource('card:a', accounts, cards), null);
  assert.equal(resolveHistorySource(['account:a'], accounts, cards), null);
});