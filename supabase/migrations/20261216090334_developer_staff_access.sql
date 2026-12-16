create table public.employee_module_permissions (
  user_id uuid not null references public.employee_profiles(user_id) on delete cascade,
  module_key text not null check (module_key in (
    'dashboard',
    'pos',
    'products',
    'inventory',
    'transactions',
    'employees',
    'reports',
    'settings'
  )),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, module_key)
);

create index employee_module_permissions_enabled_idx
  on public.employee_module_permissions (module_key, user_id)
  where enabled;

create trigger employee_module_permissions_touch_updated_at
before update on public.employee_module_permissions
for each row execute function public.touch_updated_at();

alter table public.employee_module_permissions enable row level security;

create function public.is_developer()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt()->'app_metadata'->>'is_developer' = 'true', false)
$$;

create function public.has_employee_module_access(p_module_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employee_profiles as ep
    join public.employee_module_permissions as emp
      on emp.user_id = ep.user_id
    where ep.user_id = auth.uid()
      and ep.status = 'active'
      and emp.module_key = p_module_key
      and emp.enabled
  )
$$;

revoke all on function public.is_developer() from public, anon;
revoke all on function public.has_employee_module_access(text) from public, anon;
grant execute on function public.is_developer() to authenticated;
grant execute on function public.has_employee_module_access(text) to authenticated;

grant select on public.employee_module_permissions to authenticated;

create policy employee_module_permissions_read_allowed
on public.employee_module_permissions
for select to authenticated
using (user_id = auth.uid() or public.is_developer());

drop policy employee_profiles_read_allowed on public.employee_profiles;
create policy employee_profiles_read_allowed
on public.employee_profiles
for select to authenticated
using (
  user_id = auth.uid()
  or public.is_developer()
  or (
    public.is_branch_manager(branch_id)
    and public.has_employee_module_access('employees')
  )
);

drop policy branches_read_current on public.branches;
create policy branches_read_current on public.branches
for select to authenticated
using (
  id = public.current_employee_branch_id()
  and (
    public.has_employee_module_access('settings')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
);

drop policy branches_update_manager on public.branches;
create policy branches_update_manager on public.branches
for update to authenticated
using (
  public.is_branch_manager(id)
  and public.has_employee_module_access('settings')
)
with check (
  public.is_branch_manager(id)
  and public.has_employee_module_access('settings')
);

drop policy branch_settings_read_current on public.branch_settings;
create policy branch_settings_read_current on public.branch_settings
for select to authenticated
using (
  branch_id = public.current_employee_branch_id()
  and (
    public.has_employee_module_access('settings')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
);

drop policy branch_settings_insert_manager on public.branch_settings;
create policy branch_settings_insert_manager on public.branch_settings
for insert to authenticated
with check (
  public.is_branch_manager(branch_id)
  and public.has_employee_module_access('settings')
);

drop policy branch_settings_update_manager on public.branch_settings;
create policy branch_settings_update_manager on public.branch_settings
for update to authenticated
using (
  public.is_branch_manager(branch_id)
  and public.has_employee_module_access('settings')
)
with check (
  public.is_branch_manager(branch_id)
  and public.has_employee_module_access('settings')
);

drop policy products_read_branch on public.products;
create policy products_read_branch on public.products
for select to authenticated
using (
  branch_id = public.current_employee_branch_id()
  and (
    public.has_employee_module_access('pos')
    or public.has_employee_module_access('products')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
);

drop policy product_option_groups_read_branch on public.product_option_groups;
create policy product_option_groups_read_branch on public.product_option_groups
for select to authenticated
using (
  (
    public.has_employee_module_access('pos')
    or public.has_employee_module_access('products')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
  and exists (
    select 1
    from public.products as p
    where p.id = product_id
      and p.branch_id = public.current_employee_branch_id()
  )
);

drop policy product_option_values_read_branch on public.product_option_values;
create policy product_option_values_read_branch on public.product_option_values
for select to authenticated
using (
  (
    public.has_employee_module_access('pos')
    or public.has_employee_module_access('products')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
  and exists (
    select 1
    from public.product_option_groups as g
    join public.products as p on p.id = g.product_id
    where g.id = group_id
      and p.branch_id = public.current_employee_branch_id()
  )
);

drop policy product_variants_read_branch on public.product_variants;
create policy product_variants_read_branch on public.product_variants
for select to authenticated
using (
  (
    public.has_employee_module_access('pos')
    or public.has_employee_module_access('products')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
  and exists (
    select 1
    from public.products as p
    where p.id = product_id
      and p.branch_id = public.current_employee_branch_id()
  )
);

drop policy product_variant_options_read_branch on public.product_variant_options;
create policy product_variant_options_read_branch on public.product_variant_options
for select to authenticated
using (
  (
    public.has_employee_module_access('pos')
    or public.has_employee_module_access('products')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
  and exists (
    select 1
    from public.product_variants as v
    join public.products as p on p.id = v.product_id
    where v.id = variant_id
      and p.branch_id = public.current_employee_branch_id()
  )
);

drop policy product_variant_prices_read_branch on public.product_variant_prices;
create policy product_variant_prices_read_branch on public.product_variant_prices
for select to authenticated
using (
  (
    public.has_employee_module_access('pos')
    or public.has_employee_module_access('products')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
  and exists (
    select 1
    from public.product_variants as v
    join public.products as p on p.id = v.product_id
    where v.id = variant_id
      and p.branch_id = public.current_employee_branch_id()
  )
);

drop policy orders_read_branch on public.orders;
create policy orders_read_branch on public.orders
for select to authenticated
using (
  branch_id = public.current_employee_branch_id()
  and (
    public.has_employee_module_access('pos')
    or public.has_employee_module_access('transactions')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
);

drop policy order_items_read_branch on public.order_items;
create policy order_items_read_branch on public.order_items
for select to authenticated
using (
  (
    public.has_employee_module_access('pos')
    or public.has_employee_module_access('transactions')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
  and exists (
    select 1
    from public.orders as o
    where o.id = order_id
      and o.branch_id = public.current_employee_branch_id()
  )
);

drop policy payments_read_branch on public.payments;
create policy payments_read_branch on public.payments
for select to authenticated
using (
  (
    public.has_employee_module_access('pos')
    or public.has_employee_module_access('transactions')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
  and exists (
    select 1
    from public.orders as o
    where o.id = order_id
      and o.branch_id = public.current_employee_branch_id()
  )
);

drop policy refunds_read_branch on public.refunds;
create policy refunds_read_branch on public.refunds
for select to authenticated
using (
  (
    public.has_employee_module_access('transactions')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
  and exists (
    select 1
    from public.orders as o
    where o.id = order_id
      and o.branch_id = public.current_employee_branch_id()
  )
);

drop policy refund_items_read_branch on public.refund_items;
create policy refund_items_read_branch on public.refund_items
for select to authenticated
using (
  (
    public.has_employee_module_access('transactions')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
  and exists (
    select 1
    from public.refunds as r
    join public.orders as o on o.id = r.order_id
    where r.id = refund_id
      and o.branch_id = public.current_employee_branch_id()
  )
);

drop policy inventory_items_read_branch on public.inventory_items;
create policy inventory_items_read_branch on public.inventory_items
for select to authenticated
using (
  branch_id = public.current_employee_branch_id()
  and (
    public.has_employee_module_access('inventory')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
);

drop policy inventory_movements_read_branch on public.inventory_movements;
create policy inventory_movements_read_branch on public.inventory_movements
for select to authenticated
using (
  branch_id = public.current_employee_branch_id()
  and (
    public.has_employee_module_access('inventory')
    or public.has_employee_module_access('dashboard')
    or public.has_employee_module_access('reports')
  )
);

drop policy product_images_read_branch on storage.objects;
create policy product_images_read_branch on storage.objects
for select to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_employee_branch_id()::text
  and (
    public.has_employee_module_access('pos')
    or public.has_employee_module_access('products')
    or public.has_employee_module_access('dashboard')
  )
);

drop policy product_images_insert_manager on storage.objects;
create policy product_images_insert_manager on storage.objects
for insert to authenticated
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_employee_branch_id()::text
  and public.is_branch_manager(public.current_employee_branch_id())
  and public.has_employee_module_access('products')
);

drop policy product_images_update_manager on storage.objects;
create policy product_images_update_manager on storage.objects
for update to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_employee_branch_id()::text
  and public.is_branch_manager(public.current_employee_branch_id())
  and public.has_employee_module_access('products')
)
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_employee_branch_id()::text
  and public.is_branch_manager(public.current_employee_branch_id())
  and public.has_employee_module_access('products')
);

drop policy product_images_delete_manager on storage.objects;
create policy product_images_delete_manager on storage.objects
for delete to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_employee_branch_id()::text
  and public.is_branch_manager(public.current_employee_branch_id())
  and public.has_employee_module_access('products')
);

alter function public.save_product_catalog_item(jsonb) rename to save_product_catalog_item_core;
alter function public.create_inventory_item(uuid, text, text, text, numeric, numeric) rename to create_inventory_item_core;
alter function public.adjust_inventory_stock(uuid, uuid, text, numeric, text, text) rename to adjust_inventory_stock_core;
alter function public.sync_completed_order(uuid, text, uuid, timestamptz, jsonb, bigint) rename to sync_completed_order_core;
alter function public.record_refund(uuid, uuid, bigint, text, jsonb) rename to record_refund_core;
alter function public.void_order(uuid, uuid, text) rename to void_order_core;

revoke all on function public.save_product_catalog_item_core(jsonb) from public, anon, authenticated;
revoke all on function public.create_inventory_item_core(uuid, text, text, text, numeric, numeric) from public, anon, authenticated;
revoke all on function public.adjust_inventory_stock_core(uuid, uuid, text, numeric, text, text) from public, anon, authenticated;
revoke all on function public.sync_completed_order_core(uuid, text, uuid, timestamptz, jsonb, bigint) from public, anon, authenticated;
revoke all on function public.record_refund_core(uuid, uuid, bigint, text, jsonb) from public, anon, authenticated;
revoke all on function public.void_order_core(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.save_employee_profile(uuid, text, text, text) from public, anon, authenticated;

create function public.save_product_catalog_item(p_product jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_employee_module_access('products') then
    raise exception 'Product module access is required';
  end if;
  return public.save_product_catalog_item_core(p_product);
end;
$$;

create function public.create_inventory_item(
  p_item_id uuid,
  p_name text,
  p_category text,
  p_unit text,
  p_opening_quantity numeric,
  p_minimum_quantity numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_employee_module_access('inventory') then
    raise exception 'Inventory module access is required';
  end if;
  return public.create_inventory_item_core(
    p_item_id, p_name, p_category, p_unit, p_opening_quantity, p_minimum_quantity
  );
end;
$$;

create function public.adjust_inventory_stock(
  p_movement_id uuid,
  p_inventory_item_id uuid,
  p_type text,
  p_quantity numeric,
  p_reason text,
  p_remarks text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_employee_module_access('inventory') then
    raise exception 'Inventory module access is required';
  end if;
  return public.adjust_inventory_stock_core(
    p_movement_id, p_inventory_item_id, p_type, p_quantity, p_reason, p_remarks
  );
end;
$$;

create function public.sync_completed_order(
  p_order_id uuid,
  p_order_type text,
  p_device_id uuid,
  p_client_created_at timestamptz,
  p_lines jsonb,
  p_amount_tendered_minor_units bigint
)
returns table (order_id uuid, order_number_seq bigint, total_minor_units bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_employee_module_access('pos') then
    raise exception 'Point of Sale module access is required';
  end if;
  return query
  select *
  from public.sync_completed_order_core(
    p_order_id,
    p_order_type,
    p_device_id,
    p_client_created_at,
    p_lines,
    p_amount_tendered_minor_units
  );
end;
$$;

create function public.record_refund(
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
    p_refund_id, p_order_id, p_amount_minor_units, p_reason, p_items
  );
end;
$$;

create function public.void_order(
  p_order_id uuid,
  p_refund_id uuid,
  p_reason text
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
  return public.void_order_core(p_order_id, p_refund_id, p_reason);
end;
$$;

create function public.validate_employee_module_permissions(p_module_keys jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if jsonb_typeof(p_module_keys) is distinct from 'array' then
    raise exception 'Module permissions must be an array';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_module_keys) as entry(value)
    where jsonb_typeof(entry.value) is distinct from 'string'
       or entry.value #>> '{}' not in (
         'dashboard', 'pos', 'products', 'inventory',
         'transactions', 'employees', 'reports', 'settings'
       )
  ) then
    raise exception 'Module permissions contain an unsupported module';
  end if;
  if exists (
    select entry.value #>> '{}'
    from jsonb_array_elements(p_module_keys) as entry(value)
    group by entry.value #>> '{}'
    having count(*) > 1
  ) then
    raise exception 'Module permissions cannot contain duplicates';
  end if;
end;
$$;

create function public.developer_create_employee_profile(
  p_user_id uuid,
  p_branch_id uuid,
  p_full_name text,
  p_role text,
  p_module_keys jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Server account service access is required';
  end if;
  if p_user_id is null or p_branch_id is null
     or nullif(btrim(p_full_name), '') is null
     or p_role not in ('manager', 'cashier', 'barista') then
    raise exception 'Invalid employee profile details';
  end if;
  perform public.validate_employee_module_permissions(p_module_keys);

  select u.email
  into v_email
  from auth.users as u
  where u.id = p_user_id
    and coalesce(u.raw_app_meta_data->>'is_developer', 'false') <> 'true';
  if v_email is null then
    raise exception 'A non-developer Auth user is required';
  end if;
  if p_role <> 'manager' and not exists (
    select 1
    from public.employee_profiles as manager
    where manager.branch_id = p_branch_id
      and manager.role = 'manager'
      and manager.status = 'active'
  ) then
    raise exception 'Create the branch manager before inviting staff';
  end if;

  insert into public.employee_profiles (
    user_id, branch_id, email, full_name, role, status
  )
  values (
    p_user_id, p_branch_id, lower(v_email), btrim(p_full_name), p_role, 'active'
  );

  insert into public.employee_module_permissions (user_id, module_key, enabled)
  select p_user_id, entry.value #>> '{}', true
  from jsonb_array_elements(p_module_keys) as entry(value);

  return p_user_id;
end;
$$;

create function public.developer_update_employee_profile(
  p_user_id uuid,
  p_full_name text,
  p_role text,
  p_module_keys jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Server account service access is required';
  end if;
  if p_user_id is null
     or nullif(btrim(p_full_name), '') is null
     or p_role not in ('manager', 'cashier', 'barista') then
    raise exception 'Invalid employee profile details';
  end if;
  perform public.validate_employee_module_permissions(p_module_keys);

  update public.employee_profiles as ep
  set full_name = btrim(p_full_name),
      role = p_role,
      updated_at = now()
  where ep.user_id = p_user_id
    and not exists (
      select 1
      from auth.users as u
      where u.id = ep.user_id
        and coalesce(u.raw_app_meta_data->>'is_developer', 'false') = 'true'
    );
  if not found then
    raise exception 'Employee profile was not found or is protected';
  end if;

  delete from public.employee_module_permissions
  where user_id = p_user_id;

  insert into public.employee_module_permissions (user_id, module_key, enabled)
  select p_user_id, entry.value #>> '{}', true
  from jsonb_array_elements(p_module_keys) as entry(value);

  return p_user_id;
end;
$$;

revoke all on function public.validate_employee_module_permissions(jsonb) from public, anon, authenticated;
revoke all on function public.developer_create_employee_profile(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.developer_update_employee_profile(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.developer_create_employee_profile(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function public.developer_update_employee_profile(uuid, text, text, jsonb) to service_role;

revoke all on function public.save_product_catalog_item(jsonb) from public, anon;
revoke all on function public.create_inventory_item(uuid, text, text, text, numeric, numeric) from public, anon;
revoke all on function public.adjust_inventory_stock(uuid, uuid, text, numeric, text, text) from public, anon;
revoke all on function public.sync_completed_order(uuid, text, uuid, timestamptz, jsonb, bigint) from public, anon;
revoke all on function public.record_refund(uuid, uuid, bigint, text, jsonb) from public, anon;
revoke all on function public.void_order(uuid, uuid, text) from public, anon;

grant execute on function public.save_product_catalog_item(jsonb) to authenticated;
grant execute on function public.create_inventory_item(uuid, text, text, text, numeric, numeric) to authenticated;
grant execute on function public.adjust_inventory_stock(uuid, uuid, text, numeric, text, text) to authenticated;
grant execute on function public.sync_completed_order(uuid, text, uuid, timestamptz, jsonb, bigint) to authenticated;
grant execute on function public.record_refund(uuid, uuid, bigint, text, jsonb) to authenticated;
grant execute on function public.void_order(uuid, uuid, text) to authenticated;

create table public.developer_account (
  singleton boolean primary key not null default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.developer_account enable row level security;
revoke all on public.developer_account from public, anon, authenticated;
grant all on public.developer_account to service_role;

create function public.claim_developer_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Server account service access is required';
  end if;
  if p_user_id is null or not exists (
    select 1 from auth.users as u where u.id = p_user_id
  ) then
    raise exception 'A valid Auth user is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('coffee-shop-pos-developer-account', 0));

  if exists (
    select 1
    from auth.users as u
    where u.id <> p_user_id
      and coalesce(u.raw_app_meta_data->>'is_developer', 'false') = 'true'
  ) then
    raise exception 'A Developer account already exists';
  end if;

  insert into public.developer_account (singleton, user_id)
  values (true, p_user_id)
  on conflict (singleton) do update
    set user_id = excluded.user_id
    where public.developer_account.user_id = excluded.user_id;

  if not found then
    raise exception 'A Developer account has already been provisioned';
  end if;
end;
$$;

create function public.release_developer_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Server account service access is required';
  end if;
  delete from public.developer_account
  where singleton and user_id = p_user_id;
end;
$$;

revoke all on function public.claim_developer_account(uuid) from public, anon, authenticated;
revoke all on function public.release_developer_account(uuid) from public, anon, authenticated;
grant execute on function public.claim_developer_account(uuid) to service_role;
grant execute on function public.release_developer_account(uuid) to service_role;
