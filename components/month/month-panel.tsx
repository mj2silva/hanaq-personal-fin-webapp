'use client';

import { useActionState, useState } from 'react';
import { CheckCircle2, PieChart } from 'lucide-react';
import { RegistrationDialog } from '@/components/accounts/registration-dialog';
import { selectClass, fieldClass, primaryButtonClass } from '@/components/activity/styles';
import { budgetedCategories } from '@/lib/month/calculations';
import {
  copyPreviousBudgets,
  payFixedExpense,
  reverseFixedExpense,
  saveBudget,
  saveFixedExpense,
  toggleFixedExpense,
  type MonthActionState,
} from '@/app/(app)/mi-mes/actions';
import type { Tables } from '@/types/database.types';

type Category = Tables<'categories'>;
type Budget = Tables<'budgets'>;
type FixedExpense = Tables<'fixed_expenses_template'>;
type Checklist = Tables<'monthly_fixed_checklist'>;
type Account = Tables<'accounts'>;
type Card = Tables<'credit_cards'>;
type Transaction = Tables<'transactions'>;
type BudgetWithUsage = Budget & { usage: number };

export interface MonthItem extends FixedExpense {
  activeInPeriod: boolean;
  categoryName: string;
  checklist: Checklist | null;
}

function Message({ state }: { state: MonthActionState }) {
  if (!state.error && !state.success) return null;
  return <p className={state.error ? 'text-sm text-red-600' : 'text-sm text-emerald-600'} role="status">{state.error ?? state.success}</p>;
}

function ActionForm({
  action,
  submitLabel = 'Guardar',
  children,
}: {
  action: (state: MonthActionState | null, formData: FormData) => Promise<MonthActionState>;
  submitLabel?: string;
  children: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return <form action={formAction} className="space-y-4">{children}<div className="flex items-center justify-between gap-3"><Message state={state} /><button className={primaryButtonClass} disabled={pending}>{pending ? 'Guardando...' : submitLabel}</button></div></form>;
}

function PaymentDialog({ item, period, accounts, cards, transactions }: { item: MonthItem; period: string; accounts: Account[]; cards: Card[]; transactions: Transaction[] }) {
  const [transactionId, setTransactionId] = useState('');
  const candidates = transactions.filter((transaction) => transaction.type === 'EXPENSE' && !transaction.is_installment && transaction.currency === item.currency &&
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit' }).format(new Date(transaction.transaction_date)) === period);
  return <RegistrationDialog title={`Pagar ${item.name}`} description="Vincula un gasto existente o registra uno nuevo." trigger="Marcar pagado"><ActionForm action={payFixedExpense}>
    <input type="hidden" name="fixedExpenseId" value={item.id} /><input type="hidden" name="period" value={period} />
    <label className="block text-sm">Movimiento existente<select name="transactionId" value={transactionId} onChange={(event) => setTransactionId(event.target.value)} className={selectClass}><option value="">Crear nuevo gasto</option>{candidates.map((transaction) => <option key={transaction.id} value={transaction.id}>{transaction.description} · {transaction.currency} {transaction.amount.toFixed(2)} · {new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima' }).format(new Date(transaction.transaction_date))}</option>)}</select></label>
    {!transactionId && <><label className="block text-sm">Monto real<input name="actualAmount" type="number" min="0.01" step="0.01" defaultValue={item.estimated_amount} required className={fieldClass} /></label><label className="block text-sm">Cuenta<select name="accountId" className={selectClass}><option value="">Selecciona una cuenta</option>{accounts.filter((account) => account.is_active && account.currency === item.currency).map((account) => <option key={account.id} value={account.id}>{account.name} ({account.currency})</option>)}</select></label><label className="block text-sm">Tarjeta<select name="creditCardId" className={selectClass}><option value="">Selecciona una tarjeta</option>{cards.filter((card) => card.is_active).map((card) => <option key={card.id} value={card.id}>{card.name}</option>)}</select></label></>}
  </ActionForm></RegistrationDialog>;
}

function BudgetDialog({
  period,
  category,
  budget,
}: {
  period: string;
  category: Category;
  budget?: BudgetWithUsage;
}) {
  return (
    <RegistrationDialog
      title={budget ? `Editar presupuesto de ${category.name}` : 'Configurar presupuesto'}
      description="Define el tope mensual de una categoría en soles."
      trigger={budget ? 'Editar' : 'Configurar presupuesto'}
    >
      <ActionForm action={saveBudget}>
        <input type="hidden" name="period" value={period} />
        <input type="hidden" name="categoryId" value={category.id} />
        <label className="block text-sm">
          Categoría
          <input value={category.name} readOnly className={fieldClass} />
        </label>
        <label className="block text-sm">
          Tope mensual PEN
          <input
            name="limitAmountPen"
            type="number"
            min="0"
            step="0.01"
            required
            defaultValue={budget?.limit_amount_pen}
            placeholder="0.00"
            className={fieldClass}
          />
        </label>
        <MonthlyBaseField value={budget?.monthly_base_amount} />
      </ActionForm>
    </RegistrationDialog>
  );
}

function MonthlyBaseField({ value }: { value?: number | null }) {
  return <div><label className="block text-sm">Base mensual opcional PEN<input name="monthlyBaseAmount" type="number" min="0" max="9999999999.99" step="0.01" defaultValue={value ?? ''} placeholder="Sin base" className={fieldClass} /></label><p className="mt-1 text-xs text-zinc-500">Rige desde este mes hasta el siguiente presupuesto de esta categoría. Deja el campo vacío para retirar la base anterior desde este mes; cero es una base válida.</p></div>;
}

function BudgetConfigurationDialog({
  period,
  categories,
  budgets,
}: {
  period: string;
  categories: Category[];
  budgets: BudgetWithUsage[];
}) {
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const budgetByCategory = new Map(budgets.map((budget) => [budget.category_id, budget]));
  const selectedBudget = budgetByCategory.get(categoryId);

  return (
    <RegistrationDialog
      title="Configurar presupuesto"
      description="Define o actualiza el tope mensual de una categoría en soles."
      trigger="Configurar presupuesto"
    >
      <ActionForm action={saveBudget}>
        <input type="hidden" name="period" value={period} />
        <label className="block text-sm">
          Categoría
          <select
            name="categoryId"
            required
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className={selectClass}
          >
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          Tope mensual PEN
          <input
            key={categoryId}
            name="limitAmountPen"
            type="number"
            min="0"
            step="0.01"
            required
            defaultValue={selectedBudget?.limit_amount_pen}
            placeholder="0.00"
            className={fieldClass}
          />
        </label>
        <MonthlyBaseField key={categoryId} value={selectedBudget?.monthly_base_amount} />
      </ActionForm>
    </RegistrationDialog>
  );
}

export function MonthPanel({
  period,
  currentPeriod,
  categories,
  budgets,
  items,
  accounts,
  cards,
  transactions,
}: {
  period: string;
  currentPeriod: string;
  categories: Category[];
  budgets: BudgetWithUsage[];
  items: MonthItem[];
  accounts: Account[];
  cards: Card[];
  transactions: Transaction[];
}) {
  const expenseCategories = categories.filter((category) => category.type === 'EXPENSE' && category.is_active);
  const displayedCategories = budgetedCategories(categories, budgets);
  const budgetByCategory = new Map(budgets.map((budget) => [budget.category_id, budget]));
  const checklistItems = items.filter((item) => item.activeInPeriod || item.checklist?.is_paid);
  const inactiveItems = items.filter((item) => !item.activeInPeriod && !item.checklist?.is_paid);
  const [toggleState, toggleAction] = useActionState(toggleFixedExpense, {});
  const [copyState, copyAction, copyPending] = useActionState(copyPreviousBudgets, {});

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl dark:text-zinc-50">Mi Mes</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Presupuestos y gastos fijos de {period}.</p>
        </div>
        <div className="flex gap-2"><BudgetConfigurationDialog period={period} categories={expenseCategories} budgets={budgets} />
          <RegistrationDialog title="Presupuesto independiente" description="Planifica un gasto fuera de las categorías." trigger="Añadir presupuesto">
            <ActionForm action={saveBudget}>
              <label className="block text-sm">Nombre<input name="name" required maxLength={100} className={fieldClass} /></label>
              <label className="block text-sm">Mes<input name="period" type="month" required defaultValue={period} className={fieldClass} /></label>
              <label className="block text-sm">Tope mensual PEN<input name="limitAmountPen" type="number" min="0" step="0.01" required className={fieldClass} /></label>
            </ActionForm>
          </RegistrationDialog>
        </div>
      </div>

      <section className="rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2.5"><PieChart className="h-5 w-5" /><h2 className="text-lg font-semibold">Presupuestos</h2></div>
        <form action="/mi-mes" method="get" className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm">Mes de presupuestos y gastos fijos<input type="month" name="period" required defaultValue={period} className={fieldClass} /></label>
          <button className={primaryButtonClass}>Ver mes</button>
        </form>
        <form action={copyAction} className="mt-4 flex flex-wrap items-center gap-3">
          <input type="hidden" name="period" value={period} />
          <button className={primaryButtonClass} disabled={copyPending}>{copyPending ? 'Copiando...' : 'Copiar presupuestos del mes anterior'}</button>
          <Message state={copyState} />
        </form>
        {budgets.length === 0 ? <p className="mt-4 text-sm text-zinc-500">No hay presupuestos asignados para este mes.</p> : (
          <ul className="mt-4 divide-y divide-zinc-200 dark:divide-zinc-800">
            {displayedCategories.map((category) => {
              const budget = budgetByCategory.get(category.id);
              const usage = budget?.usage ?? 0;
              const percentage = budget && budget.limit_amount_pen > 0 ? Math.round((usage / budget.limit_amount_pen) * 100) : 0;
              return <li key={category.id} className="space-y-2 py-3 text-sm"><div className="flex items-center justify-between gap-4"><span>{category.name}{budget?.monthly_base_amount != null && <span className="ml-2 text-xs text-zinc-500">Base mensual: PEN {budget.monthly_base_amount.toFixed(2)}</span>}</span><span className="flex items-center gap-3 text-zinc-500">{budget ? `S/ ${usage.toFixed(2)} de S/ ${budget.limit_amount_pen.toFixed(2)}` : 'Sin tope'}{budget && <BudgetDialog period={period} category={category} budget={budget} />}</span></div>{budget && <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"><div className={`h-full rounded-full ${percentage > 100 ? 'bg-red-500' : percentage >= 80 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, percentage)}%` }} /></div>}</li>;
            })}
            {budgets.filter((budget) => budget.category_id === null).map((budget) => <li key={budget.id} className="space-y-2 py-3 text-sm"><div className="flex items-center justify-between gap-4"><span>{budget.name}</span><span className="flex items-center gap-3 text-zinc-500">S/ {budget.usage.toFixed(2)} de S/ {budget.limit_amount_pen.toFixed(2)}<RegistrationDialog title={`Editar ${budget.name}`} description="Actualiza el tope mensual." trigger="Editar"><ActionForm action={saveBudget}><input type="hidden" name="name" value={budget.name ?? ''} /><input type="hidden" name="period" value={period} /><label className="block text-sm">Tope mensual PEN<input name="limitAmountPen" type="number" min="0" step="0.01" required defaultValue={budget.limit_amount_pen} className={fieldClass} /></label></ActionForm></RegistrationDialog></span></div><div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, budget.limit_amount_pen > 0 ? budget.usage / budget.limit_amount_pen * 100 : 0)}%` }} /></div></li>)}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5"><CheckCircle2 className="h-5 w-5" /><div><h2 className="text-lg font-semibold">Checklist de gastos fijos · {period}</h2><p className="text-sm text-zinc-500">Marca cada recibo con el monto real y el origen del pago.</p></div></div>
          <RegistrationDialog title="Añadir gasto fijo" description={`Se añadirá desde ${currentPeriod} (mes actual de Lima), independientemente del mes consultado.`} trigger="Añadir gasto fijo">
            <ActionForm action={saveFixedExpense}>
              <label className="block text-sm">Nombre<input name="name" required maxLength={100} placeholder="Internet, luz..." className={fieldClass} /></label>
              <label className="block text-sm">Categoría<select name="categoryId" required className={selectClass}>{expenseCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
              <div className="grid gap-4 sm:grid-cols-3"><label className="text-sm">Monto estimado<input name="estimatedAmount" type="number" min="0.01" step="0.01" required placeholder="0.00" className={fieldClass} /></label><label className="text-sm">Moneda<select name="currency" className={selectClass}><option value="PEN">PEN</option><option value="USD">USD</option></select></label><label className="text-sm">Día de vencimiento<input name="dueDay" type="number" min="1" max="31" required placeholder="15" className={fieldClass} /></label></div>
            </ActionForm>
          </RegistrationDialog>
        </div>
        <Message state={toggleState} />
        {checklistItems.length === 0 ? <p className="mt-5 text-sm text-zinc-500">No hay gastos fijos para este mes.</p> : <ul className="mt-5 divide-y divide-zinc-200 dark:divide-zinc-800">
          {checklistItems.map((item) => <li key={item.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="font-medium">{item.name}{!item.activeInPeriod && ' · Inactivo este mes'}</p><p className="text-xs text-zinc-500">{item.categoryName} · {item.currency} {item.estimated_amount.toFixed(2)} · vence el día {item.due_day}</p>{item.checklist?.is_paid && <p className="text-xs text-emerald-600">Pagado: {item.checklist.actual_amount?.toFixed(2)}</p>}</div>
            <div className="flex items-center gap-3">
              <RegistrationDialog title={`Editar ${item.name}`} description="Actualiza la plantilla del gasto fijo." trigger="Editar">
                <ActionForm action={saveFixedExpense}>
                  <input type="hidden" name="id" value={item.id} />
                  <label className="block text-sm">Nombre<input name="name" required maxLength={100} defaultValue={item.name} className={fieldClass} /></label>
                  <label className="block text-sm">Categoría<select name="categoryId" required defaultValue={item.category_id} className={selectClass}>{expenseCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                  <div className="grid gap-4 sm:grid-cols-3"><label className="text-sm">Monto estimado<input name="estimatedAmount" type="number" min="0.01" step="0.01" required defaultValue={item.estimated_amount} className={fieldClass} /></label><label className="text-sm">Moneda<select name="currency" defaultValue={item.currency} className={selectClass}><option value="PEN">PEN</option><option value="USD">USD</option></select></label><label className="text-sm">Día de vencimiento<input name="dueDay" type="number" min="1" max="31" required defaultValue={item.due_day} className={fieldClass} /></label></div>
                </ActionForm>
              </RegistrationDialog>
              {period === currentPeriod && <form action={toggleAction}><input type="hidden" name="id" value={item.id} /><input type="hidden" name="isActive" value={String(item.is_active)} /><button className="text-xs font-semibold text-zinc-500">{item.is_active ? 'Desactivar desde este mes' : 'Activar desde este mes'}</button></form>}
              {item.activeInPeriod && !item.checklist?.is_paid && <PaymentDialog item={item} period={period} accounts={accounts} cards={cards} transactions={transactions} />}
              {item.checklist?.is_paid && <ActionForm action={reverseFixedExpense} submitLabel="Revertir pago"><input type="hidden" name="checklistId" value={item.checklist.id} /></ActionForm>}
            </div>
          </li>)}
        </ul>}
        {inactiveItems.length > 0 && <div className="mt-5"><h3 className="text-sm font-semibold">Gastos fijos inactivos</h3><ul className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-800">{inactiveItems.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span>{item.name}</span><form action={toggleAction}><input type="hidden" name="id" value={item.id} /><input type="hidden" name="isActive" value="false" /><button className="text-xs font-semibold text-zinc-500">Activar desde este mes</button></form></li>)}</ul></div>}
      </section>
    </div>
  );
}
