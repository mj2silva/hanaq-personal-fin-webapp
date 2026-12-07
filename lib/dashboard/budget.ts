import { calculateIndependentBudgetUsage, independentBudgetIds } from '../month/calculations.ts';
import type { Tables } from '../../types/database.types.ts';

type Budget = Pick<Tables<'budgets'>, 'id' | 'name' | 'category_id' | 'period_year_month'>;
type Transaction = Pick<Tables<'transactions'>, 'id' | 'type' | 'amount' | 'currency' | 'budget_id' | 'transaction_date' | 'is_installment' | 'parent_transaction_id'>;
type Plan = Pick<Tables<'installment_plans'>, 'transaction_id' | 'start_period_year_month' | 'total_installments' | 'monthly_principal_amount' | 'monthly_interest_amount'>;
type Repayment = Pick<Tables<'transactions'>, 'amount' | 'currency' | 'transaction_date' | 'shared_split_id'>;
type Split = Pick<Tables<'shared_expense_splits'>, 'id' | 'transaction_id'>;

export function dashboardIndependentBudgetUsage(budget: Budget, budgets: Budget[], transactions: Transaction[], plans: Plan[], repayments: Repayment[], splits: Split[], rate: number | null): number {
  const transactionById = new Map(transactions.map((transaction) => [transaction.id, transaction]));
  const splitById = new Map(splits.map((split) => [split.id, split.transaction_id]));
  return calculateIndependentBudgetUsage(
    independentBudgetIds(budget, budgets), budget.period_year_month,
    transactions.map((transaction) => ({
      ...transaction,
      budgetId: transaction.type === 'REFUND' && transaction.parent_transaction_id
        ? transactionById.get(transaction.parent_transaction_id)?.budget_id ?? null : transaction.budget_id,
      transactionDate: transaction.transaction_date,
      isInstallment: transaction.is_installment,
    })),
    plans.flatMap((plan) => {
      const transaction = transactionById.get(plan.transaction_id);
      return transaction ? [{ budgetId: transaction.budget_id, startPeriod: plan.start_period_year_month, totalInstallments: plan.total_installments, monthlyTotal: plan.monthly_principal_amount + plan.monthly_interest_amount, currency: transaction.currency }] : [];
    }),
    repayments.map((repayment) => ({
      ...repayment, transactionDate: repayment.transaction_date,
      budgetId: transactionById.get(splitById.get(repayment.shared_split_id ?? '') ?? '')?.budget_id ?? null,
    })),
    rate
  );
}