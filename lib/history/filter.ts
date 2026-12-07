import type { HistoryInput } from './calculations.ts';

export type HistorySource = { kind: 'account' | 'card'; id: string };
type SourceFields = { accountId?: string | null; creditCardId?: string | null };
export type SourcedHistoryInput = Omit<HistoryInput, 'transactions' | 'repayments'> & {
  transactions: (HistoryInput['transactions'][number] & SourceFields)[];
  repayments: (HistoryInput['repayments'][number] & SourceFields)[];
};

export function resolveHistorySource(value: string | string[] | undefined, accounts: { id: string }[], cards: { id: string }[]): HistorySource | null {
  if (typeof value !== 'string') return null;
  const [kind, id, extra] = value.split(':');
  if (extra !== undefined || !id) return null;
  if (kind === 'account' && accounts.some((item) => item.id === id)) return { kind, id };
  if (kind === 'card' && cards.some((item) => item.id === id)) return { kind, id };
  return null;
}

export function filterHistoryInput(input: SourcedHistoryInput, source: HistorySource | null): HistoryInput {
  if (!source) return input;
  const matches = (item: SourceFields) => source.kind === 'account' ? item.accountId === source.id : item.creditCardId === source.id;
  const byId = new Map(input.transactions.map((item) => [item.id, item]));
  const transactions = input.transactions.filter(matches).map((item) => {
    const parent = item.type === 'REFUND' && item.parentTransactionId ? byId.get(item.parentTransactionId) : undefined;
    return parent ? { ...item, categoryId: parent.categoryId, budgetId: parent.budgetId ?? item.budgetId } : item;
  });
  return {
    ...input,
    transactions,
    installments: input.installments.filter((item) => { const transaction = byId.get(item.transactionId); return transaction && matches(transaction); }),
    fixedExpenses: input.fixedExpenses.filter((item) => { const transaction = item.transactionId ? byId.get(item.transactionId) : undefined; return transaction && matches(transaction); }),
    repayments: input.repayments.filter(matches),
  };
}