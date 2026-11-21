-- Phase 1 inventory core (EXPAND step) — design only, not applied by the agent.
--
-- Adds the warehouse/ledger tables and the atomic RPCs that own every write to
-- public.products.stock. Everything here is additive and safe to run while the
-- current checkout code is still live: nothing alters commit_order_stock, and
-- `products.stock` keeps its not-null int contract.
--
-- Apply on staging first, in one SQL Editor session, after 20260501000008.
-- Rollback: docs/rollback/20261120000001_inventory_core.down.sql
--
-- Deliberate deviations from docs/BACKOFFICE_PLAN.md §2 (recorded in
-- docs/INVENTORY_PHASE1.md §0.4):
--   * the opening type is `opening_balance` (not `opening`);
--   * the idempotency index includes product_id, because one order has many
--     lines and (type, ref_id) alone would collide on multi-item orders;
--   * the stock cache is floored to int, while stock_levels keeps 3 decimals.

/* -------------------------------------------------------------------------- */
/* 1. Warehouses                                                              */
/* -------------------------------------------------------------------------- */

create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name jsonb not null default '{}'::jsonb,
  address text,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- At most one default warehouse.
create unique index if not exists warehouses_one_default
  on public.warehouses (is_default) where is_default = true;

create or replace function public.warehouses_guard_default()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.is_default and not new.is_default then
    raise exception 'default_warehouse_required';
  end if;
  return new;
end;
$$;

drop trigger if exists warehouses_keep_default on public.warehouses;
create trigger warehouses_keep_default
  before update on public.warehouses
  for each row execute function public.warehouses_guard_default();

drop trigger if exists set_warehouses_updated_at on public.warehouses;
create trigger set_warehouses_updated_at
  before update on public.warehouses
  for each row execute function public.set_updated_at();

-- The single physical warehouse. `on conflict` keeps a re-run harmless.
insert into public.warehouses (code, name, is_default)
values ('MAIN', '{"en":"Main warehouse","ar":"المخزن الرئيسي"}'::jsonb, true)
on conflict (code) do nothing;

update public.warehouses
   set is_default = true
 where code = 'MAIN'
   and not exists (select 1 from public.warehouses where is_default = true);

/* -------------------------------------------------------------------------- */
/* 2. Movement types and stock levels                                         */
/* -------------------------------------------------------------------------- */

do $$ begin
  create type stock_movement_type as enum (
    'opening_balance',
    'purchase_receipt',
    'sale',
    'sale_return',
    'adjustment',
    'damage',
    'reserve',
    'release'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.stock_levels (
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  on_hand numeric(14,3) not null default 0 check (on_hand >= 0),
  reserved numeric(14,3) not null default 0 check (reserved >= 0),
  updated_at timestamptz not null default now(),
  primary key (warehouse_id, product_id),
  constraint stock_levels_reserved_within_on_hand check (reserved <= on_hand)
);

create index if not exists stock_levels_product_idx on public.stock_levels(product_id);

/* -------------------------------------------------------------------------- */
/* 3. Append-only ledger                                                      */
/* -------------------------------------------------------------------------- */

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  type stock_movement_type not null,
  -- Positive for every type except `adjustment`, which carries the sign.
  quantity numeric(14,3) not null,
  unit_cost numeric(14,4) check (unit_cost is null or unit_cost >= 0),
  ref_type text,
  ref_id uuid,
  reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint stock_movements_quantity_nonzero check (quantity <> 0),
  constraint stock_movements_quantity_positive
    check (type = 'adjustment' or quantity > 0)
);

create index if not exists stock_movements_product_idx
  on public.stock_movements (product_id, created_at desc);
create index if not exists stock_movements_ref_idx
  on public.stock_movements (ref_type, ref_id) where ref_id is not null;
create index if not exists stock_movements_type_idx
  on public.stock_movements (type, created_at desc);

-- Idempotency: one movement per (type, reference, product). A webhook replay or
-- a checkout retry finds the existing row instead of moving stock twice.
create unique index if not exists stock_movements_idempotent
  on public.stock_movements (type, ref_id, product_id)
  where ref_id is not null and ref_type is not null;

-- The ledger is append-only for every role, including service_role. A correction
-- is a new compensating movement, never an edit.
create or replace function public.stock_movements_append_only()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'stock_movements_is_append_only';
end;
$$;

drop trigger if exists stock_movements_no_update on public.stock_movements;
create trigger stock_movements_no_update
  before update or delete on public.stock_movements
  for each row execute function public.stock_movements_append_only();

/* -------------------------------------------------------------------------- */
/* 4. Fulfilment mode (expand; behaviour ships in phase 2)                    */
/* -------------------------------------------------------------------------- */

alter table public.products
  add column if not exists fulfillment_mode text not null default 'stocked';

alter table public.products
  drop constraint if exists products_fulfillment_mode_check;
alter table public.products
  add constraint products_fulfillment_mode_check
  check (fulfillment_mode in ('stocked', 'on_demand', 'hybrid'));

/* -------------------------------------------------------------------------- */
/* 5. The atomic movement RPC                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The only way stock changes.
 *
 * Locks the (warehouse, product) row with `insert ... on conflict do update`,
 * re-checks idempotency under that lock, applies the movement, writes the
 * ledger row and refreshes the `products.stock` cache in one transaction.
 * Any raise rolls back all four steps.
 */
create or replace function public.apply_stock_movement(
  p_product_id uuid,
  p_type public.stock_movement_type,
  p_quantity numeric,
  p_warehouse_id uuid default null,
  p_unit_cost numeric default null,
  p_ref_type text default null,
  p_ref_id uuid default null,
  p_reason text default null,
  p_created_by uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_warehouse uuid;
  v_qty numeric(14,3);
  v_level public.stock_levels;
  v_existing uuid;
  v_on_hand_delta numeric := 0;
  v_reserved_delta numeric := 0;
  v_id uuid;
begin
  if p_quantity is null or p_quantity = 0 then
    raise exception 'quantity_required';
  end if;
  if p_type <> 'adjustment' and p_quantity < 0 then
    raise exception 'quantity_must_be_positive';
  end if;

  v_qty := round(p_quantity, 3);

  v_warehouse := p_warehouse_id;
  if v_warehouse is null then
    select id into v_warehouse
      from public.warehouses
     where is_default and is_active
     order by created_at
     limit 1;
  end if;
  if v_warehouse is null then
    raise exception 'warehouse_not_found';
  end if;

  -- 1) Lock the level row (creating it on first touch). The conflicting update
  --    is what serialises two requests for the same product.
  insert into public.stock_levels (warehouse_id, product_id, on_hand, reserved)
  values (v_warehouse, p_product_id, 0, 0)
  on conflict (warehouse_id, product_id) do update
    set updated_at = now()
  returning * into v_level;

  -- 2) Idempotency, checked under the lock so a retry cannot double-apply.
  if p_ref_id is not null and p_ref_type is not null then
    select id into v_existing
      from public.stock_movements
     where type = p_type
       and ref_id = p_ref_id
       and product_id = p_product_id
     limit 1;
    if v_existing is not null then
      return v_existing;
    end if;
  end if;

  -- 3) Direction of this movement.
  case p_type
    when 'reserve' then
      v_reserved_delta := v_qty;
    when 'release' then
      v_reserved_delta := -v_qty;
    when 'sale' then
      v_on_hand_delta := -v_qty;
    when 'damage' then
      v_on_hand_delta := -v_qty;
    when 'sale_return' then
      v_on_hand_delta := v_qty;
    when 'purchase_receipt' then
      v_on_hand_delta := v_qty;
    when 'opening_balance' then
      v_on_hand_delta := v_qty;
    when 'adjustment' then
      v_on_hand_delta := v_qty;
    else
      raise exception 'unsupported_movement_type:%', p_type;
  end case;

  -- 4) Guard rails, reported as codes the server can translate.
  if v_reserved_delta > 0 and (v_level.on_hand - v_level.reserved) < v_qty then
    raise exception 'insufficient_stock';
  end if;
  if v_reserved_delta < 0 and v_level.reserved < v_qty then
    raise exception 'insufficient_reserved';
  end if;
  if v_on_hand_delta < 0 and (v_level.on_hand + v_on_hand_delta) < 0 then
    raise exception 'insufficient_on_hand';
  end if;
  if v_on_hand_delta < 0 and (v_level.reserved > v_level.on_hand + v_on_hand_delta) then
    raise exception 'reserved_exceeds_on_hand';
  end if;

  update public.stock_levels
     set on_hand = on_hand + v_on_hand_delta,
         reserved = reserved + v_reserved_delta,
         updated_at = now()
   where warehouse_id = v_warehouse
     and product_id = p_product_id;

  -- 5) Ledger row, same transaction.
  insert into public.stock_movements (
    warehouse_id, product_id, type, quantity, unit_cost, ref_type, ref_id, reason, created_by
  ) values (
    v_warehouse, p_product_id, p_type, v_qty, p_unit_cost, p_ref_type, p_ref_id, p_reason, p_created_by
  )
  returning id into v_id;

  -- 6) Derived cache. Floored because the column is int; the exact fraction
  --    lives in stock_levels only.
  update public.products p
     set stock = greatest(0, floor(coalesce((
           select sum(sl.on_hand - sl.reserved)
             from public.stock_levels sl
            where sl.product_id = p.id
         ), 0)))::int
   where p.id = p_product_id;

  return v_id;
end;
$$;

/* -------------------------------------------------------------------------- */
/* 6. Reservation / confirmation wrappers (per order, atomic)                 */
/* -------------------------------------------------------------------------- */

/** Reserves every line of an order; any insufficient line rolls the whole set back. */
create or replace function public.reserve_order_stock(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
begin
  select id into v_order from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;

  for v_item in
    select product_id, quantity, product_slug
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
     order by product_id
  loop
    perform public.apply_stock_movement(
      v_item.product_id, 'reserve', v_item.quantity, null, null,
      'order', p_order_id, 'Order reservation', null
    );
  end loop;

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', SQLERRM);
end;
$$;

/**
 * Turns reservations into sales for a paid order.
 *
 * Idempotent twice over: `orders.stock_committed` short-circuits a replay, and
 * each movement carries the order reference so the unique index absorbs a race.
 */
create or replace function public.confirm_order_stock(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_reserved boolean;
begin
  select id, stock_committed into v_order
    from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;
  if v_order.stock_committed then
    return jsonb_build_object('ok', true, 'idempotent', true);
  end if;

  for v_item in
    select product_id, quantity, product_slug
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
     order by product_id
  loop
    select exists (
      select 1 from public.stock_movements
       where type = 'reserve' and ref_type = 'order' and ref_id = p_order_id
         and product_id = v_item.product_id
    ) into v_reserved;

    if v_reserved then
      perform public.apply_stock_movement(
        v_item.product_id, 'release', v_item.quantity, null, null,
        'order', p_order_id, 'Reservation released on confirmation', null
      );
    end if;

    perform public.apply_stock_movement(
      v_item.product_id, 'sale', v_item.quantity, null, null,
      'order', p_order_id, 'Order confirmed', null
    );
  end loop;

  update public.orders
     set stock_committed = true, updated_at = now()
   where id = p_order_id;

  return jsonb_build_object('ok', true, 'idempotent', false);
exception when others then
  return jsonb_build_object('ok', false, 'error', SQLERRM);
end;
$$;

/** Frees reservations for an unpaid order. Refuses once stock is committed. */
create or replace function public.release_order_stock(p_order_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
begin
  select id, stock_committed into v_order
    from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;
  if v_order.stock_committed then
    return jsonb_build_object('ok', false, 'error', 'already_committed');
  end if;

  for v_item in
    select oi.product_id, oi.quantity
      from public.order_items oi
     where oi.order_id = p_order_id
       and oi.product_id is not null
       and exists (
         select 1 from public.stock_movements m
          where m.type = 'reserve' and m.ref_type = 'order'
            and m.ref_id = p_order_id and m.product_id = oi.product_id
       )
     order by oi.product_id
  loop
    perform public.apply_stock_movement(
      v_item.product_id, 'release', v_item.quantity, null, null,
      'order', p_order_id, coalesce(nullif(trim(p_reason), ''), 'Reservation released'), null
    );
  end loop;

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', SQLERRM);
end;
$$;

/**
 * Manual customer return, run by an admin after inspection (never automatic).
 * Only valid for a committed order; the reason is required.
 */
create or replace function public.return_order_stock(p_order_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then
    return jsonb_build_object('ok', false, 'error', 'reason_required');
  end if;

  select id, stock_committed into v_order
    from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;
  if not v_order.stock_committed then
    return jsonb_build_object('ok', false, 'error', 'not_committed');
  end if;

  for v_item in
    select product_id, quantity
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
     order by product_id
  loop
    perform public.apply_stock_movement(
      v_item.product_id, 'sale_return', v_item.quantity, null, null,
      'order', p_order_id, trim(p_reason), null
    );
  end loop;

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', SQLERRM);
end;
$$;

/** Admin adjustment; the reason is mandatory because the ledger keeps it forever. */
create or replace function public.adjust_stock(
  p_product_id uuid,
  p_quantity numeric,
  p_reason text,
  p_warehouse_id uuid default null,
  p_created_by uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'reason_required';
  end if;
  return public.apply_stock_movement(
    p_product_id, 'adjustment', p_quantity, p_warehouse_id, null,
    'adjustment_batch', null, trim(p_reason), p_created_by
  );
end;
$$;

/**
 * Releases unpaid online reservations older than 30 minutes. Safe to call
 * repeatedly; meant for a scheduler (pg_cron, Vercel cron or a manual admin
 * run) and NOT wired into checkout, so the storefront keeps working while the
 * flag is off.
 *
 * Cash-on-delivery orders are excluded on purpose: COD is collected when the
 * parcel arrives, so a COD order that is still `pending` with
 * `payment_status = 'pending'` is a normal long-lived order, not an abandoned
 * payment. Its reservation never expires from this function; it is released
 * only by cancelling the order. Paymob card/wallet/meeza orders are the ones
 * that expire, because an online payment left pending really did fail.
 */
create or replace function public.release_expired_reservations(p_limit int default 50)
returns table (order_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
begin
  for v_order in
    select o.id
      from public.orders o
     where o.status = 'pending'
       and o.payment_status = 'pending'
       and o.payment_method::text <> 'cod'
       and o.stock_committed = false
       and o.created_at < now() - interval '30 minutes'
       and exists (
         select 1 from public.stock_movements m
          where m.type = 'reserve' and m.ref_type = 'order' and m.ref_id = o.id
       )
       and not exists (
         select 1 from public.stock_movements m
          where m.type = 'release' and m.ref_type = 'order' and m.ref_id = o.id
       )
     order by o.created_at
     limit greatest(1, p_limit)
     for update skip locked
  loop
    perform public.release_order_stock(v_order.id, 'Reservation expired after 30 minutes');
    order_id := v_order.id;
    return next;
  end loop;
  return;
end;
$$;

/* -------------------------------------------------------------------------- */
/* 7. Grants: service_role only, exactly like migration 000005                */
/* -------------------------------------------------------------------------- */

revoke all on function public.apply_stock_movement(uuid, stock_movement_type, numeric, uuid, numeric, text, uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.reserve_order_stock(uuid) from public, anon, authenticated;
revoke all on function public.confirm_order_stock(uuid) from public, anon, authenticated;
revoke all on function public.release_order_stock(uuid, text) from public, anon, authenticated;
revoke all on function public.return_order_stock(uuid, text) from public, anon, authenticated;
revoke all on function public.adjust_stock(uuid, numeric, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.release_expired_reservations(int) from public, anon, authenticated;
revoke all on function public.warehouses_guard_default() from public, anon, authenticated;
revoke all on function public.stock_movements_append_only() from public, anon, authenticated;

grant execute on function public.apply_stock_movement(uuid, stock_movement_type, numeric, uuid, numeric, text, uuid, text, uuid) to service_role;
grant execute on function public.reserve_order_stock(uuid) to service_role;
grant execute on function public.confirm_order_stock(uuid) to service_role;
grant execute on function public.release_order_stock(uuid, text) to service_role;
grant execute on function public.return_order_stock(uuid, text) to service_role;
grant execute on function public.adjust_stock(uuid, numeric, text, uuid, uuid) to service_role;
grant execute on function public.release_expired_reservations(int) to service_role;

/* -------------------------------------------------------------------------- */
/* 8. RLS: staff read only, no client writes                                  */
/* -------------------------------------------------------------------------- */

alter table public.warehouses enable row level security;
alter table public.stock_levels enable row level security;
alter table public.stock_movements enable row level security;

revoke all on table public.warehouses from anon, authenticated;
revoke all on table public.stock_levels from anon, authenticated;
revoke all on table public.stock_movements from anon, authenticated;

-- Staff read through PostgREST is the `authenticated` role, so it keeps SELECT
-- privilege; the policy is what limits the rows to content managers.
grant select on table public.warehouses to authenticated;
grant select on table public.stock_levels to authenticated;
grant select on table public.stock_movements to authenticated;

drop policy if exists warehouses_staff_read on public.warehouses;
create policy warehouses_staff_read on public.warehouses
  for select using (public.can_manage_content());

drop policy if exists stock_levels_staff_read on public.stock_levels;
create policy stock_levels_staff_read on public.stock_levels
  for select using (public.can_manage_content());

drop policy if exists stock_movements_staff_read on public.stock_movements;
create policy stock_movements_staff_read on public.stock_movements
  for select using (public.can_manage_content());

-- No insert/update/delete policy exists for any role: writes only happen through
-- the SECURITY DEFINER functions above.
