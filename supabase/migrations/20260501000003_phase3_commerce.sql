-- Phase 3: Cart/checkout/orders/shipping/payment foundations
-- Adds: shipping_rates, coupons, coupon_redemptions, orders, order_items,
-- payment_events (webhook idempotency), order_status_history, stock/order RPCs.

-- Enums
do $$ begin
  create type order_status as enum (
    'pending','confirmed','processing','shipped','delivered','cancelled','refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type payment_method_type as enum ('cod','paymob_card','paymob_meeza','paymob_wallet');
exception when duplicate_object then null; end $$;

do $$ begin
  create type payment_status_type as enum ('pending','authorized','paid','failed','refunded','cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type discount_type as enum ('percentage','fixed');
exception when duplicate_object then null; end $$;

-- Shipping rates (flat per governorate; optional city override). Amounts in EGP.
create table if not exists public.shipping_rates (
  id uuid primary key default gen_random_uuid(),
  governorate text not null,
  city text,
  rate numeric(12,2) not null default 0 check (rate >= 0),
  estimated_days_min int not null default 2 check (estimated_days_min >= 0),
  estimated_days_max int not null default 5 check (estimated_days_max >= estimated_days_min),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (governorate, city)
);

create index if not exists shipping_rates_gov_idx on public.shipping_rates(governorate) where is_active = true;

-- Coupons
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type discount_type not null,
  value numeric(12,2) not null check (value > 0),
  min_order numeric(12,2) not null default 0 check (min_order >= 0),
  expires_at timestamptz,
  usage_limit int check (usage_limit is null or usage_limit > 0),
  used_count int not null default 0 check (used_count >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  order_id uuid not null,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (coupon_id, order_id)
);

-- Orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  status order_status not null default 'pending',
  payment_method payment_method_type not null default 'cod',
  payment_status payment_status_type not null default 'pending',
  -- Customer snapshot
  customer_name text not null,
  customer_email text,
  customer_phone text not null,
  -- Shipping snapshot
  governorate text not null,
  city text not null,
  area text,
  street text not null,
  building text,
  floor text,
  apartment text,
  shipping_notes text,
  -- Totals (EGP)
  currency text not null default 'EGP',
  subtotal numeric(12,2) not null check (subtotal >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  shipping_cost numeric(12,2) not null default 0 check (shipping_cost >= 0),
  total numeric(12,2) not null check (total >= 0),
  coupon_code text,
  -- Paymob refs (no secrets)
  paymob_order_id text,
  paymob_transaction_id text,
  paymob_integration_id text,
  locale text not null default 'en' check (locale in ('en','ar')),
  stock_committed boolean not null default false,
  cancel_requested boolean not null default false,
  cancel_reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_user_idx on public.orders(user_id);
create index if not exists orders_status_idx on public.orders(status);
create index if not exists orders_created_idx on public.orders(created_at desc);
create index if not exists orders_paymob_tx_idx on public.orders(paymob_transaction_id) where paymob_transaction_id is not null;

-- Add FK now that orders exists
alter table public.coupon_redemptions
  drop constraint if exists coupon_redemptions_order_id_fkey;
alter table public.coupon_redemptions
  add constraint coupon_redemptions_order_id_fkey foreign key (order_id) references public.orders(id) on delete cascade;

-- Order items (price snapshot)
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_slug text not null,
  name jsonb not null,
  sku text,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  quantity int not null check (quantity > 0),
  line_total numeric(12,2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create index if not exists order_items_order_idx on public.order_items(order_id);

-- Status history
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status order_status,
  to_status order_status not null,
  note text,
  actor text, -- 'system','customer','admin','webhook'
  created_at timestamptz not null default now()
);

create index if not exists order_status_history_order_idx on public.order_status_history(order_id, created_at);

-- Webhook/payment idempotency: unique per provider event identity
create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null, -- 'paymob'
  event_key text not null, -- e.g. transaction:<id>:success or a stable hash
  order_id uuid references public.orders(id) on delete set null,
  payload jsonb,
  processed_at timestamptz not null default now(),
  unique (provider, event_key)
);

-- Order number generator (simple, unique)
create or replace function public.generate_order_number()
returns text language sql volatile as $$
  select 'AEG-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''), 1, 6));
$$;

-- Transactional stock commit for an order (idempotent via stock_committed flag).
-- SECURITY DEFINER: called from trusted server code / service role paths.
create or replace function public.commit_order_stock(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;
  if v_order.stock_committed then
    return jsonb_build_object('ok', true, 'idempotent', true);
  end if;

  for v_item in
    select oi.product_id, oi.quantity, oi.product_slug
    from public.order_items oi
    where oi.order_id = p_order_id
    for update
  loop
    if v_item.product_id is null then
      continue;
    end if;
    update public.products
      set stock = stock - v_item.quantity
      where id = v_item.product_id and stock >= v_item.quantity;
    if not found then
      raise exception 'insufficient_stock:%', v_item.product_slug;
    end if;
  end loop;

  update public.orders set stock_committed = true, updated_at = now() where id = p_order_id;
  return jsonb_build_object('ok', true, 'idempotent', false);
exception when others then
  return jsonb_build_object('ok', false, 'error', SQLERRM);
end;
$$;

-- updated_at triggers for new tables
do $$
declare t text;
begin
  foreach t in array array['shipping_rates','coupons','orders']
  loop
    execute format('drop trigger if exists set_%I_updated_at on public.%I', t, t);
    execute format('create trigger set_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- RLS
alter table public.shipping_rates enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payment_events enable row level security;

-- Shipping rates: public read active
drop policy if exists "shipping_rates_public_read" on public.shipping_rates;
create policy "shipping_rates_public_read" on public.shipping_rates
  for select using (is_active = true or public.can_manage_content());
drop policy if exists "shipping_rates_manage" on public.shipping_rates;
create policy "shipping_rates_manage" on public.shipping_rates
  for all using (public.can_manage_content()) with check (public.can_manage_content());

-- Coupons: validate via server/service; allow public read of active code by exact match? safer via RPC/app.
drop policy if exists "coupons_staff_read" on public.coupons;
create policy "coupons_staff_read" on public.coupons
  for select using (public.is_staff());
drop policy if exists "coupons_manage" on public.coupons;
create policy "coupons_manage" on public.coupons
  for all using (public.can_manage_content()) with check (public.can_manage_content());

-- Coupon redemptions: staff/system
drop policy if exists "coupon_redemptions_staff" on public.coupon_redemptions;
create policy "coupon_redemptions_staff" on public.coupon_redemptions
  for all using (public.is_staff()) with check (public.is_staff());

-- Orders: customer sees own; guest orders not directly selectable by anon (created via server/service).
drop policy if exists "orders_select_own_or_staff" on public.orders;
create policy "orders_select_own_or_staff" on public.orders
  for select using ((auth.uid() is not null and user_id = auth.uid()) or public.is_staff());
drop policy if exists "orders_update_staff_or_customer_cancel" on public.orders;
create policy "orders_update_staff_or_customer_cancel" on public.orders
  for update using ((auth.uid() is not null and user_id = auth.uid() and status = 'pending') or public.is_staff())
  with check ((auth.uid() is not null and user_id = auth.uid() and status = 'pending') or public.is_staff());
-- Inserts happen via service role / trusted server actions.

-- Order items/history/events: staff or own via order
drop policy if exists "order_items_select" on public.order_items;
create policy "order_items_select" on public.order_items
  for select using (
    public.is_staff() or exists (
      select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()
    )
  );
drop policy if exists "order_status_history_select" on public.order_status_history;
create policy "order_status_history_select" on public.order_status_history
  for select using (
    public.is_staff() or exists (
      select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()
    )
  );
drop policy if exists "payment_events_staff" on public.payment_events;
create policy "payment_events_staff" on public.payment_events
  for all using (public.is_staff()) with check (public.is_staff());

-- Seed some default Egyptian shipping rates (governorate-level, can be edited)
insert into public.shipping_rates (governorate, city, rate, estimated_days_min, estimated_days_max) values
  ('Cairo','',60,1,3),('Giza','',60,1,3),('Alexandria','',75,2,4),('Qalyubia','',65,1,3),
  ('Dakahlia','',80,2,4),('Sharqia','',80,2,4),('Gharbia','',80,2,4),('Monufia','',75,2,4),
  ('Beheira','',85,2,5),('Kafr El Sheikh','',90,2,5),('Damietta','',90,2,5),('Port Said','',90,2,5),
  ('Ismailia','',85,2,4),('Suez','',85,2,4),('Faiyum','',80,2,4),('Beni Suef','',85,2,5),
  ('Minya','',95,3,5),('Asyut','',100,3,6),('Sohag','',105,3,6),('Qena','',110,3,6),
  ('Luxor','',115,3,6),('Aswan','',120,4,7),('Red Sea','',120,4,7),('New Valley','',140,5,8),
  ('Matrouh','',130,4,7),('North Sinai','',140,5,8),('South Sinai','',140,5,8)
on conflict (governorate, city) do nothing;

-- Free shipping threshold setting (EGP) - used by app
insert into public.settings (key, value) values
  ('commerce', jsonb_build_object('freeShippingThreshold', 5000, 'currency', 'EGP'))
on conflict (key) do nothing;
