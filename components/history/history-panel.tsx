import type { HistoryCategory, HistoryMonth, HistoryYear } from '@/lib/history/calculations';
import type { HistorySource } from '@/lib/history/filter';
import type { Tables } from '@/types/database.types';

function money(value: number) {
  return `S/ ${value.toFixed(2)}`;
}

type HistoryView = 'unificado' | 'categoria' | 'presupuesto';

function Summary({ title, data, categories, view }: { title: string; data: HistoryMonth | HistoryYear; categories: Tables<'categories'>[]; view: HistoryView }) {
  const categoryName = (item: HistoryCategory) => {
    if (item.budgetName !== undefined) return item.budgetName;
    if (!item.categoryId) return 'Sin categoría';
    const category = categories.find((entry) => entry.id === item.categoryId);
    return category ? `${category.name}${category.is_active ? '' : ' (inactiva)'}` : 'Categoría no disponible';
  };
  const rows = data.categories.filter((item) => view === 'unificado' || (view === 'categoria' ? item.budgetName === undefined : item.budgetName !== undefined || item.budget > 0));
  return <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
    <h2 className="text-lg font-semibold">{title}</h2>
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {[['Ingresos', data.income], ['Gastos', data.expenses], ['Balance', data.net]].map(([label, amount]) => <div key={label} className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800"><dt className="text-sm text-zinc-500">{label}</dt><dd className="font-semibold">{money(Number(amount))}</dd></div>)}
    </dl>
    <h3 className="font-medium">Presupuesto y consumo</h3>
    {rows.length === 0 ? <p className="text-sm text-zinc-500">No hay datos para esta vista en el periodo.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-zinc-200 dark:border-zinc-700"><th className="py-2 pr-4">Categoría o presupuesto</th><th className="px-2">Presupuesto</th><th className="px-2">Consumo</th></tr></thead><tbody>{rows.map((category) => <tr key={category.budgetName !== undefined ? `budget:${category.budgetName}` : `category:${category.categoryId ?? ''}`} className="border-b border-zinc-100 dark:border-zinc-800"><th scope="row" className="py-2 pr-4 font-normal">{categoryName(category)}</th><td className="px-2 whitespace-nowrap">{money(category.budget)}</td><td className="px-2 whitespace-nowrap">{money(category.usage)}</td></tr>)}</tbody></table></div>}
    {data.income === 0 && data.expenses === 0 && data.categories.length === 0 && <p className="text-sm text-zinc-500">No hay movimientos ni presupuestos para este periodo.</p>}
  </section>;
}

export function HistoryPanel({ period, current, through, month, year, categories, error, view, accounts, cards, source }: { period: string; current: string; through: string; month: HistoryMonth | null; year: HistoryYear | null; categories: Tables<'categories'>[]; error: string | null; view: HistoryView; accounts: Tables<'accounts'>[]; cards: Tables<'credit_cards'>[]; source: HistorySource | null }) {
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold">Historial</h1><p className="mt-1 text-sm text-zinc-500">Consulta tus resultados mensuales y anuales en soles.</p></div>
    <form action="/historial" className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="mb-4 font-semibold">Filtros</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
        <label className="text-sm font-medium">Mes a consultar<input type="month" name="mes" min="0001-01" max={current} defaultValue={period} required className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" /></label>
        <label className="text-sm font-medium">Vista<select name="vista" defaultValue={view} className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"><option value="unificado">Unificada</option><option value="categoria">Por categoría</option><option value="presupuesto">Por presupuesto</option></select></label>
        <label className="text-sm font-medium">Cuenta o tarjeta<select name="origen" defaultValue={source ? `${source.kind}:${source.id}` : ''} className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"><option value="">Todas</option><optgroup label="Cuentas">{accounts.map((item) => <option key={item.id} value={`account:${item.id}`}>{item.name}{item.is_active ? '' : ' (inactiva)'}</option>)}</optgroup><optgroup label="Tarjetas">{cards.map((item) => <option key={item.id} value={`card:${item.id}`}>{item.name}{item.is_active ? '' : ' (inactiva)'}</option>)}</optgroup></select></label>
        <button className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">Consultar</button>
      </div>
    </form>
    {source && <p className="text-sm text-zinc-500">Los movimientos y cuotas corresponden a la cuenta o tarjeta seleccionada. Los presupuestos son globales; los pagos fijos sin movimiento asociado no se incluyen en el filtro.</p>}
    <p className="text-sm text-zinc-500">Son cálculos actuales sobre los registros existentes, no cierres inmutables. Se usa la última tasa disponible; cambios en la tasa, las plantillas o las transacciones pueden modificar el historial. Los pagos fijos se atribuyen al periodo de su checklist.</p>
    {error && <p role="alert" className="rounded-xl border border-red-300 p-4 text-sm text-red-700 dark:text-red-400">{error}</p>}
    {month && <Summary title={`Mes ${period}`} data={month} categories={categories} view={view} />}
    {year && <Summary title={`Acumulado ${through.slice(0, 4)} · enero a ${through}`} data={year} categories={categories} view={view} />}
  </div>;
}