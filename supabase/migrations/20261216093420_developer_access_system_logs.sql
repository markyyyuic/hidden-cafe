alter table public.employee_profiles
  drop constraint employee_profiles_role_check;

alter table public.employee_profiles
  add constraint employee_profiles_role_check
  check (role in ('manager', 'cashier', 'barista', 'developer'));

do $$
declare
  v_developer record;
begin
  select
    d.user_id,
    lower(u.email) as email,
    b.id as branch_id,
    coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), 'Developer') as full_name
  into v_developer
  from public.developer_account as d
  join auth.users as u on u.id = d.user_id
  cross join lateral (
    select id
    from public.branches
    order by created_at, id
    limit 1
  ) as b;

  if found and not exists (
    select 1 from public.employee_profiles where user_id = v_developer.user_id
  ) then
    insert into public.employee_profiles (
      user_id, branch_id, email, full_name, role, status
    )
    values (
      v_developer.user_id, v_developer.branch_id, v_developer.email,
      v_developer.full_name, 'developer', 'active'
    );
  end if;
end;
$$;

create or replace function public.has_employee_module_access(p_module_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
    public.is_developer()
    and p_module_key in (
      'dashboard', 'pos', 'products', 'inventory',
      'transactions', 'employees', 'reports', 'settings'
    )
  ) or exists (
    select 1
    from public.employee_profiles as ep
    join public.employee_module_permissions as emp on emp.user_id = ep.user_id
    where ep.user_id = auth.uid()
      and ep.status = 'active'
      and emp.module_key = p_module_key
      and emp.enabled
  )
$$;

create or replace function public.is_branch_manager(p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
    public.is_developer()
    and exists (select 1 from public.branches where id = p_branch_id)
  ) or exists (
    select 1
    from public.employee_profiles as ep
    where ep.user_id = auth.uid()
      and ep.branch_id = p_branch_id
      and ep.role = 'manager'
      and ep.status = 'active'
  )
$$;

create table public.system_logs (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_name_snapshot text not null,
  action text not null,
  module text not null,
  resource_type text not null,
  resource_id text,
  description text not null,
  status text not null check (status in ('success', 'warning', 'error')),
  severity text not null check (severity in ('info', 'warning', 'error')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object')
);

create index system_logs_occurred_at_id_idx
  on public.system_logs (occurred_at desc, id desc);
create index system_logs_module_action_occurred_idx
  on public.system_logs (module, action, occurred_at desc);
create index system_logs_actor_occurred_idx
  on public.system_logs (actor_user_id, occurred_at desc);

alter table public.system_logs enable row level security;

create policy system_logs_read_developer
on public.system_logs
for select to authenticated
using (public.is_developer());

revoke all on public.system_logs from public, anon, authenticated;
grant select on public.system_logs to authenticated;

create function public.write_system_log(
  p_actor_user_id uuid,
  p_action text,
  p_module text,
  p_resource_type text,
  p_resource_id text,
  p_description text,
  p_status text,
  p_severity text,
  p_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_name text;
  v_log_id uuid;
begin
  select ep.full_name into v_actor_name
  from public.employee_profiles as ep
  where ep.user_id = p_actor_user_id;

  insert into public.system_logs (
    actor_user_id, actor_name_snapshot, action, module, resource_type,
    resource_id, description, status, severity, details
  )
  values (
    p_actor_user_id,
    coalesce(v_actor_name, case when p_actor_user_id is null then 'System' else 'Employee' end),
    p_action, p_module, p_resource_type, p_resource_id, p_description,
    p_status, p_severity, coalesce(p_details, '{}'::jsonb)
  )
  returning id into v_log_id;

  return v_log_id;
end;
$$;

create function public.record_system_event(
  p_action text,
  p_module text,
  p_resource_type text,
  p_resource_id text default null,
  p_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_user_id uuid := auth.uid();
  v_description text;
  v_status text;
  v_severity text;
  v_details jsonb := '{}'::jsonb;
begin
  if v_actor_user_id is null then
    raise exception 'An authenticated user is required';
  end if;
  if p_action is null
     or p_action not in ('login', 'logout', 'sync_started', 'sync_succeeded', 'sync_failed')
     or p_module is null
     or p_resource_type is null then
    raise exception 'Unsupported application event';
  end if;
  if jsonb_typeof(coalesce(p_details, '{}'::jsonb)) is distinct from 'object'
     or exists (
       select 1
       from jsonb_object_keys(coalesce(p_details, '{}'::jsonb)) as entry(key)
       where entry.key not in ('error_code', 'pending_count')
     )
     or length(coalesce(p_details->>'error_code', '')) > 80
     or coalesce(p_details->>'error_code', '') !~ '^[A-Za-z0-9._-]*$'
     or coalesce(p_details->>'pending_count', '') !~ '^[0-9]*$'
     or (
       p_details ? 'pending_count'
       and coalesce((p_details->>'pending_count')::integer, -1) < 0
     ) then
    raise exception 'Invalid application event';
  end if;

  if p_action in ('login', 'logout') then
    if p_module <> 'auth' or p_resource_type <> 'session' or p_resource_id is not null then
      raise exception 'Invalid authentication event';
    end if;
    v_description := case when p_action = 'login' then 'User signed in.' else 'User signed out.' end;
    v_status := 'success';
    v_severity := 'info';
  else
    if p_module <> 'sync' or p_resource_type <> 'offline_order'
       or p_resource_id is null or length(p_resource_id) > 80
       or p_resource_id !~* '^[0-9a-f-]{36}$' then
      raise exception 'Invalid synchronization event';
    end if;
    v_description := case p_action
      when 'sync_started' then 'Offline order synchronization started.'
      when 'sync_succeeded' then 'Offline order synchronized successfully.'
      else 'Offline order synchronization failed.'
    end;
    v_status := case p_action when 'sync_failed' then 'error' else 'success' end;
    v_severity := case p_action when 'sync_failed' then 'error' else 'info' end;
    v_details := jsonb_strip_nulls(jsonb_build_object(
      'error_code', nullif(p_details->>'error_code', ''),
      'pending_count', nullif(p_details->>'pending_count', '')::integer
    ));
  end if;

  return public.write_system_log(
    v_actor_user_id,
    p_action,
    p_module,
    btrim(p_resource_type),
    nullif(btrim(p_resource_id), ''),
    v_description,
    v_status,
    v_severity,
    v_details
  );
end;
$$;

create function public.log_business_table_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_user_id uuid := auth.uid();
  v_action text;
  v_module text;
  v_resource_type text := tg_table_name;
  v_resource_id text;
  v_description text;
  v_status text := 'success';
  v_severity text := 'info';
  v_details jsonb := '{}'::jsonb;
  v_record jsonb;
  v_item_name text;
begin
  if tg_op = 'DELETE' then
    v_record := to_jsonb(old);
  else
    v_record := to_jsonb(new);
  end if;

  if v_actor_user_id is null then
    select d.user_id into v_actor_user_id
    from public.developer_account as d
    limit 1;
  end if;

  case tg_table_name
    when 'products' then
      v_module := 'products';
      v_resource_id := v_record->>'id';
      if tg_op = 'INSERT' then
        v_action := 'created';
        v_description := 'Product "' || coalesce(v_record->>'name', 'unnamed') || '" was created.';
      else
        v_action := 'updated';
        v_description := 'Product "' || coalesce(v_record->>'name', 'unnamed') || '" was updated.';
      end if;
      v_details := jsonb_build_object(
        'name', v_record->>'name',
        'category', v_record->>'category',
        'availability', v_record->>'is_available',
        'status', v_record->>'status'
      );
    when 'product_variant_prices' then
      if tg_op <> 'INSERT' then
        return new;
      end if;
      v_module := 'products';
      v_action := 'price_changed';
      v_resource_id := v_record->>'variant_id';
      v_resource_type := 'product_variant';
      v_description := 'A product variant price was set to ' || coalesce(v_record->>'price_minor_units', '0') || ' minor units.';
      v_details := jsonb_build_object(
        'price_minor_units', v_record->>'price_minor_units',
        'price_version_id', v_record->>'id'
      );
    when 'inventory_movements' then
      v_module := 'inventory';
      v_action := 'stock_adjusted';
      v_resource_id := v_record->>'inventory_item_id';
      v_resource_type := 'inventory_item';
      v_status := 'success';
      v_description := 'Inventory stock was adjusted: ' || coalesce(v_record->>'type', 'unknown') || ' (' ||
        coalesce(v_record->>'quantity_delta', '0') || ').';
      v_details := jsonb_build_object(
        'movement_type', v_record->>'type',
        'quantity_delta', v_record->>'quantity_delta',
        'reason', v_record->>'reason'
      );
    when 'orders' then
      v_module := 'transactions';
      v_resource_id := v_record->>'id';
      if tg_op = 'INSERT' then
        v_action := 'completed';
        v_description := 'Order-' || lpad(coalesce(v_record->>'order_number_seq', '0'), 4, '0') || ' was completed.';
      else
        v_action := 'voided';
        v_status := 'warning';
        v_severity := 'warning';
        v_description := 'An order was voided. Reason: ' || coalesce(v_record->>'void_reason', 'not specified') || '.';
      end if;
      v_details := jsonb_build_object(
        'order_number_seq', v_record->>'order_number_seq',
        'order_type', v_record->>'order_type',
        'total_minor_units', v_record->>'total_minor_units',
        'status', v_record->>'status'
      );
    when 'refunds' then
      v_module := 'transactions';
      v_action := 'refunded';
      v_resource_id := v_record->>'order_id';
      v_resource_type := 'order';
      v_status := 'warning';
      v_severity := 'warning';
      v_description := 'A cash refund was recorded for ' || coalesce(v_record->>'amount_minor_units', '0') || ' minor units.';
      v_details := jsonb_build_object(
        'refund_id', v_record->>'id',
        'amount_minor_units', v_record->>'amount_minor_units',
        'reason', v_record->>'reason'
      );
    when 'employee_profiles' then
      v_module := 'employees';
      v_resource_id := v_record->>'user_id';
      v_resource_type := 'employee';
      if tg_op = 'INSERT' then
        v_action := 'account_created';
        v_description := 'An employee account was created for ' || coalesce(v_record->>'full_name', 'an employee') || '.';
      elsif old.status is distinct from new.status then
        v_action := case when new.status = 'active' then 'account_activated' else 'account_deactivated' end;
        v_status := case when new.status = 'active' then 'success' else 'warning' end;
        v_severity := case when new.status = 'active' then 'info' else 'warning' end;
        v_description := 'Employee account ' || coalesce(new.status, 'updated') || ': ' || coalesce(new.full_name, 'employee') || '.';
      elsif old.role is distinct from new.role then
        v_action := 'role_changed';
        v_description := 'Employee role changed to ' || coalesce(new.role, 'unknown') || '.';
      else
        v_action := 'account_updated';
        v_description := 'Employee account details were updated.';
      end if;
      v_details := jsonb_build_object(
        'full_name', v_record->>'full_name',
        'role', v_record->>'role',
        'status', v_record->>'status'
      );
    when 'employee_module_permissions' then
      v_module := 'employees';
      v_resource_id := v_record->>'user_id';
      v_resource_type := 'employee';
      if tg_op = 'DELETE' then
        v_action := 'permission_revoked';
        v_status := 'warning';
        v_severity := 'warning';
        v_description := 'Module permission was revoked: ' || coalesce(v_record->>'module_key', 'unknown') || '.';
      else
        v_action := case when v_record->>'enabled' = 'true' then 'permission_granted' else 'permission_revoked' end;
        v_description := 'Module permission ' || case when v_record->>'enabled' = 'true' then 'granted: ' else 'revoked: ' end ||
          coalesce(v_record->>'module_key', 'unknown') || '.';
      end if;
      v_details := jsonb_build_object('module_key', v_record->>'module_key', 'enabled', v_record->>'enabled');
    when 'branch_settings' then
      v_module := 'settings';
      v_resource_id := v_record->>'branch_id';
      v_resource_type := 'branch_settings';
      v_action := 'settings_updated';
      v_description := 'Shop, receipt, or general settings were updated.';
      v_details := jsonb_build_object(
        'currency_code', v_record->>'currency_code',
        'timezone', v_record->>'timezone',
        'language', v_record->>'language'
      );
    when 'branches' then
      v_module := 'settings';
      v_resource_id := v_record->>'id';
      v_resource_type := 'branch';
      v_action := 'shop_information_updated';
      v_description := 'Shop information was updated.';
      v_details := jsonb_build_object('name', v_record->>'name');
    else
      if tg_op = 'DELETE' then
        return old;
      end if;
      return new;
  end case;

  if tg_table_name = 'inventory_movements' then
    select i.name into v_item_name
    from public.inventory_items as i
    where i.id = (v_record->>'inventory_item_id')::uuid;
    v_description := coalesce(v_item_name, 'Inventory item') || ': ' || v_description;
  end if;

  perform public.write_system_log(
    v_actor_user_id, v_action, v_module, v_resource_type, v_resource_id,
    v_description, v_status, v_severity, v_details
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger system_log_products
after insert or update on public.products
for each row execute function public.log_business_table_change();

create trigger system_log_product_prices
after insert on public.product_variant_prices
for each row execute function public.log_business_table_change();

create trigger system_log_inventory_movements
after insert on public.inventory_movements
for each row execute function public.log_business_table_change();

create trigger system_log_orders
after insert or update of status on public.orders
for each row execute function public.log_business_table_change();

create trigger system_log_refunds
after insert on public.refunds
for each row execute function public.log_business_table_change();

create trigger system_log_employee_profiles
after insert or update on public.employee_profiles
for each row execute function public.log_business_table_change();

create trigger system_log_employee_permissions
after insert or update or delete on public.employee_module_permissions
for each row execute function public.log_business_table_change();

create trigger system_log_branch_settings
after update on public.branch_settings
for each row execute function public.log_business_table_change();

create trigger system_log_branches
after update on public.branches
for each row execute function public.log_business_table_change();

revoke all on function public.write_system_log(uuid, text, text, text, text, text, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.record_system_event(text, text, text, text, jsonb)
  from public, anon;
revoke all on function public.log_business_table_change() from public, anon, authenticated;
grant execute on function public.record_system_event(text, text, text, text, jsonb)
  to authenticated;
