import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import * as calculations from '../lib/activity/calculations.ts';

const require = createRequire(import.meta.url);
const user = 'user-a';
const source = readFileSync(new URL('../app/(app)/mi-mes/actions.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

function harness({ rows = [], now = '2027-01-01T05:30:00Z', authenticated = true, readError = false, writeError = false } = {}) {
  const paths = [];
  const calls = [];
  const supabase = {
    auth: { getUser: async () => ({ data: { user: authenticated ? { id: user } : null }, error: null }) },
    from(table) {
      assert.equal(table, 'budgets');
      const filters = {};
      let columns = [];
      return {
        select(value) { columns = value.split(',').map((column) => column.trim()); return this; },
        eq(key, value) { filters[key] = value; return this; },
        then(resolve) {
          calls.push({ filters });
          return Promise.resolve({ data: rows.filter((row) => Object.entries(filters).every(([key, value]) => row[key] === value)).map((row) => Object.fromEntries(columns.filter((column) => column in row).map((column) => [column, row[column]]))), error: readError ? {} : null }).then(resolve);
        },
        upsert(payload, options) {
          calls.push({ payload, options });
          return { select: async () => {
            if (writeError) return { data: null, error: {} };
            const inserted = [];
            for (const row of payload) {
              if (!rows.some((existing) => existing.user_id === row.user_id && existing.period_year_month === row.period_year_month && (row.category_id === null ? existing.category_id === null && existing.name === row.name : existing.category_id === row.category_id))) {
                rows.push(row);
                inserted.push({ category_id: row.category_id });
              }
            }
            return { data: inserted, error: null };
          } };
        },
      };
    },
  };
  const imports = (name) => {
    if (name === 'next/cache') return { revalidatePath: (path) => paths.push(path) };
    if (name === '@/lib/supabase/server') return { createClient: async () => supabase };
    if (name === '@/lib/activity/calculations') return calculations;
    return require(name);
  };
  class Clock extends Date { constructor() { super(now); } }
  const actions = {};
  new Function('require', 'exports', 'Date', compiled)(imports, actions, Clock);
  return { copy: (period) => { const form = new FormData(); if (period) form.set('period', period); return actions.copyPreviousBudgets(null, form); }, save: (values) => { const form = new FormData(); for (const [key, value] of Object.entries(values)) form.set(key, value); return actions.saveBudget(null, form); }, rows, calls, paths };
}

const row = (user_id, category_id, period_year_month, limit_amount_pen, monthly_base_amount = null) => ({ user_id, category_id, period_year_month, limit_amount_pen, monthly_base_amount });

test('copia la base en PEN y conserva también la retirada de base', async () => {
  const h = harness({ rows: [row(user, 'a', '2026-12', 100, 25), row(user, 'b', '2026-12', 200, null)] });
  await h.copy();
  assert.deepEqual(h.rows.filter((item) => item.period_year_month === '2027-01'), [row(user, 'a', '2027-01', 100, 25), row(user, 'b', '2027-01', 200, null)]);
});

test('guarda base opcional en PEN y rechaza valores inválidos o presupuestos independientes', async () => {
  const h = harness();
  const fields = { categoryId: '01234567-89ab-4cde-8f01-23456789abcd', period: '2027-01', limitAmountPen: '100' };
  for (const [input, expected] of [['12.50', 12.5], ['0', 0], ['', null]]) {
    assert.ok((await h.save({ ...fields, monthlyBaseAmount: input })).success);
    assert.equal(h.calls.at(-1).payload.monthly_base_amount, expected);
  }
  const count = h.calls.length;
  for (const input of ['-1', '1.234', 'NaN', '10000000000']) assert.ok((await h.save({ ...fields, monthlyBaseAmount: input })).error);
  assert.ok((await h.save({ name: 'Viaje', period: '2027-01', limitAmountPen: '100', monthlyBaseAmount: '2' })).error);
  assert.equal(h.calls.length, count);
});

test('copia parcial, repetida y simultánea sin sobrescribir ni cruzar usuarios', async () => {
  const h = harness({ rows: [row(user, 'a', '2026-12', 100), row(user, 'b', '2026-12', 200), row(user, 'a', '2027-01', 999), row('other', 'c', '2026-12', 300)] });
  const results = await Promise.all([h.copy(), h.copy()]);
  assert.ok(results.some((result) => result.success.includes('1 presupuesto')));
  assert.ok(results.some((result) => result.success.includes('ya existen')));
  assert.equal((await h.copy()).success.includes('ya existen'), true);
  assert.deepEqual(h.rows.filter((item) => item.user_id === user && item.period_year_month === '2027-01'), [row(user, 'a', '2027-01', 999), row(user, 'b', '2027-01', 200)]);
  assert.deepEqual(h.calls[0].filters, { user_id: user, period_year_month: '2026-12' });
  assert.deepEqual(h.calls.find((call) => call.options).options, { onConflict: 'user_id,category_id,period_year_month', ignoreDuplicates: true });
  assert.ok(h.paths.includes('/mi-mes'));
});

test('usa el calendario de Lima, incluso antes de medianoche en año nuevo', async () => {
  const h = harness({ now: '2027-01-01T02:00:00Z', rows: [row(user, 'a', '2026-11', 50)] });
  assert.ok((await h.copy()).success.includes('1 presupuesto'));
  assert.ok(h.rows.some((item) => item.period_year_month === '2026-12' && item.limit_amount_pen === 50));
});

test('copia hacia el mes seleccionado, incluso al cambiar de año, y rechaza periodos inválidos', async () => {
  const h = harness({ rows: [row(user, 'a', '2027-12', 50)] });
  assert.match((await h.copy('2028-01')).success, /1 presupuesto/);
  assert.ok(h.rows.some((item) => item.period_year_month === '2028-01'));
  const calls = h.calls.length;
  assert.match((await h.copy('2028-13')).error, /periodo/);
  assert.equal(h.calls.length, calls);
});

test('copia presupuestos independientes sin sobrescribir los existentes', async () => {
  const h = harness({ rows: [
    { ...row(user, null, '2026-12', 500), name: 'Navidad' },
    { ...row(user, null, '2026-12', 200), name: 'Viaje' },
    { ...row(user, null, '2027-01', 900), name: 'Navidad' },
  ] });
  assert.match((await h.copy()).success, /1 presupuesto/);
  assert.deepEqual(h.rows.filter((item) => item.period_year_month === '2027-01').map((item) => [item.name, item.limit_amount_pen]), [['Navidad', 900], ['Viaje', 200]]);
  assert.deepEqual(h.calls.find((call) => call.options).options, { onConflict: 'user_id,name,period_year_month', ignoreDuplicates: true });
});

test('informa ausencia, sesión expirada y errores de lectura o escritura', async () => {
  assert.match((await harness().copy()).success, /No hay presupuestos/);
  const unauthenticated = harness({ authenticated: false });
  assert.match((await unauthenticated.copy()).error, /sesión/);
  assert.equal(unauthenticated.calls.length, 0);
  assert.match((await harness({ readError: true }).copy()).error, /consultar/);
  const failed = harness({ rows: [row(user, 'a', '2026-12', 10)], writeError: true });
  assert.match((await failed.copy()).error, /copiar/);
  assert.equal(failed.paths.length, 0);
});