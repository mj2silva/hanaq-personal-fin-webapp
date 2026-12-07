-- Run after migrations as a privileged database user inside a transaction, then ROLLBACK.
DO $$
DECLARE
  u uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  f uuid := gen_random_uuid();
  tx uuid;
  current_month text := to_char(now() AT TIME ZONE 'America/Lima', 'YYYY-MM');
  previous_month text := to_char((now() AT TIME ZONE 'America/Lima') - interval '1 month', 'YYYY-MM');
  rejected boolean := false;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (u, u || '@example.test'), (other_user, other_user || '@example.test');
  PERFORM set_config('request.jwt.claim.sub', u::text, true);
  INSERT INTO public.categories (id, user_id, name, type) VALUES (c, u, 'Servicios', 'EXPENSE');
  INSERT INTO public.accounts (id, user_id, name, type, currency, initial_balance, current_balance) VALUES (a, u, 'Cuenta', 'BANK_ACCOUNT', 'PEN', 1000, 1000);
  INSERT INTO public.fixed_expenses_template (id, user_id, name, category_id, estimated_amount, currency, due_day)
    VALUES (f, u, 'Luz', c, 50, 'PEN', 1);
  IF NOT EXISTS (SELECT 1 FROM public.fixed_expense_status_history WHERE fixed_expense_id = f AND period_year_month = current_month AND is_active) THEN
    RAISE EXCEPTION 'No se registró el alta';
  END IF;
  BEGIN PERFORM public.pay_fixed_expense(f, previous_month, p_amount := 50, p_account_id := a); EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se aceptó un pago anterior al alta'; END IF;
  UPDATE public.fixed_expense_status_history SET period_year_month = previous_month WHERE fixed_expense_id = f;
  UPDATE public.fixed_expenses_template SET is_active = false WHERE id = f;
  IF NOT EXISTS (SELECT 1 FROM public.fixed_expense_status_history WHERE fixed_expense_id = f AND period_year_month = previous_month AND is_active)
    OR NOT EXISTS (SELECT 1 FROM public.fixed_expense_status_history WHERE fixed_expense_id = f AND period_year_month = current_month AND NOT is_active) THEN
    RAISE EXCEPTION 'La baja alteró el pasado o no se registró';
  END IF;
  tx := public.pay_fixed_expense(f, previous_month, p_amount := 50, p_account_id := a);
  IF NOT EXISTS (SELECT 1 FROM public.monthly_fixed_checklist WHERE fixed_expense_id = f AND period_year_month = previous_month AND transaction_id = tx AND is_paid) THEN
    RAISE EXCEPTION 'No se pudo pagar el mes anterior';
  END IF;
  rejected := false;
  BEGIN PERFORM public.pay_fixed_expense(f, current_month, p_amount := 50, p_account_id := a); EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se aceptó un pago en el mes de baja'; END IF;
  UPDATE public.fixed_expenses_template SET is_active = true WHERE id = f;
  IF (SELECT count(*) FROM public.fixed_expense_status_history WHERE fixed_expense_id = f AND period_year_month = current_month AND is_active) <> 1 THEN
    RAISE EXCEPTION 'La reactivación del mismo mes no reemplazó el estado';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', other_user::text, true);
  rejected := false;
  BEGIN PERFORM public.pay_fixed_expense(f, current_month, p_amount := 50, p_account_id := a); EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se aceptó un gasto ajeno'; END IF;
END;
$$;