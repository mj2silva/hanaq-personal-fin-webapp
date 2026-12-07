import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('el diálogo de operaciones del dashboard recibe presupuestos independientes de todos los meses', async () => {
  const page = await readFile(new URL('../app/(app)/dashboard/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /supabase\.from\('budgets'\)\.select\('\*'\)\.eq\('user_id', user\.id\)/);
  assert.match(page, /operationData=\{\{[\s\S]*?budgets:\s*\(budgets\s*\?\?\s*\[\]\)\.filter\(\(budget\)\s*=>\s*budget\.category_id\s*===\s*null\)/);
});