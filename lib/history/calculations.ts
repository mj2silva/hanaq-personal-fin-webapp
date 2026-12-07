import { roundMoney } from '../activity/calculations.ts';
import { calculateMonthTotals } from '../dashboard/calculations.ts';
import { calculateBudgetUsage, calculateIndependentBudgetUsage, isInstallmentActive, type BudgetUsageInput, type FixedExpenseUsageInput, type InstallmentUsageInput, type SharedRepaymentInput } from '../month/calculations.ts';

export interface HistoryBudget {
  id?: string;
  name?: string | null;
  categoryId: string | null;
  period: string;
  amountPen: number;
}

export interface HistoryInput {
  transactions: (BudgetUsageInput & { budgetId?: string | null })[];
  installments: (InstallmentUsageInput & { budgetId?: string | null })[];
  repayments: (SharedRepaymentInput & { budgetId?: string | null })[];
  fixedExpenses: FixedExpenseUsageInput[];
  budgets: HistoryBudget[];
  rate: number | null;
}

export interface HistoryCategory {
  categoryId: string | null;
  budgetName?: string;
  budget: number;
  usage: number;
}

export interface HistoryMonth {
  period: string;
  income: number;
  expenses: number;
  net: number;
  categories: HistoryCategory[];
}

export interface HistoryYear {
  months: HistoryMonth[];
  income: number;
  expenses: number;
  net: number;
  categories: HistoryCategory[];
}

export function calculateHistoryMonth(period: string, input: HistoryInput): HistoryMonth {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('El periodo no es válido.');
  const byId = new Map(input.transactions.map((transaction) => [transaction.id, transaction]));
  const transactions = input.transactions.map((transaction) => ({
    ...transaction,
    budgetId: transaction.type === 'REFUND' && transaction.parentTransactionId
      ? byId.get(transaction.parentTransactionId)?.budgetId ?? transaction.budgetId
      : transaction.budgetId,
    categoryId: transaction.type === 'REFUND' && transaction.parentTransactionId
      ? byId.get(transaction.parentTransactionId)?.categoryId ?? transaction.categoryId
      : transaction.categoryId,
  }));
  const fixedIds = new Set(input.fixedExpenses.flatMap((expense) => expense.transactionId ? [expense.transactionId] : []));
  const totals = calculateMonthTotals(period, [
    ...transactions.filter((transaction) => !fixedIds.has(transaction.id)),
    ...input.fixedExpenses.map((expense) => ({ type: 'EXPENSE', amount: expense.amount, currency: expense.currency, transactionDate: `${expense.period}-01`, isInstallment: false })),
  ], input.installments, input.rate);
  const categoryIds = new Set<string | null>();
  input.budgets.filter((budget) => budget.period === period && budget.categoryId !== null).forEach((budget) => categoryIds.add(budget.categoryId));
  transactions.filter((transaction) => !transaction.budgetId && transaction.type === 'EXPENSE' && !transaction.isInstallment && !fixedIds.has(transaction.id) && transaction.transactionDate.slice(0, 7) === period).forEach((transaction) => categoryIds.add(transaction.categoryId));
  input.installments.filter((plan) => !plan.budgetId && isInstallmentActive(period, plan.startPeriod, plan.totalInstallments)).forEach((plan) => categoryIds.add(plan.categoryId));
  input.fixedExpenses.filter((expense) => expense.period === period).forEach((expense) => categoryIds.add(expense.categoryId));
  const categories = [...categoryIds].map((categoryId) => ({
    categoryId,
    budget: roundMoney(input.budgets.filter((budget) => budget.period === period && budget.categoryId !== null && budget.categoryId === categoryId).reduce((sum, budget) => sum + budget.amountPen, 0)),
    usage: calculateBudgetUsage(categoryId, period, transactions.filter((item) => !item.budgetId), input.installments.filter((item) => !item.budgetId), input.repayments.filter((item) => !item.budgetId), input.rate, input.fixedExpenses),
  }));
  const names = new Set(input.budgets.filter((budget) => budget.categoryId === null && budget.name).map((budget) => budget.name!));
  const independent = [...names].flatMap((name) => {
    const matching = input.budgets.filter((budget) => budget.categoryId === null && budget.name === name);
    const ids = matching.flatMap((budget) => budget.id ? [budget.id] : []);
    const amount = matching.filter((budget) => budget.period === period).reduce((sum, budget) => sum + budget.amountPen, 0);
    const usage = calculateIndependentBudgetUsage(ids, period,
      transactions.map((item) => ({ ...item, budgetId: item.budgetId ?? null })),
      input.installments.map((item) => ({ ...item, budgetId: item.budgetId ?? null })),
      input.repayments.map((item) => ({ ...item, budgetId: item.budgetId ?? null })), input.rate);
    return amount || usage ? [{ categoryId: null, budgetName: name, budget: roundMoney(amount), usage: roundMoney(usage) }] : [];
  });
  categories.push(...independent);
  return { period, ...totals, categories };
}

export function calculateHistoryYear(throughPeriod: string, input: HistoryInput): HistoryYear {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(throughPeriod)) throw new Error('El periodo no es válido.');
  const [year, lastMonth] = throughPeriod.split('-');
  const months = Array.from({ length: Number(lastMonth) }, (_, index) => calculateHistoryMonth(`${year}-${String(index + 1).padStart(2, '0')}`, input));
  const categories = new Map<string, HistoryCategory>();
  for (const month of months) {
    for (const category of month.categories) {
      const key = category.budgetName !== undefined ? `budget:${category.budgetName}` : `category:${category.categoryId ?? ''}`;
      const current = categories.get(key) ?? { ...category, budget: 0, usage: 0 };
      current.budget = roundMoney(current.budget + category.budget);
      current.usage = roundMoney(current.usage + category.usage);
      categories.set(key, current);
    }
  }
  return {
    months,
    income: roundMoney(months.reduce((sum, month) => sum + month.income, 0)),
    expenses: roundMoney(months.reduce((sum, month) => sum + month.expenses, 0)),
    net: roundMoney(months.reduce((sum, month) => sum + month.net, 0)),
    categories: [...categories.values()],
  };
}