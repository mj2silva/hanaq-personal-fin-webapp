-- Run after the migration inside a transaction, then ROLLBACK.
DO $$
DECLARE
  u uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  f uuid := gen_random_uuid();
  f2 uuid := gen_random_uuid();
  card uuid := gen_random_uuid();
  usd_fixed uuid := gen_random_uuid();
  tx uuid;
  entry uuid;
  rejected boolean;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (u, u || '@example.test'), (other_user, other_user || '@example.test');
  PERFORM set_config('request.jwt.claim.sub', u::text, true);
  INSERT INTO public.categories (id, user_id, name, type) VALUES (c, u, 'Servicios', 'EXPENSE');
  INSERT INTO public.accounts (id, user_id, name, type, currency, initial_balance, current_balance) VALUES (a, u, 'Cuenta', 'BANK_ACCOUNT', 'PEN', 1000, 1000);
  INSERT INTO public.fixed_expenses_template (id, user_id, name, category_id, estimated_amount, currency, due_day)
    VALUES (f, u, 'Luz', c, 50, 'PEN', 1), (f2, u, 'Agua', c, 50, 'PEN', 1), (usd_fixed, u, 'Servicio USD', c, 30, 'USD', 1);
  UPDATE public.fixed_expense_status_history SET period_year_month = '2024-01' WHERE fixed_expense_id IN (f, f2, usd_fixed);
  INSERT INTO public.credit_cards (id, user_id, name, credit_limit_currency, credit_limit_amount, closing_day, payment_due_day)
    VALUES (card, u, 'Tarjeta', 'USD', 1000, 15, 25);

  tx := public.pay_fixed_expense(usd_fixed, '2024-01', p_amount := 30, p_credit_card_id := card);
  IF NOT EXISTS (SELECT 1 FROM public.transactions WHERE id = tx AND currency = 'USD' AND amount = 30) THEN RAISE EXCEPTION 'La moneda de la tarjeta es incorrecta'; END IF;
  SELECT id INTO entry FROM public.monthly_fixed_checklist WHERE fixed_expense_id = usd_fixed AND period_year_month = '2024-01';
  PERFORM public.reverse_fixed_expense(entry);

  tx := public.pay_fixed_expense(f, '2024-01', p_amount := 40, p_account_id := a);
  IF (SELECT current_balance FROM public.accounts WHERE id = a) <> 960 THEN RAISE EXCEPTION 'No se descontó el saldo'; END IF;
  SELECT id INTO entry FROM public.monthly_fixed_checklist WHERE fixed_expense_id = f AND period_year_month = '2024-01';
  rejected := false;
  BEGIN PERFORM public.pay_fixed_expense(f, '2024-01', p_amount := 40, p_account_id := a); EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected OR (SELECT current_balance FROM public.accounts WHERE id = a) <> 960 THEN RAISE EXCEPTION 'Pago duplicado'; END IF;
  PERFORM public.reverse_fixed_expense(entry);
  IF EXISTS (SELECT 1 FROM public.transactions WHERE id = tx) OR (SELECT current_balance FROM public.accounts WHERE id = a) <> 1000 THEN RAISE EXCEPTION 'Reversión de gasto creado falló'; END IF;

  tx := public.create_transaction(p_type := 'EXPENSE', p_transaction_date := '2024-02-05 12:00 America/Lima', p_description := 'Recibo', p_amount := 35, p_currency := 'PEN', p_category_id := c, p_account_id := a);
  PERFORM public.pay_fixed_expense(f, '2024-02', p_transaction_id := tx);
  SELECT id INTO entry FROM public.monthly_fixed_checklist WHERE fixed_expense_id = f AND period_year_month = '2024-02';
  rejected := false;
  BEGIN PERFORM public.pay_fixed_expense(f2, '2024-02', p_transaction_id := tx); EXCEPTION WHEN unique_violation THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se vinculó el mismo movimiento dos veces'; END IF;
  PERFORM public.reverse_fixed_expense(entry);
  IF NOT EXISTS (SELECT 1 FROM public.transactions WHERE id = tx) OR (SELECT current_balance FROM public.accounts WHERE id = a) <> 965 THEN RAISE EXCEPTION 'Se eliminó el gasto vinculado'; END IF;
  rejected := false;
  BEGIN PERFORM public.pay_fixed_expense(f, '2024-03', p_transaction_id := tx); EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se aceptó un movimiento de otro mes'; END IF;
  PERFORM set_config('request.jwt.claim.sub', other_user::text, true);
  rejected := false;
  BEGIN PERFORM public.pay_fixed_expense(f, '2024-02', p_transaction_id := tx); EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se aceptó un gasto de otro usuario'; END IF;
END;
$$;