-- Phase A hardening (000005): lock SECURITY DEFINER RPCs to service_role only.
-- NOT applied in this repo step — file created on disk for the owner to apply
-- after 20260501000004_phase_a.sql, in the same Supabase SQL Editor session.
-- Reason: on Supabase, default privileges grant EXECUTE to anon/authenticated
-- directly, so REVOKE FROM PUBLIC alone is not sufficient.

-- 1) commit_order_stock(uuid): was created in 000003 with `security definer`
--    and `set search_path = public` but no explicit revoke/grant.
REVOKE ALL ON FUNCTION public.commit_order_stock(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.commit_order_stock(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.commit_order_stock(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.commit_order_stock(uuid) TO service_role;

-- 2) consume_coupon(uuid, uuid, uuid, numeric): created in 000004 with
--    `REVOKE ... FROM public` only. Re-assert with explicit anon/authenticated
--    revokes so the intent survives Supabase default-privilege grants.
REVOKE ALL ON FUNCTION public.consume_coupon(uuid, uuid, uuid, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consume_coupon(uuid, uuid, uuid, numeric) FROM anon;
REVOKE ALL ON FUNCTION public.consume_coupon(uuid, uuid, uuid, numeric) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.consume_coupon(uuid, uuid, uuid, numeric) TO service_role;

-- 3) check_rate_limit(text, int, int): created in 000004 with
--    `REVOKE ... FROM public` only. Re-assert explicitly (see above).
REVOKE ALL ON FUNCTION public.check_rate_limit(text, int, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_rate_limit(text, int, int) FROM anon;
REVOKE ALL ON FUNCTION public.check_rate_limit(text, int, int) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, int, int) TO service_role;

-- 4) handle_new_user(): trigger on auth.users (see 000000).
--    Original body (000000, lines 271-283) set only:
--      id, full_name (coalesce raw_user_meta_data full_name/name), role='customer'
--    This file keeps that body EXACTLY and only adds `SET search_path = public`
--    (plus moves `SECURITY DEFINER` next to it). No fields added/removed.
--    Diff vs 000000:
--      -$$ language plpgsql security definer;
--      +$$ language plpgsql security definer set search_path = public;
--    Verified by diffing the function body against 000000 before writing
--    this file (see report). No EXECUTE grant: it is a trigger function,
--    invoked by the auth.users trigger, never called from app/browser code.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''),
    'customer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM authenticated;
-- NOTE: no GRANT to service_role — trigger-invoked only.

-- 5) Verification query (run in SQL Editor after applying; expected results
--    are in the comments). has_function_privilege(role, signature, 'EXECUTE')
--    must be false for anon/authenticated, true for service_role, for all
--    three RPCs. handle_new_user is trigger-only: false for all three.
--
-- SELECT
--   'commit_order_stock' AS fn,
--   has_function_privilege('anon',          'public.commit_order_stock(uuid)', 'EXECUTE')                  AS anon_execute,          -- expected: false
--   has_function_privilege('authenticated', 'public.commit_order_stock(uuid)', 'EXECUTE')                  AS authenticated_execute, -- expected: false
--   has_function_privilege('service_role',  'public.commit_order_stock(uuid)', 'EXECUTE')                  AS service_role_execute   -- expected: true
-- UNION ALL
-- SELECT
--   'consume_coupon',
--   has_function_privilege('anon',          'public.consume_coupon(uuid, uuid, uuid, numeric)', 'EXECUTE'),          -- expected: false
--   has_function_privilege('authenticated', 'public.consume_coupon(uuid, uuid, uuid, numeric)', 'EXECUTE'),          -- expected: false
--   has_function_privilege('service_role',  'public.consume_coupon(uuid, uuid, uuid, numeric)', 'EXECUTE')           -- expected: true
-- UNION ALL
-- SELECT
--   'check_rate_limit',
--   has_function_privilege('anon',          'public.check_rate_limit(text, int, int)', 'EXECUTE'),          -- expected: false
--   has_function_privilege('authenticated', 'public.check_rate_limit(text, int, int)', 'EXECUTE'),          -- expected: false
--   has_function_privilege('service_role',  'public.check_rate_limit(text, int, int)', 'EXECUTE')           -- expected: true
-- UNION ALL
-- SELECT
--   'handle_new_user',
--   has_function_privilege('anon',          'public.handle_new_user()', 'EXECUTE'),          -- expected: false (trigger-only)
--   has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE'),          -- expected: false (trigger-only)
--   has_function_privilege('service_role',  'public.handle_new_user()', 'EXECUTE');          -- expected: false (trigger-only)
