ALTER TABLE public.budgets ALTER COLUMN category_id DROP NOT NULL;
ALTER TABLE public.budgets ADD COLUMN name varchar(100);
ALTER TABLE public.budgets ADD CONSTRAINT budgets_kind_check CHECK (
  (category_id IS NOT NULL AND name IS NULL) OR
  (category_id IS NULL AND name IS NOT NULL AND length(btrim(name)) > 0 AND name = btrim(name))
);
ALTER TABLE public.budgets ADD CONSTRAINT budgets_user_name_period_key UNIQUE (user_id, name, period_year_month);

ALTER TABLE public.transactions ADD COLUMN budget_id uuid REFERENCES public.budgets(id) ON DELETE RESTRICT;

CREATE FUNCTION public.validate_transaction_budget() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.budget_id IS NOT NULL AND (
    NEW.type <> 'EXPENSE' OR NEW.category_id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM public.budgets b WHERE b.id = NEW.budget_id AND b.user_id = NEW.user_id
        AND b.category_id IS NULL
        AND b.period_year_month = to_char(NEW.transaction_date AT TIME ZONE 'America/Lima', 'YYYY-MM')
    )
  ) THEN
    RAISE EXCEPTION 'El presupuesto no corresponde al gasto o al mes seleccionado.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER validate_transaction_budget BEFORE INSERT OR UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.validate_transaction_budget();

CREATE FUNCTION public.create_budgeted_transaction(p_args jsonb, p_budget_id uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_id uuid;
BEGIN
  IF p_args->>'p_type' <> 'EXPENSE' OR p_budget_id IS NULL OR p_args->>'p_category_id' IS NOT NULL THEN
    RAISE EXCEPTION 'Selecciona un gasto y un presupuesto independiente.';
  END IF;
  v_id := public.create_transaction(
    p_type := (p_args->>'p_type')::public.transaction_type,
    p_transaction_date := (p_args->>'p_transaction_date')::timestamptz,
    p_description := p_args->>'p_description', p_amount := (p_args->>'p_amount')::numeric,
    p_currency := (p_args->>'p_currency')::public.currency_code,
    p_account_id := (p_args->>'p_account_id')::uuid,
    p_credit_card_id := (p_args->>'p_credit_card_id')::uuid,
    p_installments := coalesce((p_args->>'p_installments')::integer, 1),
    p_installment_tea := coalesce((p_args->>'p_installment_tea')::numeric, 0),
    p_installment_start_period := p_args->>'p_installment_start_period',
    p_installment_principal := (p_args->>'p_installment_principal')::numeric,
    p_installment_interest := (p_args->>'p_installment_interest')::numeric,
    p_splits := coalesce(p_args->'p_splits', '[]'::jsonb)
  );
  UPDATE public.transactions SET budget_id = p_budget_id WHERE id = v_id AND user_id = auth.uid();
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_budgeted_transaction(jsonb, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_budgeted_transaction(jsonb, uuid) TO authenticated, service_role;