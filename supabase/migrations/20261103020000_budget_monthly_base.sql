ALTER TABLE public.budgets
  ADD COLUMN monthly_base_amount numeric(12,2),
  ADD CONSTRAINT budgets_monthly_base_amount_check CHECK (
    monthly_base_amount IS NULL OR (category_id IS NOT NULL AND monthly_base_amount >= 0 AND monthly_base_amount <> 'NaN'::numeric)
  );

COMMENT ON COLUMN public.budgets.monthly_base_amount IS
  'Base mensual en PEN; el presupuesto de categoría más reciente rige desde su periodo, incluso cuando la base es NULL.';