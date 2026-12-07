'use client';

import { useActionState, useRef } from 'react';
import { updateCreditCardLimit, type AccountsActionState } from '@/app/(app)/cuentas/actions';
import type { Tables } from '@/types/database.types';

const initialState: AccountsActionState = {};

export function EditCardLimitDialog({ card }: { card: Tables<'credit_cards'> }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(updateCreditCardLimit, initialState);

  return <>
    <button type="button" onClick={() => dialogRef.current?.showModal()} className="text-xs font-semibold text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">Ajustar línea</button>
    <dialog ref={dialogRef} className="fixed inset-0 m-auto w-[min(92vw,28rem)] rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/45 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <form action={action} className="p-6">
        <input type="hidden" name="id" value={card.id} />
        <input type="hidden" name="expectedLimit" value={card.credit_limit_amount} />
        <input type="hidden" name="expectedCurrency" value={card.credit_limit_currency} />
        <div className="flex items-start justify-between gap-4"><div><h3 className="text-lg font-semibold">Ajustar línea de crédito</h3><p className="text-sm text-zinc-500">Línea actual: {card.credit_limit_amount} {card.credit_limit_currency}. Ingresa el nuevo monto total, no la diferencia.</p></div><button type="button" onClick={() => dialogRef.current?.close()} aria-label="Cerrar" className="text-xl text-zinc-500">×</button></div>
        <label className="mt-4 block text-sm">Nueva línea ({card.credit_limit_currency})<input name="limitAmount" required type="number" min="0.01" max="9999999999.99" step="0.01" defaultValue={card.credit_limit_amount || ''} className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100" /></label>
        <p className="mt-2 text-xs text-zinc-500">No se permite cero: el sistema lo interpreta como ausencia de límite.</p>
        {state.error && <p className="mt-4 text-sm text-red-600" role="alert">{state.error}</p>}{state.success && <p className="mt-4 text-sm text-emerald-600" role="status">{state.success}</p>}
        <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => dialogRef.current?.close()} className="rounded-lg px-4 py-2 text-sm font-semibold text-zinc-600">Cancelar</button><button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900">{pending ? 'Guardando...' : 'Guardar línea'}</button></div>
      </form>
    </dialog>
  </>;
}