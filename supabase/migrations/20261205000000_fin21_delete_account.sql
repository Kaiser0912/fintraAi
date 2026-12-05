-- FIN-21: "Delete my account" in Settings.
--
-- User data rows key on a text user_id with no foreign key to auth.users, so
-- deleting the auth user alone would leave them behind. This function deletes
-- everything of the signed-in user, then the auth user itself, in one
-- transaction. It only ever touches auth.uid(): no argument, nobody else's data.
-- Categories are shared (no user_id) and stay.

CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;

  -- Transactions first: their history trigger writes month/year history,
  -- which is deleted right after.
  DELETE FROM public.transactions    WHERE user_id = uid::text;
  DELETE FROM public.payees          WHERE user_id = uid::text;
  DELETE FROM public.budgets         WHERE user_id = uid::text;
  DELETE FROM public.recurring_rules WHERE user_id = uid::text;
  DELETE FROM public.month_history   WHERE user_id = uid::text;
  DELETE FROM public.year_history    WHERE user_id = uid::text;
  DELETE FROM public.user_settings   WHERE user_id = uid::text;

  -- Sessions, identities and refresh tokens cascade from auth.users.
  DELETE FROM auth.users WHERE id = uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
