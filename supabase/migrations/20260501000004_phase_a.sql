-- Phase A hardening: serverless-safe rate limiting + atomic coupon consumption.

-- Rate limit buckets (per key + window). Service role manages rows; no public access.
create table if not exists public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (key, window_start)
);

create index if not exists rate_limits_updated_idx on public.rate_limits(updated_at);

alter table public.rate_limits enable row level security;
-- No public policies: accessed only via service role / security-definer function.

-- Atomic rate limit check: increments within the current window and returns allowed count.
-- Window is aligned to window_seconds from epoch.
create or replace function public.check_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns table(allowed boolean, current_count int, retry_after_sec int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_epoch bigint := extract(epoch from v_now)::bigint;
  v_window_start timestamptz := to_timestamp((v_epoch / p_window_seconds) * p_window_seconds);
  v_count int;
begin
  insert into public.rate_limits(key, window_start, count, updated_at)
  values (p_key, v_window_start, 1, v_now)
  on conflict (key, window_start)
  do update set count = public.rate_limits.count + 1, updated_at = v_now
  returning public.rate_limits.count into v_count;

  if v_count <= p_limit then
    return query select true, v_count, 0;
  else
    return query select false, v_count,
      greatest(1, (extract(epoch from (v_window_start + (p_window_seconds || ' seconds')::interval - v_now)))::int);
  end if;
end;
$$;

revoke all on function public.check_rate_limit(text, int, int) from public;
grant execute on function public.check_rate_limit(text, int, int) to service_role;

-- Atomic coupon consumption: validates, increments used_count, and records redemption
-- in one statement/transaction boundary. Prevents over-use under concurrency.
create or replace function public.consume_coupon(
  p_coupon_id uuid,
  p_order_id uuid,
  p_user_id uuid,
  p_subtotal numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon record;
  v_discount numeric;
begin
  select * into v_coupon
  from public.coupons
  where id = p_coupon_id
  for update;

  if not found then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  if not v_coupon.is_active then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;
  if v_coupon.usage_limit is not null and v_coupon.used_count >= v_coupon.usage_limit then
    return jsonb_build_object('ok', false, 'error', 'limit');
  end if;
  if p_subtotal < coalesce(v_coupon.min_order, 0) then
    return jsonb_build_object('ok', false, 'error', 'min_order');
  end if;

  update public.coupons
  set used_count = used_count + 1, updated_at = now()
  where id = p_coupon_id
    and is_active = true
    and (usage_limit is null or used_count < usage_limit)
    and (expires_at is null or expires_at > now())
  returning * into v_coupon;

  if not found then return jsonb_build_object('ok', false, 'error', 'limit'); end if;

  insert into public.coupon_redemptions(coupon_id, order_id, user_id)
  values (p_coupon_id, p_order_id, p_user_id)
  on conflict (coupon_id, order_id) do nothing;

  if v_coupon.discount_type = 'percentage' then
    v_discount := (p_subtotal * v_coupon.value) / 100.0;
  else
    v_discount := v_coupon.value;
  end if;
  v_discount := least(greatest(0, v_discount), p_subtotal);

  return jsonb_build_object(
    'ok', true,
    'code', upper(v_coupon.code),
    'discount_type', v_coupon.discount_type,
    'value', v_coupon.value,
    'discount_amount', v_discount
  );
end;
$$;

revoke all on function public.consume_coupon(uuid, uuid, uuid, numeric) from public;
grant execute on function public.consume_coupon(uuid, uuid, uuid, numeric) to service_role;
