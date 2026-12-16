begin;

alter table public.payments
  drop constraint payments_method_check;

alter table public.payments
  add constraint payments_method_check
  check (method in ('cash', 'gcash', 'maya', 'bank_transfer'));

alter table public.refunds
  drop constraint refunds_method_check;

alter table public.refunds
  add constraint refunds_method_check
  check (method in ('cash', 'gcash', 'maya', 'bank_transfer'));

alter table public.refunds
  add column remarks text not null default '',
  add column external_transfer_confirmed_at timestamptz,
  add column external_transfer_confirmed_by uuid
    references public.employee_profiles(user_id) on delete restrict,
  add constraint refunds_external_transfer_confirmation_check
    check (
      (method = 'cash'
        and external_transfer_confirmed_at is null
        and external_transfer_confirmed_by is null)
      or
      (method <> 'cash'
        and external_transfer_confirmed_at is not null
        and external_transfer_confirmed_by is not null)
    );

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  payment_id uuid unique references public.payments(id) on delete restrict,
  refund_id uuid unique references public.refunds(id) on delete restrict,
  movement_type text not null check (movement_type in ('sale', 'refund')),
  direction text not null check (direction in ('in', 'out')),
  amount_minor_units bigint not null check (amount_minor_units > 0),
  processed_by uuid references public.employee_profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  constraint cash_movements_source_check check (
    (movement_type = 'sale' and direction = 'in' and payment_id is not null and refund_id is null)
    or
    (movement_type = 'refund' and direction = 'out' and payment_id is null and refund_id is not null)
  )
);

create index cash_movements_branch_created_idx
  on public.cash_movements (branch_id, created_at desc);

alter table public.cash_movements enable row level security;

create policy cash_movements_read_branch on public.cash_movements
for select to authenticated
using (branch_id = public.current_employee_branch_id());

revoke all on public.cash_movements from public, anon, authenticated;
grant select on public.cash_movements to authenticated;

create function public.record_cash_movement_from_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.method = 'cash'
     and new.status = 'completed'
     and new.amount_tendered_minor_units > new.change_minor_units then
    insert into public.cash_movements (
      branch_id, order_id, payment_id, movement_type, direction,
      amount_minor_units, processed_by, created_at
    )
    select
      o.branch_id, o.id, new.id, 'sale', 'in',
      new.amount_tendered_minor_units - new.change_minor_units,
      new.processed_by, new.paid_at
    from public.orders as o
    where o.id = new.order_id
    on conflict (payment_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.record_cash_movement_from_payment()
  from public, anon, authenticated;

create trigger cash_movement_from_payment
after insert on public.payments
for each row
execute function public.record_cash_movement_from_payment();

create function public.record_cash_movement_from_refund()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.method = 'cash' and new.status = 'completed' then
    insert into public.cash_movements (
      branch_id, order_id, refund_id, movement_type, direction,
      amount_minor_units, processed_by, created_at
    )
    select
      o.branch_id, o.id, new.id, 'refund', 'out',
      new.amount_minor_units, new.processed_by, new.created_at
    from public.orders as o
    where o.id = new.order_id
    on conflict (refund_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.record_cash_movement_from_refund()
  from public, anon, authenticated;

create trigger cash_movement_from_refund
after insert on public.refunds
for each row
execute function public.record_cash_movement_from_refund();

insert into public.cash_movements (
  branch_id, order_id, payment_id, movement_type, direction,
  amount_minor_units, processed_by, created_at
)
select
  o.branch_id, o.id, p.id, 'sale', 'in',
  p.amount_tendered_minor_units - p.change_minor_units,
  p.processed_by, p.paid_at
from public.payments as p
join public.orders as o on o.id = p.order_id
where p.method = 'cash'
  and p.status = 'completed'
  and p.amount_tendered_minor_units > p.change_minor_units
on conflict (payment_id) do nothing;

insert into public.cash_movements (
  branch_id, order_id, refund_id, movement_type, direction,
  amount_minor_units, processed_by, created_at
)
select
  o.branch_id, o.id, r.id, 'refund', 'out',
  r.amount_minor_units, r.processed_by, r.created_at
from public.refunds as r
join public.orders as o on o.id = r.order_id
where r.method = 'cash'
  and r.status = 'completed'
on conflict (refund_id) do nothing;

create view public.v_daily_cash_movements
with (security_invoker = true)
as
select
  cm.branch_id,
  timezone(bs.timezone, cm.created_at)::date as business_date,
  coalesce(sum(cm.amount_minor_units) filter (where cm.direction = 'in'), 0)::bigint
    as cash_in_minor_units,
  coalesce(sum(cm.amount_minor_units) filter (where cm.direction = 'out'), 0)::bigint
    as cash_out_minor_units,
  (
    coalesce(sum(cm.amount_minor_units) filter (where cm.direction = 'in'), 0)
    - coalesce(sum(cm.amount_minor_units) filter (where cm.direction = 'out'), 0)
  )::bigint as net_cash_movement_minor_units
from public.cash_movements as cm
join public.branch_settings as bs on bs.branch_id = cm.branch_id
group by cm.branch_id, timezone(bs.timezone, cm.created_at)::date;

create view public.v_daily_refunds_by_method
with (security_invoker = true)
as
select
  o.branch_id,
  timezone(bs.timezone, r.created_at)::date as business_date,
  r.method,
  count(*)::bigint as refund_count,
  sum(r.amount_minor_units)::bigint as refunded_minor_units
from public.refunds as r
join public.orders as o on o.id = r.order_id
join public.branch_settings as bs on bs.branch_id = o.branch_id
where r.status = 'completed'
  and o.status = 'completed'
group by o.branch_id, timezone(bs.timezone, r.created_at)::date, r.method;

revoke all on public.v_daily_cash_movements, public.v_daily_refunds_by_method
  from public, anon, authenticated;
grant select on public.v_daily_cash_movements, public.v_daily_refunds_by_method
  to authenticated;

create or replace view public.v_daily_sales
with (security_invoker = true)
as
with sales as (
  select
    o.branch_id,
    timezone(bs.timezone, o.completed_at)::date as business_date,
    count(*)::bigint as completed_transactions,
    sum(o.total_minor_units)::bigint as gross_sales_minor_units
  from public.orders as o
  join public.branch_settings as bs on bs.branch_id = o.branch_id
  where o.status = 'completed'
  group by o.branch_id, timezone(bs.timezone, o.completed_at)::date
),
refunds as (
  select
    o.branch_id,
    timezone(bs.timezone, r.created_at)::date as business_date,
    sum(r.amount_minor_units)::bigint as refunds_minor_units
  from public.refunds as r
  join public.orders as o on o.id = r.order_id
  join public.branch_settings as bs on bs.branch_id = o.branch_id
  where r.status = 'completed'
    and o.status = 'completed'
  group by o.branch_id, timezone(bs.timezone, r.created_at)::date
)
select
  coalesce(s.branch_id, r.branch_id) as branch_id,
  coalesce(s.business_date, r.business_date) as business_date,
  coalesce(s.completed_transactions, 0)::bigint as completed_transactions,
  coalesce(s.gross_sales_minor_units, 0)::bigint as gross_sales_minor_units,
  coalesce(r.refunds_minor_units, 0)::bigint as refunds_minor_units,
  (
    coalesce(s.gross_sales_minor_units, 0)
    - coalesce(r.refunds_minor_units, 0)
  )::bigint as net_sales_minor_units
from sales as s
full outer join refunds as r
  on r.branch_id = s.branch_id and r.business_date = s.business_date;

create function public.record_refund_core(
  p_refund_id uuid,
  p_order_id uuid,
  p_amount_minor_units bigint,
  p_reason text,
  p_items jsonb,
  p_method text,
  p_remarks text,
  p_external_transfer_completed boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch_id uuid := public.current_employee_branch_id();
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_refund public.refunds%rowtype;
  v_item jsonb;
  v_total_refunded bigint;
  v_item_refund_total bigint := 0;
  v_payload_hash text;
  v_legacy_payload_hash text;
  v_order_item_id uuid;
  v_quantity integer;
  v_item_amount bigint;
  v_order_item_quantity integer;
  v_item_refunded_amount bigint;
  v_item_refunded_quantity integer;
  v_original_unit_price bigint;
begin
  if v_branch_id is null or not public.is_branch_manager(v_branch_id) then
    raise exception 'Manager access is required to record a refund';
  end if;
  if p_refund_id is null or p_order_id is null
     or p_amount_minor_units is null or p_amount_minor_units <= 0
     or nullif(btrim(p_reason), '') is null
     or jsonb_typeof(p_items) is distinct from 'array'
     or p_method is null
     or p_method not in ('cash', 'gcash', 'maya', 'bank_transfer')
     or p_remarks is null
     or p_external_transfer_completed is null then
    raise exception 'Invalid refund payload';
  end if;
  if p_method = 'cash' and p_external_transfer_completed then
    raise exception 'Cash refunds cannot use external transfer confirmation';
  end if;
  if p_method <> 'cash' and not p_external_transfer_completed then
    raise exception 'Complete the external transfer before recording this refund';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and branch_id = v_branch_id
  for update;
  if not found then
    raise exception 'Order was not found in the current branch';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_refund_id::text, 0));
  v_payload_hash := md5(jsonb_build_object(
    'order_id', p_order_id,
    'amount_minor_units', p_amount_minor_units,
    'reason', btrim(p_reason),
    'items', p_items,
    'method', p_method,
    'remarks', btrim(p_remarks),
    'external_transfer_completed', p_external_transfer_completed
  )::text);
  v_legacy_payload_hash := md5(jsonb_build_object(
    'order_id', p_order_id,
    'amount_minor_units', p_amount_minor_units,
    'reason', btrim(p_reason),
    'items', p_items
  )::text);

  select * into v_refund from public.refunds where id = p_refund_id;
  if found then
    if v_refund.payload_hash <> v_payload_hash
       and not (
         p_method = 'cash'
         and btrim(p_remarks) = ''
         and not p_external_transfer_completed
         and v_refund.payload_hash = v_legacy_payload_hash
       ) then
      raise exception 'Refund ID was reused with different data';
    end if;
    return p_refund_id;
  end if;

  if v_order.status <> 'completed' then
    raise exception 'Only completed orders can be refunded';
  end if;

  select * into v_payment
  from public.payments
  where order_id = p_order_id and status = 'completed';
  if not found then
    raise exception 'Completed payment was not found';
  end if;

  select coalesce(sum(r.amount_minor_units), 0)::bigint into v_total_refunded
  from public.refunds as r
  where r.order_id = p_order_id and r.status = 'completed';
  if v_total_refunded + p_amount_minor_units > v_order.total_minor_units then
    raise exception 'Refund exceeds the remaining refundable amount';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as entry(value)
    group by entry.value->>'order_item_id'
    having count(*) > 1
  ) then
    raise exception 'A refund cannot include the same order item more than once';
  end if;

  if jsonb_array_length(p_items) > 0 then
    for v_item in select value from jsonb_array_elements(p_items)
    loop
      v_order_item_id := (v_item->>'order_item_id')::uuid;
      v_quantity := (v_item->>'quantity')::integer;
      v_item_amount := (v_item->>'amount_minor_units')::bigint;
      if v_quantity is null or v_quantity <= 0
         or v_item_amount is null or v_item_amount <= 0 then
        raise exception 'Refund item quantity and amount must be positive';
      end if;
      if not exists (
        select 1 from public.order_items oi
        where oi.id = v_order_item_id and oi.order_id = p_order_id
      ) then
        raise exception 'Refund item does not belong to this order';
      end if;
      select
        oi.quantity,
        oi.unit_price_minor_units,
        coalesce(sum(ri.quantity) filter (where r.status = 'completed'), 0)::integer,
        coalesce(sum(ri.amount_minor_units) filter (where r.status = 'completed'), 0)::bigint
      into
        v_order_item_quantity,
        v_original_unit_price,
        v_item_refunded_quantity,
        v_item_refunded_amount
      from public.order_items as oi
      left join public.refund_items as ri on ri.order_item_id = oi.id
      left join public.refunds as r on r.id = ri.refund_id
      where oi.id = v_order_item_id
      group by oi.id, oi.quantity, oi.unit_price_minor_units;

      if v_quantity + v_item_refunded_quantity > v_order_item_quantity then
        raise exception 'Refund quantity exceeds the purchased quantity';
      end if;
      if v_item_amount::numeric + v_item_refunded_amount
         > v_original_unit_price::numeric * (v_quantity + v_item_refunded_quantity) then
        raise exception 'Refund item amount exceeds the value of the refunded quantity';
      end if;
      v_item_refund_total := v_item_refund_total + v_item_amount;
    end loop;
    if v_item_refund_total <> p_amount_minor_units then
      raise exception 'Refund item amounts must equal the refund total';
    end if;
  end if;

  insert into public.refunds (
    id, order_id, payment_id, amount_minor_units, method, status,
    reason, remarks, processed_by,
    external_transfer_confirmed_at, external_transfer_confirmed_by,
    payload_hash
  )
  values (
    p_refund_id, p_order_id, v_payment.id, p_amount_minor_units, p_method,
    'completed', btrim(p_reason), btrim(p_remarks), auth.uid(),
    case when p_method = 'cash' then null else now() end,
    case when p_method = 'cash' then null else auth.uid() end,
    v_payload_hash
  );

  if jsonb_array_length(p_items) > 0 then
    for v_item in select value from jsonb_array_elements(p_items)
    loop
      insert into public.refund_items (refund_id, order_item_id, quantity, amount_minor_units)
      values (
        p_refund_id,
        (v_item->>'order_item_id')::uuid,
        (v_item->>'quantity')::integer,
        (v_item->>'amount_minor_units')::bigint
      );
    end loop;
  end if;

  return p_refund_id;
end;
$$;

create or replace function public.record_refund_core(
  p_refund_id uuid,
  p_order_id uuid,
  p_amount_minor_units bigint,
  p_reason text,
  p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.record_refund_core(
    p_refund_id, p_order_id, p_amount_minor_units, p_reason, p_items,
    'cash', '', false
  );
end;
$$;

create or replace function public.record_refund(
  p_refund_id uuid,
  p_order_id uuid,
  p_amount_minor_units bigint,
  p_reason text,
  p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_employee_module_access('transactions') then
    raise exception 'Transactions module access is required';
  end if;
  return public.record_refund_core(
    p_refund_id, p_order_id, p_amount_minor_units, p_reason, p_items,
    'cash', '', false
  );
end;
$$;

create function public.record_refund(
  p_refund_id uuid,
  p_order_id uuid,
  p_amount_minor_units bigint,
  p_reason text,
  p_items jsonb,
  p_method text,
  p_remarks text,
  p_external_transfer_completed boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_employee_module_access('transactions') then
    raise exception 'Transactions module access is required';
  end if;
  return public.record_refund_core(
    p_refund_id, p_order_id, p_amount_minor_units, p_reason, p_items,
    p_method, p_remarks, p_external_transfer_completed
  );
end;
$$;

revoke all on function public.record_refund_core(uuid, uuid, bigint, text, jsonb, text, text, boolean)
  from public, anon, authenticated;
revoke all on function public.record_refund_core(uuid, uuid, bigint, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.record_refund(uuid, uuid, bigint, text, jsonb)
  from public, anon;
revoke all on function public.record_refund(uuid, uuid, bigint, text, jsonb, text, text, boolean)
  from public, anon;
grant execute on function public.record_refund(uuid, uuid, bigint, text, jsonb)
  to authenticated;
grant execute on function public.record_refund(uuid, uuid, bigint, text, jsonb, text, text, boolean)
  to authenticated;

drop trigger if exists system_log_refunds on public.refunds;

create function public.log_refund_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_original_method text;
  v_order_number_seq bigint;
  v_order_number text;
begin
  select p.method, o.order_number_seq
  into v_original_method, v_order_number_seq
  from public.orders as o
  join public.payments as p on p.order_id = o.id
  where o.id = new.order_id;

  v_order_number := 'Order-' || case
    when v_order_number_seq < 1000 then lpad(v_order_number_seq::text, 4, '0')
    else v_order_number_seq::text
  end;

  perform public.write_system_log(
    new.processed_by,
    'refunded',
    'transactions',
    'order',
    new.order_id::text,
    'A ' || replace(new.method, '_', ' ') || ' refund of '
      || new.amount_minor_units::text || ' minor units was recorded for '
      || v_order_number || '.',
    'warning',
    'warning',
    jsonb_build_object(
      'refund_id', new.id,
      'order_id', new.order_id,
      'order_number', v_order_number,
      'amount_minor_units', new.amount_minor_units,
      'original_payment_method', v_original_method,
      'refund_method', new.method,
      'reason', new.reason,
      'remarks', new.remarks,
      'processed_by', new.processed_by,
      'created_at', new.created_at,
      'status', new.status,
      'external_transfer_confirmed_at', new.external_transfer_confirmed_at,
      'external_transfer_confirmed_by', new.external_transfer_confirmed_by
    )
  );
  return new;
end;
$$;

revoke all on function public.log_refund_activity()
  from public, anon, authenticated;

create trigger system_log_refunds
after insert on public.refunds
for each row
execute function public.log_refund_activity();

commit;
