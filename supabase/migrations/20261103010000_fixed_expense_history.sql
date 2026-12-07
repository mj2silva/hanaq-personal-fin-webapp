CREATE TABLE public.fixed_expense_status_history (
  fixed_expense_id uuid NOT NULL REFERENCES public.fixed_expenses_template(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  period_year_month text NOT NULL CHECK (period_year_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  is_active boolean NOT NULL,
  PRIMARY KEY (fixed_expense_id, period_year_month)
);

ALTER TABLE public.fixed_expense_status_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixed_expense_status_history_select ON public.fixed_expense_status_history
  FOR SELECT TO authenticated USING (user_id = auth.uid());
GRANT SELECT ON public.fixed_expense_status_history TO authenticated;

-- Legacy records have no activation history; preserve their previous global state.
INSERT INTO public.fixed_expense_status_history (fixed_expense_id, user_id, period_year_month, is_active)
SELECT id, user_id, '0000-01', is_active FROM public.fixed_expenses_template;

CREATE FUNCTION public.record_fixed_expense_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    INSERT INTO public.fixed_expense_status_history (fixed_expense_id, user_id, period_year_month, is_active)
    VALUES (NEW.id, NEW.user_id, to_char(now() AT TIME ZONE 'America/Lima', 'YYYY-MM'), NEW.is_active)
    ON CONFLICT (fixed_expense_id, period_year_month) DO UPDATE SET is_active = EXCLUDED.is_active;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fixed_expense_status_record
AFTER INSERT OR UPDATE OF is_active ON public.fixed_expenses_template
FOR EACH ROW EXECUTE FUNCTION public.record_fixed_expense_status();

CREATE OR REPLACE FUNCTION public.pay_fixed_expense(
  p_fixed_expense_id uuid, p_period text, p_transaction_id uuid DEFAULT NULL,
  p_amount numeric DEFAULT NULL, p_account_id uuid DEFAULT NULL, p_credit_card_id uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_user uuid := auth.uid();
  v_template public.fixed_expenses_template;
  v_existing public.monthly_fixed_checklist;
  v_tx public.transactions;
  v_id uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Tu sesión ha expirado.'; END IF;
  IF p_period IS NULL OR p_period !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'Periodo inválido.'; END IF;
  SELECT * INTO v_template FROM public.fixed_expenses_template
    WHERE id = p_fixed_expense_id AND user_id = v_user FOR UPDATE;
  IF NOT FOUND OR NOT COALESCE((SELECT is_active FROM public.fixed_expense_status_history
    WHERE fixed_expense_id = p_fixed_expense_id AND user_id = v_user AND period_year_month <= p_period
    ORDER BY period_year_month DESC LIMIT 1), false) THEN
    RAISE EXCEPTION 'El gasto fijo no existe o está inactivo en ese mes.';
  END IF;
  SELECT * INTO v_existing FROM public.monthly_fixed_checklist
    WHERE fixed_expense_id = p_fixed_expense_id AND period_year_month = p_period AND user_id = v_user FOR UPDATE;
  IF v_existing.is_paid THEN RAISE EXCEPTION 'Este gasto fijo ya fue marcado como pagado.'; END IF;
  IF p_transaction_id IS NOT NULL THEN
    SELECT * INTO v_tx FROM public.transactions WHERE id = p_transaction_id AND user_id = v_user FOR UPDATE;
    IF NOT FOUND OR v_tx.type <> 'EXPENSE' OR v_tx.is_installment OR v_tx.currency <> v_template.currency
       OR to_char(v_tx.transaction_date AT TIME ZONE 'America/Lima', 'YYYY-MM') <> p_period THEN
      RAISE EXCEPTION 'El movimiento debe ser un gasto propio del mes y moneda correspondientes, sin cuotas.';
    END IF;
    v_id := v_tx.id;
    p_amount := v_tx.amount;
  ELSE
    IF p_amount IS NULL OR p_amount <= 0 OR (p_account_id IS NULL) = (p_credit_card_id IS NULL) THEN
      RAISE EXCEPTION 'Indica un monto válido y una cuenta o tarjeta.';
    END IF;
    IF p_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounts WHERE id = p_account_id AND user_id = v_user AND currency = v_template.currency AND is_active) THEN
      RAISE EXCEPTION 'La cuenta debe tener la misma moneda del gasto fijo.';
    END IF;
    v_id := public.create_transaction(p_type := 'EXPENSE', p_transaction_date := (p_period || '-01 12:00:00 America/Lima')::timestamptz,
      p_description := v_template.name, p_amount := p_amount, p_currency := v_template.currency,
      p_category_id := v_template.category_id, p_account_id := p_account_id, p_credit_card_id := p_credit_card_id);
  END IF;
  INSERT INTO public.monthly_fixed_checklist (user_id, fixed_expense_id, period_year_month, estimated_amount, actual_amount, is_paid, paid_at, transaction_id, transaction_created_by_checklist)
    VALUES (v_user, p_fixed_expense_id, p_period, v_template.estimated_amount, p_amount, true, now(), v_id, p_transaction_id IS NULL)
    ON CONFLICT (fixed_expense_id, period_year_month) DO UPDATE SET
      actual_amount = EXCLUDED.actual_amount, is_paid = true, paid_at = EXCLUDED.paid_at,
      transaction_id = EXCLUDED.transaction_id, transaction_created_by_checklist = EXCLUDED.transaction_created_by_checklist;
  RETURN v_id;
END;
$$;