import { convertAmount, roundMoney, type Currency } from '../activity/calculations.ts';

export function budgetedCategories<T extends { id: string }>(categories: T[], budgets: { category_id: string | null }[]): T[] {
  const ids = new Set(budgets.map((budget) => budget.category_id));
  return categories.filter((category) => ids.has(category.id));
}

export function selectedBudgetPeriod(value: string | string[] | undefined, current: string): string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : current;
}

export function independentBudgetIds(budget: { name: string | null; period_year_month: string }, budgets: { id: string; name: string | null; category_id: string | null; period_year_month: string }[]): string[] {
  return budgets.filter((item) => item.category_id === null && budget.name !== null && item.name === budget.name && item.period_year_month <= budget.period_year_month).map((item) => item.id);
}

export interface BudgetUsageInput {
  id: string;
  type: string;
  amount: number;
  currency: Currency;
  categoryId: string | null;
  transactionDate: string;
  isInstallment: boolean;
  parentTransactionId: string | null;
  sharedSplitId: string | null;
}

export interface InstallmentUsageInput {
  transactionId: string;
  categoryId: string | null;
  startPeriod: string;
  totalInstallments: number;
  monthlyTotal: number;
  currency: Currency;
}

export interface SharedRepaymentInput {
  amount: number;
  currency: Currency;
  splitId: string | null;
  transactionDate: string;
  categoryId: string | null;
}

export interface FixedExpenseUsageInput {
  transactionId: string | null;
  categoryId: string | null;
  amount: number;
  currency: Currency;
  period: string;
}

export function isInstallmentActive(period: string, startPeriod: string, totalInstallments: number): boolean {
  const [year, month] = startPeriod.split('-').map(Number);
  const [targetYear, targetMonth] = period.split('-').map(Number);
  const offset = (targetYear - year) * 12 + targetMonth - month;
  return offset >= 0 && offset < totalInstallments;
}

export function calculateIndependentBudgetUsage(
  budgetId: string | string[],
  period: string,
  transactions: { budgetId: string | null; type: string; amount: number; currency: Currency; transactionDate: string; isInstallment: boolean }[],
  installments: { budgetId: string | null; startPeriod: string; totalInstallments: number; monthlyTotal: number; currency: Currency }[],
  repayments: { budgetId: string | null; amount: number; currency: Currency; transactionDate: string }[],
  rate: number | null
): number {
  const toPen = (amount: number, currency: Currency) => convertAmount(amount, currency, 'PEN', rate);
  const ids = new Set(Array.isArray(budgetId) ? budgetId : [budgetId]);
  const direct = transactions.filter((item) => item.budgetId !== null && ids.has(item.budgetId) && item.transactionDate.slice(0, 7) === period);
  const expenses = direct.filter((item) => item.type === 'EXPENSE' && !item.isInstallment).reduce((sum, item) => sum + toPen(item.amount, item.currency), 0);
  const refunds = direct.filter((item) => item.type === 'REFUND').reduce((sum, item) => sum + toPen(item.amount, item.currency), 0);
  const installmentTotal = installments.filter((item) => item.budgetId !== null && ids.has(item.budgetId) && isInstallmentActive(period, item.startPeriod, item.totalInstallments)).reduce((sum, item) => sum + toPen(item.monthlyTotal, item.currency), 0);
  const repaid = repayments.filter((item) => item.budgetId !== null && ids.has(item.budgetId) && item.transactionDate.slice(0, 7) === period).reduce((sum, item) => sum + toPen(item.amount, item.currency), 0);
  return Math.max(0, roundMoney(expenses + installmentTotal - refunds - repaid));
}

export function calculateBudgetUsage(
  categoryId: string | null,
  period: string,
  transactions: BudgetUsageInput[],
  installments: InstallmentUsageInput[],
  sharedRepayments: SharedRepaymentInput[],
  rate: number | null,
  fixedExpenses: FixedExpenseUsageInput[] = []
): number {
  const toPen = (amount: number, currency: Currency) => convertAmount(amount, currency, 'PEN', rate);
  const fixedTransactionIds = new Set(
    fixedExpenses
      .map((expense) => expense.transactionId)
      .filter((id): id is string => id !== null)
  );
  const direct = transactions
    .filter((transaction) =>
      transaction.categoryId === categoryId &&
      transaction.type === 'EXPENSE' &&
      !transaction.isInstallment &&
      !fixedTransactionIds.has(transaction.id) &&
      transaction.transactionDate.slice(0, 7) === period
    )
    .reduce((sum, transaction) => sum + toPen(transaction.amount, transaction.currency), 0);
  const fixed = fixedExpenses
    .filter((expense) => expense.categoryId === categoryId && expense.period === period)
    .reduce((sum, expense) => sum + toPen(expense.amount, expense.currency), 0);
  const installmentTotal = installments
    .filter((plan) =>
      plan.categoryId === categoryId &&
      isInstallmentActive(period, plan.startPeriod, plan.totalInstallments)
    )
    .reduce((sum, plan) => sum + toPen(plan.monthlyTotal, plan.currency), 0);
  const refunds = transactions
    .filter((transaction) =>
      transaction.type === 'REFUND' &&
      transaction.categoryId === categoryId &&
      transaction.parentTransactionId &&
      transaction.transactionDate.slice(0, 7) === period
    )
    .reduce((sum, transaction) => sum + toPen(transaction.amount, transaction.currency), 0);
  const repayments = sharedRepayments
    .filter((repayment) => repayment.categoryId === categoryId && repayment.transactionDate.slice(0, 7) === period)
    .reduce((sum, repayment) => sum + toPen(repayment.amount, repayment.currency), 0);

  return Math.max(0, roundMoney(direct + fixed + installmentTotal - refunds - repayments));
}
