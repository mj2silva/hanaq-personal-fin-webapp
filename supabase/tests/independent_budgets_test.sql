BEGIN;

INSERT INTO auth.users (id) VALUES ('a3333333-3333-4333-a333-333333333333');
SELECT set_config('request.jwt.claim.sub', 'a3333333-3333-4333-a333-333333333333', true);
INSERT INTO public.accounts (id, user_id, name, type, currency, current_balance)
VALUES ('b3333333-3333-4333-a333-333333333333', 'a3333333-3333-4333-a333-333333333333', 'Cuenta prueba', 'BANK_ACCOUNT', 'PEN', 1000);
INSERT INTO public.budgets (id, user_id, name, period_year_month, limit_amount_pen)
VALUES ('c3333333-3333-4333-a333-333333333333', 'a3333333-3333-4333-a333-333333333333', 'Navidad', '2026-12', 500);

DO $test$
DECLARE
  args jsonb := '{"p_type":"EXPENSE","p_description":"Compra prueba","p_transaction_date":"2026-12-10T12:00:00-05:00","p_amount":100,"p_currency":"PEN","p_account_id":"b3333333-3333-4333-a333-333333333333"}';
  transaction_id uuid;
  rejected boolean := false;
BEGIN
  transaction_id := public.create_budgeted_transaction(args, 'c3333333-3333-4333-a333-333333333333');
  IF NOT EXISTS (SELECT 1 FROM public.transactions WHERE id = transaction_id AND budget_id = 'c3333333-3333-4333-a333-333333333333') THEN
    RAISE EXCEPTION 'No se asignó el presupuesto';
  END IF;
  IF (SELECT current_balance FROM public.accounts WHERE id = 'b3333333-3333-4333-a333-333333333333') <> 900 THEN
    RAISE EXCEPTION 'Saldo incorrecto tras registrar el gasto';
  END IF;
  BEGIN
    PERFORM public.create_budgeted_transaction(jsonb_set(args, '{p_transaction_date}', '"2027-01-10T12:00:00-05:00"'), 'c3333333-3333-4333-a333-333333333333');
  EXCEPTION WHEN raise_exception THEN
    rejected := true;
  END;
  IF NOT rejected OR (SELECT current_balance FROM public.accounts WHERE id = 'b3333333-3333-4333-a333-333333333333') <> 900 OR (SELECT count(*) FROM public.transactions WHERE user_id = 'a3333333-3333-4333-a333-333333333333') <> 1 THEN
    RAISE EXCEPTION 'La operación inválida no se revirtió';
  END IF;
  BEGIN
    INSERT INTO public.budgets (user_id, name, period_year_month, limit_amount_pen) VALUES ('a3333333-3333-4333-a333-333333333333', ' ', '2026-12', 100);
    RAISE EXCEPTION 'Se aceptó un nombre vacío';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.budgets (user_id, name, period_year_month, limit_amount_pen) VALUES ('a3333333-3333-4333-a333-333333333333', 'Navidad', '2026-12', 100);
    RAISE EXCEPTION 'Se aceptó un presupuesto duplicado';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END;
$test$;

ROLLBACK;