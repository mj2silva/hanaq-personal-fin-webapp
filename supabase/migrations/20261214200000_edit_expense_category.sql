CREATE OR REPLACE FUNCTION public.edit_transaction_with_category(
    p_transaction_id uuid,
    p_changes jsonb,
    p_update_category boolean,
    p_category_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
AS $function$
DECLARE
    v_user uuid := auth.uid();
    v_tx public.transactions;
    v_result jsonb;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Tu sesión ha expirado. Inicia sesión nuevamente.';
    END IF;

    IF p_update_category THEN
        SELECT * INTO v_tx
        FROM public.transactions
        WHERE id = p_transaction_id AND user_id = v_user
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'El movimiento no existe.';
        END IF;
        IF v_tx.type <> 'EXPENSE' OR v_tx.budget_id IS NOT NULL THEN
            RAISE EXCEPTION 'Solo se puede cambiar la categoría de gastos que no estén asignados a un presupuesto independiente.';
        END IF;

        IF p_category_id IS NOT NULL AND NOT EXISTS (
            SELECT 1
            FROM public.categories
            WHERE id = p_category_id
              AND user_id = v_user
              AND type = 'EXPENSE'
              AND is_active
        ) THEN
            RAISE EXCEPTION 'La categoría seleccionada no es válida o está inactiva.';
        END IF;
    END IF;

    v_result := public.edit_transaction(p_transaction_id, p_changes);

    IF p_update_category THEN
        UPDATE public.transactions
        SET category_id = p_category_id
        WHERE id = p_transaction_id AND user_id = v_user;
    END IF;

    RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.edit_transaction_with_category(uuid, jsonb, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.edit_transaction_with_category(uuid, jsonb, boolean, uuid) TO authenticated, service_role;
