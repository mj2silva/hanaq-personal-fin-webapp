ALTER TABLE public.monthly_fixed_checklist
  ADD COLUMN transaction_created_by_checklist boolean NOT NULL DEFAULT true;

CREATE UNIQUE INDEX monthly_fixed_checklist_transaction_unique
  ON public.monthly_fixed_checklist (transaction_id) WHERE transaction_id IS NOT NULL;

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
    WHERE id = p_fixed_expense_id AND user_id = v_user AND is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El gasto fijo no existe o está inactivo.'; END IF;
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

CREATE OR REPLACE FUNCTION public.reverse_fixed_expense(p_checklist_id uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_user uuid := auth.uid();
  v_entry public.monthly_fixed_checklist;
  v_template_id uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Tu sesión ha expirado.'; END IF;
  SELECT fixed_expense_id INTO v_template_id FROM public.monthly_fixed_checklist WHERE id = p_checklist_id AND user_id = v_user;
  PERFORM 1 FROM public.fixed_expenses_template WHERE id = v_template_id AND user_id = v_user FOR UPDATE;
  SELECT * INTO v_entry FROM public.monthly_fixed_checklist WHERE id = p_checklist_id AND user_id = v_user FOR UPDATE;
  IF NOT FOUND OR NOT v_entry.is_paid OR v_entry.transaction_id IS NULL THEN RAISE EXCEPTION 'El pago no existe o ya fue revertido.'; END IF;
  UPDATE public.monthly_fixed_checklist SET is_paid = false, actual_amount = NULL, paid_at = NULL, transaction_id = NULL WHERE id = v_entry.id;
  IF v_entry.transaction_created_by_checklist THEN PERFORM public.delete_transaction(v_entry.transaction_id); END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.pay_fixed_expense(uuid,text,uuid,numeric,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reverse_fixed_expense(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pay_fixed_expense(uuid,text,uuid,numeric,uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_fixed_expense(uuid) TO authenticated;