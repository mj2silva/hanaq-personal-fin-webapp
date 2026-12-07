import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFinancialTrajectory, buildHistoricalProjections, buildProjection, buildProjectionComparison } from '../lib/dashboard/calculations.ts';

test('proyecta la base por categoría hasta reemplazarla o retirarla sin duplicar presupuestos ni gastos fijos', () => {
  const budgets = [
    { period: '2026-12', amount: 300, categoryId: 'comida', monthlyBase: 200 },
    { period: '2027-02', amount: 100, categoryId: 'comida', monthlyBase: 150 },
    { period: '2027-04', amount: 75, categoryId: 'comida', monthlyBase: null },
    { period: '2026-12', amount: 8500, categoryId: null },
  ];
  const fixed = [{ name: 'Servicio', categoryId: 'comida', startPeriod: '2026-12', endPeriod: null, amount: 250, currency: 'PEN' }];
  const projections = buildProjection('2026-11', 7, [], budgets, [], 0, 4, fixed);
  assert.deepEqual(projections.map((point) => point.expenses), [0, 8800, 250, 250, 250, 250, 250]);
  assert.equal(projections[2].expenseDetails.reduce((sum, item) => sum + item.amount, 0), 250);
  const historical = buildHistoricalProjections('2027-04', budgets, [], [], 4, []);
  assert.deepEqual(historical.map((point) => [point.period, point.projectedExpenses]), [['2026-12', 8800], ['2027-01', 200], ['2027-02', 100], ['2027-03', 150]]);
  assert.equal(buildProjection('2027-05', 1, [], budgets, [], 0, 4)[0].expenses, 0);
});

test('proyecta gastos fijos según vigencia y evita duplicarlos con presupuestos de categoría', () => {
  const fixed = [
    { name: 'Luz', categoryId: 'servicios', startPeriod: '2026-12', endPeriod: '2027-02', amount: 25, currency: 'USD' },
    { name: 'Internet', categoryId: 'servicios', startPeriod: '2027-01', endPeriod: null, amount: 50, currency: 'PEN' },
  ];
  const budgets = [{ period: '2026-12', amount: 120, categoryId: 'servicios' }, { period: '2027-01', amount: 20, categoryId: 'servicios' }, { period: '2027-01', amount: 30, categoryId: null }];
  const projections = buildProjection('2026-11', 5, [], budgets, [], 0, 4, fixed);
  assert.deepEqual(projections.map((point) => point.expenses), [0, 120, 180, 50, 50]);
  assert.equal(projections[2].expenseDetails.reduce((sum, item) => sum + item.amount, 0), 180);
  const historical = buildHistoricalProjections('2027-03', budgets, [], [], 4, fixed);
  assert.deepEqual(historical.map((point) => [point.period, point.projectedExpenses]), [['2026-12', 120], ['2027-01', 180], ['2027-02', 50]]);
});

test('proyecta cada presupuesto solo en su mes y conserva gastos recurrentes', () => {
  const projections = buildProjection('2026-12', 3, [
    { name: 'Servicio', expectedPeriod: '2026-12', amount: 100, currency: 'PEN', isRecurring: true, categoryType: 'EXPENSE' },
  ], [
    { period: '2026-12', amount: 8500 },
    { period: '2026-12', amount: 200 },
    { period: '2027-02', amount: 300 },
    { period: '2026-11', amount: 9000 },
  ], [], 0, 4);
  assert.deepEqual(projections.map((point) => point.expenses), [8800, 100, 400]);
  assert.deepEqual(projections.map((point) => point.net), [-8800, -100, -400]);
  assert.equal(projections[0].expenseDetails.find((detail) => detail.label === 'Presupuestos del mes').amount, 8700);
  assert.equal(projections[1].expenseDetails.some((detail) => detail.label === 'Presupuestos del mes'), false);
});

test('buildProjectionComparison combines recent actuals with current projections', () => {
  const comparison = buildProjectionComparison(
    '2026-01',
    [
      { period: '2026-01', income: 1200, expenses: 400, net: 800, incomeDetails: [], expenseDetails: [] },
      { period: '2026-02', income: 900, expenses: 500, net: 400, incomeDetails: [], expenseDetails: [] },
    ],
    [
      { type: 'INCOME', amount: 1000, currency: 'PEN', transactionDate: '2025-12-05', isInstallment: false },
      { type: 'EXPENSE', amount: 200, currency: 'PEN', transactionDate: '2025-12-10', isInstallment: false },
      { type: 'REFUND', amount: 25, currency: 'PEN', transactionDate: '2025-12-12', isInstallment: false },
      { type: 'INCOME', amount: 300, currency: 'PEN', transactionDate: '2026-01-03', isInstallment: false },
      { type: 'EXPENSE', amount: 80, currency: 'PEN', transactionDate: '2026-01-04', isInstallment: false },
    ],
    [{ startPeriod: '2025-12', totalInstallments: 2, monthlyTotal: 50, currency: 'PEN' }],
    3.75
  );

  assert.deepStrictEqual(comparison.map(({ period }) => period), [
    '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02',
  ]);
  assert.deepStrictEqual(comparison[5], {
    period: '2025-12',
    actualIncome: 1000,
    actualExpenses: 225,
    actualNet: 775,
    projectedIncome: null,
    projectedExpenses: null,
    projectedNet: null,
  });
  assert.deepStrictEqual(comparison[6], {
    period: '2026-01',
    actualIncome: 300,
    actualExpenses: 130,
    actualNet: 170,
    projectedIncome: 1200,
    projectedExpenses: 400,
    projectedNet: 800,
  });
  assert.deepStrictEqual(comparison[7], {
    period: '2026-02',
    actualIncome: null,
    actualExpenses: null,
    actualNet: null,
    projectedIncome: 900,
    projectedExpenses: 500,
    projectedNet: 400,
  });
});

test('buildProjectionComparison returns zero actuals and no forecast where data is absent', () => {
  const comparison = buildProjectionComparison('2026-01', [], [], [], 3.75);

  assert.strictEqual(comparison.length, 7);
  assert.deepStrictEqual(comparison[0], {
    period: '2025-07',
    actualIncome: 0,
    actualExpenses: 0,
    actualNet: 0,
    projectedIncome: null,
    projectedExpenses: null,
    projectedNet: null,
  });
});

test('reconstruye meses anteriores disponibles sin inventar indicadores ausentes', () => {
  const historical = buildHistoricalProjections('2026-02', [
    { period: '2025-01', amount: 100 }, { period: '2025-01', amount: 50 },
    { period: '2026-02', amount: 999 },
  ], [
    { name: 'Sueldo', expectedPeriod: '2025-12', amount: 100, currency: 'USD', isRecurring: true, categoryType: 'INCOME' },
    { name: 'Compra', expectedPeriod: '2026-01', amount: 20, currency: 'PEN', isRecurring: false, categoryType: 'EXPENSE' },
  ], [{ startPeriod: '2025-12', totalInstallments: 2, monthlyTotal: 10, currency: 'PEN' }], 4);
  assert.deepEqual(historical.map((point) => point.period), ['2025-01', '2025-12', '2026-01']);
  assert.equal(historical[0].projectedIncome, null);
  assert.equal(historical[0].projectedExpenses, 150);
  assert.equal(historical[0].projectedNet, null);
  assert.equal(historical[1].projectedNet, 390);
  assert.equal(historical[2].projectedNet, 370);
  const trajectory = buildFinancialTrajectory('2026-02', [], [], [], 4, 1000, 500, historical);
  assert.equal(trajectory.find((point) => point.period === '2025-01').projectedExpenses, 150);
  assert.equal(trajectory.find((point) => point.period === '2025-12').projectedNet, 390);
  assert.equal(trajectory.find((point) => point.period === '2025-12').projectedNetWorth, null);
  assert.equal(trajectory.find((point) => point.period === '2026-02').projectedNet, null);
});

test('sin datos históricos no se generan proyecciones anteriores', () => {
  assert.deepEqual(buildHistoricalProjections('2026-02', [], [], [], 4), []);
});