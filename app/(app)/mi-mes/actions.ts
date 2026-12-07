'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

export interface MonthActionState {
  error?: string | null;
  success?: string | null;
  token?: string | null;
}

const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'El periodo no es válido.');
const amountSchema = z.coerce.number().finite().nonnegative('El monto no puede ser negativo.');

async function authenticatedClient() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
  return { supabase, user };
}

function value(formData: FormData, name: string) {
  const raw = formData.get(name);
  return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined;
}

function failure(error: unknown): MonthActionState {
  if (error instanceof z.ZodError) return { error: error.issues[0]?.message ?? 'Revisa los datos ingresados.' };
  return { error: error instanceof Error ? error.message : 'No se pudo completar la operación.' };
}

function revalidateMonth() {
  revalidatePath('/mi-mes');
  revalidatePath('/actividad');
  revalidatePath('/cuentas');
  revalidatePath('/dashboard');
  revalidatePath('/historial');
}

export async function copyPreviousBudgets(_state: MonthActionState | null, formData: FormData): Promise<MonthActionState> {
  try {
    const { supabase, user } = await authenticatedClient();
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    const current = `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}`;
    const period = periodSchema.parse(value(formData, 'period') ?? current);
    const [year, month] = period.split('-').map(Number);
    const previousPeriod = `${month === 1 ? year - 1 : year}-${String(month === 1 ? 12 : month - 1).padStart(2, '0')}`;
    const { data: previous, error: readError } = await supabase.from('budgets')
      .select('category_id, name, limit_amount_pen, monthly_base_amount')
      .eq('user_id', user.id)
      .eq('period_year_month', previousPeriod);
    if (readError) throw new Error('No se pudieron consultar los presupuestos anteriores.');
    if (!previous?.length) return { success: 'No hay presupuestos en el mes anterior.' };

    const categoryBudgets = previous.filter((budget) => budget.category_id !== null);
    const independentBudgets = previous.filter((budget) => budget.category_id === null);
    let categoryCount = 0;
    if (categoryBudgets.length) {
      const { data, error } = await supabase.from('budgets').upsert(
        categoryBudgets.map((budget) => ({ ...budget, user_id: user.id, period_year_month: period })),
        { onConflict: 'user_id,category_id,period_year_month', ignoreDuplicates: true }
      ).select('category_id');
      if (error) throw new Error('No se pudieron copiar los presupuestos.');
      categoryCount = data?.length ?? 0;
    }
    let independentCount = 0;
    if (independentBudgets.length) {
      const { data, error } = await supabase.from('budgets').upsert(
        independentBudgets.map((budget) => ({ ...budget, user_id: user.id, period_year_month: period })),
        { onConflict: 'user_id,name,period_year_month', ignoreDuplicates: true }
      ).select('id');
      if (error) throw new Error('No se pudieron copiar los presupuestos independientes.');
      independentCount = data?.length ?? 0;
    }
    revalidateMonth();
    const count = categoryCount + independentCount;
    return { success: count ? `Se copiaron ${count} presupuesto(s). Los existentes no se modificaron.` : 'No se copiaron presupuestos: ya existen para este mes.', token: crypto.randomUUID() };
  } catch (error) {
    return failure(error);
  }
}

export async function saveBudget(
  _state: MonthActionState | null,
  formData: FormData
): Promise<MonthActionState> {
  try {
    const categoryId = z.string().uuid().optional().parse(value(formData, 'categoryId'));
    const name = z.string().trim().min(1).max(100).optional().parse(value(formData, 'name'));
    if (!!categoryId === !!name) throw new Error('Selecciona una categoría o indica un nombre.');
    const period = periodSchema.parse(value(formData, 'period'));
    const limit = amountSchema.parse(value(formData, 'limitAmountPen'));
    const rawBase = value(formData, 'monthlyBaseAmount');
    if (!categoryId && rawBase !== undefined) throw new Error('La base mensual solo se aplica a presupuestos por categoría.');
    const base = rawBase === undefined ? null : z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/, 'La base mensual debe ser un monto válido en PEN con hasta dos decimales.').transform(Number).parse(rawBase);
    const { supabase, user } = await authenticatedClient();
    const { error } = await supabase.from('budgets').upsert(
      {
        user_id: user.id,
        category_id: categoryId ?? null,
        name: name ?? null,
        period_year_month: period,
        limit_amount_pen: limit,
        monthly_base_amount: base,
      },
      { onConflict: categoryId ? 'user_id,category_id,period_year_month' : 'user_id,name,period_year_month' }
    );
    if (error) throw new Error('No se pudo guardar el presupuesto.');
    revalidateMonth();
    return { success: 'Presupuesto guardado.', token: crypto.randomUUID() };
  } catch (error) {
    return failure(error);
  }
}

export async function saveFixedExpense(
  _state: MonthActionState | null,
  formData: FormData
): Promise<MonthActionState> {
  try {
    const input = {
      id: value(formData, 'id'),
      name: z.string().trim().min(1).max(100).parse(value(formData, 'name')),
      category_id: z.string().uuid().parse(value(formData, 'categoryId')),
      estimated_amount: z.coerce.number().positive().finite().parse(value(formData, 'estimatedAmount')),
      currency: z.enum(['PEN', 'USD']).parse(value(formData, 'currency')),
      due_day: z.coerce.number().int().min(1).max(31).parse(value(formData, 'dueDay')),
    };
    const { supabase, user } = await authenticatedClient();
    const query = input.id
      ? supabase.from('fixed_expenses_template').update({
          name: input.name,
          category_id: input.category_id,
          estimated_amount: input.estimated_amount,
          currency: input.currency,
          due_day: input.due_day,
        }).eq('id', input.id).eq('user_id', user.id)
      : supabase.from('fixed_expenses_template').insert({ ...input, user_id: user.id });
    const { error } = await query;
    if (error) throw new Error('No se pudo guardar el gasto fijo.');
    revalidateMonth();
    return { success: 'Gasto fijo guardado.', token: crypto.randomUUID() };
  } catch (error) {
    return failure(error);
  }
}

export async function toggleFixedExpense(
  _state: MonthActionState | null,
  formData: FormData
): Promise<MonthActionState> {
  try {
    const id = z.string().uuid().parse(value(formData, 'id'));
    const active = z.enum(['true', 'false']).transform((raw) => raw === 'true').parse(value(formData, 'isActive'));
    const { supabase, user } = await authenticatedClient();
    const { data, error } = await supabase.from('fixed_expenses_template')
      .update({ is_active: !active })
      .eq('id', id)
      .eq('user_id', user.id)
      .eq('is_active', active)
      .select('id').maybeSingle();
    if (error || !data) throw new Error('No se pudo actualizar el gasto fijo. Actualiza la página e inténtalo de nuevo.');
    revalidateMonth();
    return { success: 'Gasto fijo actualizado.', token: crypto.randomUUID() };
  } catch (error) {
    return failure(error);
  }
}

export async function payFixedExpense(
  _state: MonthActionState | null,
  formData: FormData
): Promise<MonthActionState> {
  try {
    const fixedExpenseId = z.string().uuid().parse(value(formData, 'fixedExpenseId'));
    const period = periodSchema.parse(value(formData, 'period'));
    const transactionId = z.string().uuid().optional().parse(value(formData, 'transactionId'));
    const actualAmount = transactionId ? undefined : z.coerce.number().positive().finite().parse(value(formData, 'actualAmount'));
    const accountId = z.string().uuid().optional().parse(value(formData, 'accountId'));
    const creditCardId = z.string().uuid().optional().parse(value(formData, 'creditCardId'));
    if (!transactionId && (accountId ? 1 : 0) + (creditCardId ? 1 : 0) !== 1) {
      throw new Error('Selecciona una cuenta o una tarjeta de origen.');
    }
    const { supabase } = await authenticatedClient();
    const { error } = await supabase.rpc('pay_fixed_expense', {
      p_fixed_expense_id: fixedExpenseId, p_period: period, p_transaction_id: transactionId ?? null,
      p_amount: actualAmount ?? null, p_account_id: accountId ?? null, p_credit_card_id: creditCardId ?? null,
    });
    if (error) throw new Error(error.message);
    revalidateMonth();
    return { success: 'Gasto fijo pagado y movimiento registrado.', token: crypto.randomUUID() };
  } catch (error) {
    return failure(error);
  }
}

export async function reverseFixedExpense(
  _state: MonthActionState | null,
  formData: FormData
): Promise<MonthActionState> {
  try {
    const checklistId = z.string().uuid().parse(value(formData, 'checklistId'));
    const { supabase } = await authenticatedClient();
    const { error } = await supabase.rpc('reverse_fixed_expense', { p_checklist_id: checklistId });
    if (error) throw new Error(error.message);
    revalidateMonth();
    return { success: 'Pago revertido. Los movimientos vinculados se conservan.', token: crypto.randomUUID() };
  } catch (error) {
    return failure(error);
  }
}
