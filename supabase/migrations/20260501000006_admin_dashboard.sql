-- Admin dashboard support: audit trail, staff history inserts, tighter profile insert.
--
-- Applied with `supabase db push` (no DDL path exists from the app runtime).
-- Every object here is additive; re-running is safe.

-- 1. Audit log ---------------------------------------------------------------
create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  actor_role user_role,
  action text not null,
  target_table text not null,
  target_id text,
  summary text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_created_idx on public.admin_audit_log(created_at desc);
create index if not exists admin_audit_target_idx on public.admin_audit_log(target_table, target_id);

alter table public.admin_audit_log enable row level security;

-- Staff may append; only admins may read; nobody may edit or delete.
drop policy if exists "audit_insert_staff" on public.admin_audit_log;
create policy "audit_insert_staff" on public.admin_audit_log
  for insert to authenticated
  with check (public.is_staff() and actor_id = auth.uid());

drop policy if exists "audit_select_admin" on public.admin_audit_log;
create policy "audit_select_admin" on public.admin_audit_log
  for select using (public.is_admin());
-- No update/delete policies: append-only by construction.

-- 2. Staff may append order status history --------------------------------
drop policy if exists "order_status_history_insert_staff" on public.order_status_history;
create policy "order_status_history_insert_staff" on public.order_status_history
  for insert to authenticated
  with check (public.is_staff());

-- 3. Close a privilege-escalation hole in the profile insert policy --------
-- A user could previously insert their own profile row with role = 'admin'
-- if no row existed yet. Self-inserts are now limited to 'customer'.
drop policy if exists "profiles_insert_service_or_self" on public.profiles;
create policy "profiles_insert_service_or_self" on public.profiles
  for insert with check ((auth.uid() = id and role = 'customer') or public.is_admin());

-- 4. Financial fields are admin-only --------------------------------------
-- Order totals, payment state and stock commitment are system/admin values.
-- Staff updates from the dashboard must never rewrite them; the trusted
-- server paths (webhook, checkout) run as service_role and bypass this check.
create or replace function public.guard_order_financial_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;
  if new.subtotal is distinct from old.subtotal
     or new.total is distinct from old.total
     or new.discount_amount is distinct from old.discount_amount
     or new.shipping_cost is distinct from old.shipping_cost
     or new.payment_status is distinct from old.payment_status
     or new.payment_method is distinct from old.payment_method
     or new.stock_committed is distinct from old.stock_committed
     or new.paymob_transaction_id is distinct from old.paymob_transaction_id then
    raise exception 'financial_fields_admin_only';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_order_financial_fields on public.orders;
create trigger guard_order_financial_fields
  before update on public.orders
  for each row execute function public.guard_order_financial_fields();

-- 5. Stock changes stay non-negative even through bulk staff edits --------
-- (products_stock_check from the initial schema already enforces stock >= 0.)
