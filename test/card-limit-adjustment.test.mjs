import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const id = '11111111-1111-4111-8111-111111111111';

function harness() {
  const card = { id, user_id: 'user', credit_limit_amount: 1000, credit_limit_currency: 'PEN', current_debt_pen: 300 };
  const paths = [];
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: 'user' } }, error: null }) },
    from(table) {
      assert.equal(table, 'credit_cards');
      const filters = [];
      let update;
      return {
        update(value) { update = value; return this; },
        eq(key, value) { filters.push([key, value]); return this; },
        select() { return this; },
        async maybeSingle() {
          if (!filters.every(([key, value]) => card[key] === value)) return { data: null, error: null };
          Object.assign(card, update);
          return { data: { id: card.id }, error: null };
        },
      };
    },
  };
  const source = readFileSync(new URL('../app/(app)/cuentas/actions.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const actions = {};
  const imports = (name) => name === 'next/cache' ? { revalidatePath: (path) => paths.push(path) }
    : name === '@/lib/supabase/server' ? { createClient: async () => supabase } : require(name);
  new Function('require', 'exports', compiled)(imports, actions);
  const adjust = (values = {}) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ id, expectedLimit: '1000', expectedCurrency: 'PEN', limitAmount: '1500', ...values })) form.set(key, value);
    return actions.updateCreditCardLimit(null, form);
  };
  return { card, paths, adjust };
}

test('aumenta y recorta la línea sin modificar la deuda', async () => {
  const { card, paths, adjust } = harness();
  assert.ok((await adjust()).success);
  assert.equal(card.credit_limit_amount, 1500);
  assert.ok((await adjust({ expectedLimit: '1500', limitAmount: '250.50' })).success);
  assert.equal(card.credit_limit_amount, 250.5);
  assert.equal(card.current_debt_pen, 300);
  assert.ok(paths.includes('/dashboard'));
});

test('rechaza importes inválidos y cambios concurrentes', async () => {
  const { card, adjust } = harness();
  for (const limitAmount of ['0', '-1', '1.001', '', 'NaN']) assert.ok((await adjust({ limitAmount })).error);
  assert.ok((await adjust({ expectedLimit: '999' })).error);
  assert.ok((await adjust({ expectedCurrency: 'USD' })).error);
  assert.equal(card.credit_limit_amount, 1000);
});