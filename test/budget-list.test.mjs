import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetedCategories } from '../lib/month/calculations.ts';

test('solo muestra categorías con presupuesto, incluso si fueron desactivadas', () => {
  const categories = [
    { id: 'a', is_active: true },
    { id: 'b', is_active: false },
    { id: 'c', is_active: true },
  ];
  assert.deepEqual(budgetedCategories(categories, [{ category_id: 'a' }, { category_id: 'b' }]), categories.slice(0, 2));
  assert.deepEqual(budgetedCategories(categories, []), []);
});