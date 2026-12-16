create sequence public.order_number_seq as bigint start with 1 increment by 1 no cycle;

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  address text not null default '',
  contact_number text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.branch_settings (
  branch_id uuid primary key references public.branches(id) on delete cascade,
  currency_code text not null default 'PHP' check (currency_code ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Manila',
  language text not null default 'en-PH',
  receipt_header text not null default '',
  receipt_footer text not null default '',
  updated_at timestamptz not null default now()
);

create table public.employee_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  email text not null,
  full_name text not null check (length(btrim(full_name)) > 0),
  role text not null check (role in ('manager', 'cashier', 'barista')),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index employee_profiles_email_lower_uidx on public.employee_profiles (lower(email));
create index employee_profiles_branch_role_idx on public.employee_profiles (branch_id, role, status);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  description text not null default '',
  category text not null check (category in (
    'Rice Bowls',
    'Coffee',
    'Signature Fusion Drinks',
    'Non-Coffee Refreshments',
    'Snacks & Bites',
    'Desserts'
  )),
  is_available boolean not null default true,
  status text not null default 'active' check (status in ('active', 'archived')),
  image_storage_path text,
  image_fit text not null default 'contain' check (image_fit in ('contain', 'cover')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index products_branch_name_lower_uidx on public.products (branch_id, lower(name));
create index products_pos_lookup_idx on public.products (branch_id, category, is_available, status);

create table public.product_option_groups (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  position integer not null default 0 check (position >= 0),
  is_required boolean not null default true check (is_required),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index product_option_groups_active_name_uidx
  on public.product_option_groups (product_id, lower(name)) where is_active;
create index product_option_groups_product_position_idx
  on public.product_option_groups (product_id, position) where is_active;

create table public.product_option_values (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.product_option_groups(id) on delete restrict,
  value text not null check (length(btrim(value)) > 0),
  position integer not null default 0 check (position >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (group_id, id)
);

create unique index product_option_values_active_value_uidx
  on public.product_option_values (group_id, lower(value)) where is_active;
create index product_option_values_group_position_idx
  on public.product_option_values (group_id, position) where is_active;

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  option_signature jsonb not null default '{}'::jsonb
    check (jsonb_typeof(option_signature) = 'object'),
  sku text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index product_variants_active_signature_uidx
  on public.product_variants (product_id, option_signature) where is_active;
create index product_variants_product_idx
  on public.product_variants (product_id) where is_active;

create table public.product_variant_options (
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  option_group_id uuid not null references public.product_option_groups(id) on delete restrict,
  option_value_id uuid not null,
  primary key (variant_id, option_group_id),
  foreign key (option_group_id, option_value_id)
    references public.product_option_values(group_id, id) on delete restrict
);

create table public.product_variant_prices (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  price_minor_units bigint not null check (price_minor_units >= 0),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid references public.employee_profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  check (valid_until is null or valid_until > valid_from)
);

create unique index product_variant_prices_current_uidx
  on public.product_variant_prices (variant_id) where valid_until is null;
create index product_variant_prices_version_idx
  on public.product_variant_prices (variant_id, valid_from desc);

create table public.orders (
  id uuid primary key,
  order_number_seq bigint unique,
  branch_id uuid not null references public.branches(id) on delete restrict,
  cashier_id uuid references public.employee_profiles(user_id) on delete set null,
  cashier_name_snapshot text not null,
  device_id uuid not null,
  order_type text not null check (order_type in ('dine_in', 'takeout')),
  status text not null default 'completed' check (status in ('completed', 'voided')),
  client_created_at timestamptz not null,
  received_at timestamptz not null default now(),
  completed_at timestamptz not null default now(),
  total_minor_units bigint not null check (total_minor_units >= 0),
  sync_payload_hash text not null,
  voided_at timestamptz,
  voided_by uuid references public.employee_profiles(user_id) on delete set null,
  void_reason text,
  check (
    (status = 'completed' and voided_at is null and voided_by is null and void_reason is null)
    or (status = 'voided' and voided_at is not null and void_reason is not null)
  )
);

create index orders_branch_completed_idx on public.orders (branch_id, completed_at desc);
create index orders_cashier_completed_idx on public.orders (cashier_id, completed_at desc);
create index orders_branch_type_completed_idx on public.orders (branch_id, order_type, completed_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  price_version_id uuid references public.product_variant_prices(id) on delete set null,
  product_name_snapshot text not null,
  product_description_snapshot text not null default '',
  category_snapshot text not null check (category_snapshot in (
    'Rice Bowls',
    'Coffee',
    'Signature Fusion Drinks',
    'Non-Coffee Refreshments',
    'Snacks & Bites',
    'Desserts'
  )),
  selected_options_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(selected_options_snapshot) = 'object'),
  unit_price_minor_units bigint not null check (unit_price_minor_units >= 0),
  quantity integer not null check (quantity > 0),
  line_total_minor_units bigint generated always as (unit_price_minor_units * quantity) stored
);

create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id, order_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete restrict,
  method text not null default 'cash' check (method = 'cash'),
  status text not null default 'completed' check (status in ('completed', 'voided')),
  amount_tendered_minor_units bigint not null check (amount_tendered_minor_units >= 0),
  change_minor_units bigint not null check (change_minor_units >= 0),
  paid_at timestamptz not null default now(),
  processed_by uuid references public.employee_profiles(user_id) on delete set null
);

create table public.refunds (
  id uuid primary key,
  order_id uuid not null references public.orders(id) on delete restrict,
  payment_id uuid not null references public.payments(id) on delete restrict,
  amount_minor_units bigint not null check (amount_minor_units > 0),
  method text not null default 'cash' check (method = 'cash'),
  status text not null default 'completed' check (status in ('completed', 'voided')),
  reason text not null check (length(btrim(reason)) > 0),
  processed_by uuid references public.employee_profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  payload_hash text not null
);

create index refunds_order_created_idx on public.refunds (order_id, created_at desc);

create table public.refund_items (
  refund_id uuid not null references public.refunds(id) on delete restrict,
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  amount_minor_units bigint not null check (amount_minor_units > 0),
  primary key (refund_id, order_item_id)
);

create table public.inventory_items (
  id uuid primary key,
  branch_id uuid not null references public.branches(id) on delete restrict,
  creation_payload_hash text not null,
  name text not null check (length(btrim(name)) > 0),
  category text not null check (length(btrim(category)) > 0),
  unit text not null check (length(btrim(unit)) > 0),
  current_quantity numeric(14,3) not null default 0 check (current_quantity >= 0),
  minimum_quantity numeric(14,3) not null default 0 check (minimum_quantity >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, name)
);

create index inventory_items_branch_name_idx on public.inventory_items (branch_id, name);
create index inventory_items_low_stock_idx
  on public.inventory_items (branch_id, current_quantity, minimum_quantity)
  where current_quantity <= minimum_quantity;

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid unique,
  payload_hash text,
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  branch_id uuid not null references public.branches(id) on delete restrict,
  type text not null check (type in ('stock_in', 'stock_out', 'correction')),
  quantity_delta numeric(14,3) not null,
  previous_quantity numeric(14,3) not null check (previous_quantity >= 0),
  new_quantity numeric(14,3) not null check (new_quantity >= 0),
  reason text not null check (length(btrim(reason)) > 0),
  remarks text not null default '',
  employee_id uuid references public.employee_profiles(user_id) on delete set null,
  employee_name_snapshot text not null,
  created_at timestamptz not null default now(),
  check (quantity_delta = new_quantity - previous_quantity),
  check ((idempotency_key is null) = (payload_hash is null))
);

create index inventory_movements_item_created_idx
  on public.inventory_movements (inventory_item_id, created_at desc);
create index inventory_movements_branch_created_idx
  on public.inventory_movements (branch_id, created_at desc);

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger branches_touch_updated_at
before update on public.branches
for each row execute function public.touch_updated_at();

create trigger branch_settings_touch_updated_at
before update on public.branch_settings
for each row execute function public.touch_updated_at();

create trigger employee_profiles_touch_updated_at
before update on public.employee_profiles
for each row execute function public.touch_updated_at();

create trigger products_touch_updated_at
before update on public.products
for each row execute function public.touch_updated_at();

create trigger inventory_items_touch_updated_at
before update on public.inventory_items
for each row execute function public.touch_updated_at();

create function public.current_employee_branch_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ep.branch_id
  from public.employee_profiles as ep
  where ep.user_id = auth.uid()
    and ep.status = 'active'
  limit 1
$$;

create function public.current_employee_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select ep.role
  from public.employee_profiles as ep
  where ep.user_id = auth.uid()
    and ep.status = 'active'
  limit 1
$$;

create function public.is_branch_manager(p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employee_profiles as ep
    where ep.user_id = auth.uid()
      and ep.branch_id = p_branch_id
      and ep.role = 'manager'
      and ep.status = 'active'
  )
$$;

create function public.save_employee_profile(
  p_user_id uuid,
  p_full_name text,
  p_role text,
  p_status text default 'active'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch_id uuid := public.current_employee_branch_id();
  v_email text;
begin
  if v_branch_id is null or not public.is_branch_manager(v_branch_id) then
    raise exception 'Manager access is required';
  end if;
  if p_role not in ('manager', 'cashier', 'barista') then
    raise exception 'Invalid employee role';
  end if;
  if p_status not in ('active', 'inactive') then
    raise exception 'Invalid employee status';
  end if;
  if p_full_name is null or length(btrim(p_full_name)) = 0 then
    raise exception 'Employee name is required';
  end if;

  select u.email into v_email
  from auth.users as u
  where u.id = p_user_id;

  if v_email is null then
    raise exception 'The Supabase Auth user must exist before a profile is created';
  end if;

  insert into public.employee_profiles (user_id, branch_id, email, full_name, role, status)
  values (p_user_id, v_branch_id, v_email, btrim(p_full_name), p_role, p_status)
  on conflict (user_id) do update
    set email = excluded.email,
        full_name = excluded.full_name,
        role = excluded.role,
        status = excluded.status,
        updated_at = now()
    where public.employee_profiles.branch_id = excluded.branch_id;

  if not found then
    raise exception 'Employee profile belongs to a different branch';
  end if;

  return p_user_id;
end;
$$;

create function public.save_product_catalog_item(p_product jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch_id uuid := public.current_employee_branch_id();
  v_product_id uuid;
  v_group_id uuid;
  v_variant_id uuid;
  v_group_map jsonb := '{}'::jsonb;
  v_value_map jsonb := '{}'::jsonb;
  v_option_signature jsonb;
  v_group jsonb;
  v_value jsonb;
  v_variant jsonb;
  v_options jsonb;
  v_group_name text;
  v_value_name text;
  v_group_count integer := 0;
  v_price bigint;
  v_now timestamptz;
begin
  if v_branch_id is null or not public.is_branch_manager(v_branch_id) then
    raise exception 'Manager access is required';
  end if;
  if jsonb_typeof(p_product) is distinct from 'object' then
    raise exception 'Product payload must be an object';
  end if;
  if nullif(btrim(p_product->>'name'), '') is null then
    raise exception 'Product name is required';
  end if;
  if p_product->>'category' not in (
    'Rice Bowls', 'Coffee', 'Signature Fusion Drinks',
    'Non-Coffee Refreshments', 'Snacks & Bites', 'Desserts'
  ) then
    raise exception 'Invalid product category';
  end if;
  if coalesce(p_product->>'image_fit', 'contain') not in ('contain', 'cover') then
    raise exception 'Invalid image fit';
  end if;
  if coalesce(p_product->>'status', 'active') not in ('active', 'archived') then
    raise exception 'Invalid product status';
  end if;
  if jsonb_typeof(coalesce(p_product->'option_groups', '[]'::jsonb)) is distinct from 'array'
     or jsonb_typeof(p_product->'variants') is distinct from 'array'
     or jsonb_array_length(coalesce(p_product->'variants', '[]'::jsonb)) = 0 then
    raise exception 'Product option groups and variants must be arrays, with at least one variant';
  end if;

  v_now := clock_timestamp();
  if nullif(p_product->>'id', '') is null then
    v_product_id := gen_random_uuid();
    insert into public.products (
      id, branch_id, name, description, category, is_available, status,
      image_storage_path, image_fit
    )
    values (
      v_product_id, v_branch_id, btrim(p_product->>'name'),
      coalesce(p_product->>'description', ''), p_product->>'category',
      coalesce((p_product->>'is_available')::boolean, true),
      coalesce(p_product->>'status', 'active'),
      nullif(p_product->>'image_storage_path', ''),
      coalesce(p_product->>'image_fit', 'contain')
    );
  else
    v_product_id := (p_product->>'id')::uuid;
    perform 1
    from public.products
    where id = v_product_id and branch_id = v_branch_id
    for update;
    if not found then
      raise exception 'Product was not found in the current branch';
    end if;
    v_now := clock_timestamp();

    update public.products
    set name = btrim(p_product->>'name'),
        description = coalesce(p_product->>'description', ''),
        category = p_product->>'category',
        is_available = coalesce((p_product->>'is_available')::boolean, true),
        status = coalesce(p_product->>'status', 'active'),
        image_storage_path = nullif(p_product->>'image_storage_path', ''),
        image_fit = coalesce(p_product->>'image_fit', 'contain')
    where id = v_product_id and branch_id = v_branch_id;
    update public.product_variant_prices
    set valid_until = v_now
    where variant_id in (
      select pv.id from public.product_variants as pv where pv.product_id = v_product_id
    ) and valid_until is null;
    update public.product_variants set is_active = false where product_id = v_product_id;
    update public.product_option_values
    set is_active = false
    where group_id in (
      select pog.id from public.product_option_groups as pog where pog.product_id = v_product_id
    );
    update public.product_option_groups set is_active = false where product_id = v_product_id;
  end if;

  for v_group in
    select value from jsonb_array_elements(coalesce(p_product->'option_groups', '[]'::jsonb))
  loop
    v_group_name := nullif(btrim(v_group->>'name'), '');
    if v_group_name is null or jsonb_typeof(v_group->'values') is distinct from 'array'
       or jsonb_array_length(v_group->'values') = 0 then
      raise exception 'Each option group requires a name and at least one value';
    end if;
    if coalesce((v_group->>'is_required')::boolean, true) is not true then
      raise exception 'Optional paid add-ons are not supported as product variants';
    end if;

    insert into public.product_option_groups (product_id, name, position)
    values (v_product_id, v_group_name, v_group_count)
    returning id into v_group_id;
    v_group_count := v_group_count + 1;
    v_group_map := v_group_map || jsonb_build_object(v_group_name, v_group_id);
    v_value_map := v_value_map || jsonb_build_object(v_group_name, '{}'::jsonb);

    for v_value in select value from jsonb_array_elements(v_group->'values')
    loop
      if jsonb_typeof(v_value) is distinct from 'string' then
        raise exception 'Option values must be strings';
      end if;
      v_value_name := nullif(btrim(v_value #>> '{}'), '');
      if v_value_name is null then
        raise exception 'Option values cannot be empty';
      end if;

      insert into public.product_option_values (group_id, value, position)
      values (
        v_group_id,
        v_value_name,
        (select count(*)::integer
         from public.product_option_values as existing_value
         where existing_value.group_id = v_group_id)
      )
      returning id into v_variant_id;

      v_value_map := jsonb_set(
        v_value_map,
        array[v_group_name],
        (v_value_map->v_group_name) || jsonb_build_object(v_value_name, v_variant_id),
        true
      );
    end loop;
  end loop;

  for v_variant in select value from jsonb_array_elements(p_product->'variants')
  loop
    v_options := coalesce(v_variant->'options', '{}'::jsonb);
    if jsonb_typeof(v_options) is distinct from 'object'
       or jsonb_object_length(v_options) <> v_group_count then
      raise exception 'Each variant must select exactly one value from every option group';
    end if;

    v_option_signature := '{}'::jsonb;
    for v_group_name in select key from jsonb_each(v_group_map)
    loop
      v_value_name := nullif(btrim(v_options->>v_group_name), '');
      if v_value_name is null or v_value_map->v_group_name->>v_value_name is null then
        raise exception 'Variant contains an invalid option value';
      end if;
      v_option_signature := v_option_signature || jsonb_build_object(v_group_name, v_value_name);
    end loop;

    v_price := nullif(v_variant->>'price_minor_units', '')::bigint;
    if v_price is null or v_price < 0 then
      raise exception 'Each variant requires a non-negative integer price';
    end if;

    insert into public.product_variants (product_id, option_signature)
    values (v_product_id, v_option_signature)
    returning id into v_variant_id;

    for v_group_name in select key from jsonb_each(v_group_map)
    loop
      v_group_id := (v_group_map->>v_group_name)::uuid;
      v_value_name := v_options->>v_group_name;
      insert into public.product_variant_options (variant_id, option_group_id, option_value_id)
      values (
        v_variant_id,
        v_group_id,
        (v_value_map->v_group_name->>v_value_name)::uuid
      );
    end loop;

    insert into public.product_variant_prices (
      variant_id, price_minor_units, valid_from, created_by
    )
    values (v_variant_id, v_price, v_now, auth.uid());
  end loop;

  return v_product_id;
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
declare
  v_branch_id uuid := public.current_employee_branch_id();
  v_employee_name text;
  v_creation_hash text;
begin
  if v_branch_id is null or not public.is_branch_manager(v_branch_id) then
    raise exception 'Manager access is required';
  end if;
  if p_item_id is null
     or nullif(btrim(p_name), '') is null
     or nullif(btrim(p_category), '') is null
     or nullif(btrim(p_unit), '') is null
     or p_opening_quantity is null
     or p_minimum_quantity is null
     or p_opening_quantity < 0
     or p_minimum_quantity < 0
     or round(p_opening_quantity, 3) <> p_opening_quantity
     or round(p_minimum_quantity, 3) <> p_minimum_quantity then
    raise exception 'Inventory item fields and non-negative quantities are required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_item_id::text, 0));
  v_creation_hash := md5(jsonb_build_object(
    'branch_id', v_branch_id,
    'name', btrim(p_name),
    'category', btrim(p_category),
    'unit', btrim(p_unit),
    'opening_quantity', p_opening_quantity,
    'minimum_quantity', p_minimum_quantity
  )::text);

  if exists (select 1 from public.inventory_items where id = p_item_id) then
    if exists (
      select 1 from public.inventory_items
      where id = p_item_id and creation_payload_hash = v_creation_hash
    ) then
      return p_item_id;
    end if;
    raise exception 'Inventory item ID already exists with different data';
  end if;

  insert into public.inventory_items (
    id, branch_id, creation_payload_hash, name, category, unit,
    current_quantity, minimum_quantity
  )
  values (
    p_item_id, v_branch_id, v_creation_hash, btrim(p_name), btrim(p_category), btrim(p_unit),
    p_opening_quantity, p_minimum_quantity
  );

  if p_opening_quantity > 0 then
    select ep.full_name into v_employee_name
    from public.employee_profiles as ep
    where ep.user_id = auth.uid();

    insert into public.inventory_movements (
      idempotency_key, payload_hash, inventory_item_id, branch_id, type,
      quantity_delta, previous_quantity, new_quantity, reason, employee_id,
      employee_name_snapshot
    )
    values (
      null, null,
      p_item_id, v_branch_id, 'correction', p_opening_quantity, 0,
      p_opening_quantity, 'Opening balance', auth.uid(), coalesce(v_employee_name, 'Unknown')
    );
  end if;

  return p_item_id;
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
declare
  v_branch_id uuid := public.current_employee_branch_id();
  v_item public.inventory_items%rowtype;
  v_new_quantity numeric(14,3);
  v_delta numeric(14,3);
  v_hash text;
  v_existing public.inventory_movements%rowtype;
  v_employee_name text;
begin
  if v_branch_id is null or not public.is_branch_manager(v_branch_id) then
    raise exception 'Manager access is required';
  end if;
  if p_movement_id is null
     or p_type is null
     or p_type not in ('stock_in', 'stock_out', 'correction')
     or p_quantity is null or p_quantity < 0
     or round(p_quantity, 3) <> p_quantity
     or nullif(btrim(p_reason), '') is null then
    raise exception 'Invalid inventory adjustment';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_movement_id::text, 0));
  v_hash := md5(jsonb_build_object(
    'inventory_item_id', p_inventory_item_id,
    'type', p_type,
    'quantity', p_quantity,
    'reason', btrim(p_reason),
    'remarks', coalesce(p_remarks, '')
  )::text);

  select * into v_existing
  from public.inventory_movements
  where idempotency_key = p_movement_id;
  if found then
    if v_existing.payload_hash <> v_hash then
      raise exception 'Movement ID was reused with different data';
    end if;
    return v_existing.id;
  end if;

  select * into v_item
  from public.inventory_items
  where id = p_inventory_item_id and branch_id = v_branch_id
  for update;
  if not found then
    raise exception 'Inventory item was not found in the current branch';
  end if;

  if p_type = 'stock_in' then
    v_new_quantity := v_item.current_quantity + p_quantity;
  elsif p_type = 'stock_out' then
    v_new_quantity := v_item.current_quantity - p_quantity;
  else
    v_new_quantity := p_quantity;
  end if;
  if v_new_quantity < 0 then
    raise exception 'Stock cannot become negative';
  end if;
  v_delta := v_new_quantity - v_item.current_quantity;

  select ep.full_name into v_employee_name
  from public.employee_profiles as ep
  where ep.user_id = auth.uid();

  update public.inventory_items
  set current_quantity = v_new_quantity
  where id = v_item.id;

  insert into public.inventory_movements (
    idempotency_key, payload_hash, inventory_item_id, branch_id, type,
    quantity_delta, previous_quantity, new_quantity, reason, remarks,
    employee_id, employee_name_snapshot
  )
  values (
    p_movement_id, v_hash, v_item.id, v_branch_id, p_type,
    v_delta, v_item.current_quantity, v_new_quantity, btrim(p_reason),
    coalesce(p_remarks, ''), auth.uid(), coalesce(v_employee_name, 'Unknown')
  )
  returning id into v_existing.id;

  return v_existing.id;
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
declare
  v_branch_id uuid := public.current_employee_branch_id();
  v_role text := public.current_employee_role();
  v_line jsonb;
  v_order public.orders%rowtype;
  v_variant public.product_variants%rowtype;
  v_price public.product_variant_prices%rowtype;
  v_product public.products%rowtype;
  v_quantity integer;
  v_unit_price bigint;
  v_total numeric := 0;
  v_order_number_seq bigint;
  v_payload_hash text;
  v_existing public.orders%rowtype;
  v_cashier_name text;
begin
  if v_branch_id is null or v_role not in ('manager', 'cashier') then
    raise exception 'Active cashier access is required';
  end if;
  if p_order_id is null or p_device_id is null
     or p_order_type not in ('dine_in', 'takeout')
     or p_client_created_at is null
     or p_client_created_at > now() + interval '5 minutes'
     or jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) = 0
     or p_amount_tendered_minor_units is null
     or p_amount_tendered_minor_units < 0 then
    raise exception 'Invalid order payload';
  end if;

  v_payload_hash := md5(jsonb_build_object(
    'order_id', p_order_id,
    'order_type', p_order_type,
    'device_id', p_device_id,
    'client_created_at', p_client_created_at,
    'lines', p_lines,
    'amount_tendered_minor_units', p_amount_tendered_minor_units
  )::text);

  perform pg_advisory_xact_lock(hashtextextended(p_order_id::text, 0));
  select * into v_existing from public.orders where id = p_order_id for update;
  if found then
    if v_existing.sync_payload_hash <> v_payload_hash
       or v_existing.branch_id <> v_branch_id
       or v_existing.cashier_id <> auth.uid()
       or v_existing.device_id <> p_device_id then
      raise exception 'Order ID was reused with a different payload';
    end if;
    return query select v_existing.id, v_existing.order_number_seq, v_existing.total_minor_units;
    return;
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    if nullif(v_line->>'product_id', '') is null
       or nullif(v_line->>'variant_id', '') is null
       or nullif(v_line->>'price_version_id', '') is null
       or nullif(v_line->>'quantity', '') is null
       or nullif(btrim(v_line->>'product_name_snapshot'), '') is null
       or jsonb_typeof(v_line->'selected_options_snapshot') is distinct from 'object' then
      raise exception 'Order line is missing required product, price, quantity, or snapshot data';
    end if;

    v_quantity := (v_line->>'quantity')::integer;
    if v_quantity <= 0 then
      raise exception 'Order line quantity must be positive';
    end if;

    select pv.* into v_variant
    from public.product_variants as pv
    join public.products as p on p.id = pv.product_id
    where pv.id = (v_line->>'variant_id')::uuid
      and pv.product_id = (v_line->>'product_id')::uuid
      and p.branch_id = v_branch_id;
    if not found then
      raise exception 'Order line variant does not belong to this branch product';
    end if;

    select * into v_product
    from public.products as p
    where p.id = v_variant.product_id and p.branch_id = v_branch_id;

    select * into v_price
    from public.product_variant_prices as pvp
    where pvp.id = (v_line->>'price_version_id')::uuid
      and pvp.variant_id = v_variant.id
      and pvp.valid_from <= p_client_created_at
      and (pvp.valid_until is null or p_client_created_at < pvp.valid_until);
    if not found then
      raise exception 'Order line price version is invalid for the client transaction time';
    end if;
    if v_line->'selected_options_snapshot' <> v_variant.option_signature then
      raise exception 'Order line options do not match the selected variant';
    end if;
    if v_line->>'category_snapshot' not in (
      'Rice Bowls', 'Coffee', 'Signature Fusion Drinks',
      'Non-Coffee Refreshments', 'Snacks & Bites', 'Desserts'
    ) then
      raise exception 'Order line category snapshot is invalid';
    end if;

    v_unit_price := v_price.price_minor_units;
    v_total := v_total + (v_unit_price::numeric * v_quantity);
    if v_total > 9223372036854775807 then
      raise exception 'Order total exceeds supported range';
    end if;
  end loop;

  if p_amount_tendered_minor_units < v_total then
    raise exception 'Cash tendered cannot be less than the order total';
  end if;

  select ep.full_name into v_cashier_name
  from public.employee_profiles as ep
  where ep.user_id = auth.uid();

  v_order_number_seq := nextval('public.order_number_seq');
  insert into public.orders (
    id, order_number_seq, branch_id, cashier_id, cashier_name_snapshot,
    device_id, order_type, status, client_created_at, total_minor_units,
    sync_payload_hash
  )
  values (
    p_order_id, v_order_number_seq, v_branch_id, auth.uid(),
    coalesce(v_cashier_name, 'Unknown'), p_device_id, p_order_type,
    'completed', p_client_created_at, v_total::bigint, v_payload_hash
  );

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    select * into v_variant
    from public.product_variants as pv
    where pv.id = (v_line->>'variant_id')::uuid;
    select * into v_price
    from public.product_variant_prices as pvp
    where pvp.id = (v_line->>'price_version_id')::uuid;

    insert into public.order_items (
      order_id, product_id, variant_id, price_version_id,
      product_name_snapshot, product_description_snapshot, category_snapshot,
      selected_options_snapshot, unit_price_minor_units, quantity
    )
    values (
      p_order_id, v_variant.product_id, v_variant.id, v_price.id,
      btrim(v_line->>'product_name_snapshot'),
      coalesce(v_line->>'product_description_snapshot', ''),
      v_line->>'category_snapshot', v_variant.option_signature,
      v_price.price_minor_units, (v_line->>'quantity')::integer
    );
  end loop;

  insert into public.payments (
    order_id, method, status, amount_tendered_minor_units,
    change_minor_units, processed_by
  )
  values (
    p_order_id, 'cash', 'completed', p_amount_tendered_minor_units,
    p_amount_tendered_minor_units - v_total::bigint, auth.uid()
  );

  return query select p_order_id, v_order_number_seq, v_total::bigint;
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
declare
  v_branch_id uuid := public.current_employee_branch_id();
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_refund public.refunds%rowtype;
  v_item jsonb;
  v_total_refunded bigint;
  v_item_refund_total bigint := 0;
  v_payload_hash text;
  v_employee_name text;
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
     or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Invalid refund payload';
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
    'items', p_items
  )::text);

  select * into v_refund from public.refunds where id = p_refund_id;
  if found then
    if v_refund.payload_hash <> v_payload_hash then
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
    raise exception 'Completed cash payment was not found';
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

  select ep.full_name into v_employee_name
  from public.employee_profiles as ep
  where ep.user_id = auth.uid();

  insert into public.refunds (
    id, order_id, payment_id, amount_minor_units, method, status,
    reason, processed_by, payload_hash
  )
  values (
    p_refund_id, p_order_id, v_payment.id, p_amount_minor_units, 'cash',
    'completed', btrim(p_reason), auth.uid(), v_payload_hash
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
declare
  v_branch_id uuid := public.current_employee_branch_id();
  v_order public.orders%rowtype;
  v_existing_refund public.refunds%rowtype;
begin
  if v_branch_id is null or not public.is_branch_manager(v_branch_id) then
    raise exception 'Manager access is required to void an order';
  end if;
  if p_refund_id is null or nullif(btrim(p_reason), '') is null then
    raise exception 'A refund ID and void reason are required';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and branch_id = v_branch_id
  for update;
  if not found then
    raise exception 'Order was not found in the current branch';
  end if;

  if v_order.status = 'voided' then
    if v_order.total_minor_units = 0 and v_order.void_reason = btrim(p_reason) then
      return p_order_id;
    end if;
    select * into v_existing_refund
    from public.refunds
    where id = p_refund_id and order_id = p_order_id
      and amount_minor_units = v_order.total_minor_units
      and reason = 'Void: ' || btrim(p_reason);
    if found then
      return p_order_id;
    end if;
    raise exception 'Order has already been voided';
  end if;

  if exists (
    select 1 from public.refunds
    where order_id = p_order_id and status = 'completed'
  ) then
    raise exception 'An order with an existing refund cannot be voided';
  end if;

  if v_order.total_minor_units > 0 then
    perform public.record_refund(
      p_refund_id,
      p_order_id,
      v_order.total_minor_units,
      'Void: ' || btrim(p_reason),
      '[]'::jsonb
    );
  end if;

  update public.orders
  set status = 'voided',
      voided_at = now(),
      voided_by = auth.uid(),
      void_reason = btrim(p_reason)
  where id = p_order_id;

  return p_order_id;
end;
$$;

create view public.v_transaction_history
with (security_invoker = true)
as
select
  o.id as order_id,
  o.order_number_seq,
  'Order-' || case
    when o.order_number_seq < 1000 then lpad(o.order_number_seq::text, 4, '0')
    else o.order_number_seq::text
  end as order_number,
  o.branch_id,
  o.cashier_id,
  o.cashier_name_snapshot,
  o.device_id,
  o.order_type,
  case
    when o.status = 'voided' then 'voided'
    when coalesce(r.refunded_minor_units, 0) = 0 then 'completed'
    when r.refunded_minor_units < o.total_minor_units then 'partially_refunded'
    else 'refunded'
  end as status,
  o.client_created_at,
  o.received_at,
  o.completed_at,
  o.total_minor_units,
  coalesce(r.refunded_minor_units, 0)::bigint as refunded_minor_units,
  greatest(o.total_minor_units - coalesce(r.refunded_minor_units, 0), 0)::bigint as net_sales_minor_units,
  p.amount_tendered_minor_units,
  p.change_minor_units
from public.orders as o
left join public.payments as p on p.order_id = o.id
left join lateral (
  select sum(refund.amount_minor_units)::bigint as refunded_minor_units
  from public.refunds as refund
  where refund.order_id = o.id and refund.status = 'completed'
) as r on true;

create view public.v_daily_sales
with (security_invoker = true)
as
select
  o.branch_id,
  timezone(bs.timezone, o.completed_at)::date as business_date,
  count(*) filter (where o.status = 'completed')::bigint as completed_transactions,
  coalesce(sum(o.total_minor_units), 0)::bigint as gross_sales_minor_units,
  coalesce(sum(refunds.refunded_minor_units), 0)::bigint as refunds_minor_units,
  (
    coalesce(sum(o.total_minor_units), 0)
    - coalesce(sum(refunds.refunded_minor_units), 0)
  )::bigint as net_sales_minor_units
from public.orders as o
join public.branch_settings as bs on bs.branch_id = o.branch_id
left join lateral (
  select coalesce(sum(r.amount_minor_units), 0)::bigint as refunded_minor_units
  from public.refunds as r
  where r.order_id = o.id and r.status = 'completed'
) as refunds on true
where o.status in ('completed', 'voided')
group by o.branch_id, timezone(bs.timezone, o.completed_at)::date;

create view public.v_product_performance
with (security_invoker = true)
as
select
  o.branch_id,
  oi.product_id,
  oi.product_name_snapshot,
  oi.category_snapshot,
  sum(oi.quantity)::bigint as units_sold,
  sum(oi.line_total_minor_units)::bigint as gross_sales_minor_units
from public.orders as o
join public.order_items as oi on oi.order_id = o.id
where o.status = 'completed'
group by o.branch_id, oi.product_id, oi.product_name_snapshot, oi.category_snapshot;

create view public.v_category_performance
with (security_invoker = true)
as
select
  o.branch_id,
  oi.category_snapshot,
  sum(oi.quantity)::bigint as units_sold,
  sum(oi.line_total_minor_units)::bigint as gross_sales_minor_units
from public.orders as o
join public.order_items as oi on oi.order_id = o.id
where o.status = 'completed'
group by o.branch_id, oi.category_snapshot;

create view public.v_inventory_status
with (security_invoker = true)
as
select
  i.id,
  i.branch_id,
  i.name,
  i.category,
  i.current_quantity,
  i.unit,
  i.minimum_quantity,
  i.updated_at,
  case
    when i.current_quantity <= 0 then 'out_of_stock'
    when i.current_quantity <= i.minimum_quantity then 'low_stock'
    else 'in_stock'
  end as stock_status
from public.inventory_items as i;

create function public.handle_product_image_object()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.products
    set image_storage_path = null
    where image_storage_path = old.name;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.name is distinct from new.name then
    update public.products
    set image_storage_path = new.name
    where image_storage_path = old.name;
  end if;
  return new;
end;
$$;

create trigger product_image_object_renamed
after update of name on storage.objects
for each row
when (old.bucket_id = 'product-images' and new.bucket_id = 'product-images')
execute function public.handle_product_image_object();

create trigger product_image_object_deleted
after delete on storage.objects
for each row
when (old.bucket_id = 'product-images')
execute function public.handle_product_image_object();

alter table public.branches enable row level security;
alter table public.branch_settings enable row level security;
alter table public.employee_profiles enable row level security;
alter table public.products enable row level security;
alter table public.product_option_groups enable row level security;
alter table public.product_option_values enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_variant_options enable row level security;
alter table public.product_variant_prices enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.refund_items enable row level security;
alter table public.inventory_items enable row level security;
alter table public.inventory_movements enable row level security;

create policy branches_read_current on public.branches
for select to authenticated
using (id = public.current_employee_branch_id());

create policy branches_update_manager on public.branches
for update to authenticated
using (public.is_branch_manager(id))
with check (public.is_branch_manager(id));

create policy branch_settings_read_current on public.branch_settings
for select to authenticated
using (branch_id = public.current_employee_branch_id());

create policy branch_settings_insert_manager on public.branch_settings
for insert to authenticated
with check (public.is_branch_manager(branch_id));

create policy branch_settings_update_manager on public.branch_settings
for update to authenticated
using (public.is_branch_manager(branch_id))
with check (public.is_branch_manager(branch_id));

create policy employee_profiles_read_allowed on public.employee_profiles
for select to authenticated
using (
  user_id = auth.uid()
  or public.is_branch_manager(branch_id)
);

create policy products_read_branch on public.products
for select to authenticated
using (branch_id = public.current_employee_branch_id());

create policy product_option_groups_read_branch on public.product_option_groups
for select to authenticated
using (exists (
  select 1 from public.products p
  where p.id = product_id and p.branch_id = public.current_employee_branch_id()
));

create policy product_option_values_read_branch on public.product_option_values
for select to authenticated
using (exists (
  select 1
  from public.product_option_groups g
  join public.products p on p.id = g.product_id
  where g.id = group_id and p.branch_id = public.current_employee_branch_id()
));

create policy product_variants_read_branch on public.product_variants
for select to authenticated
using (exists (
  select 1 from public.products p
  where p.id = product_id and p.branch_id = public.current_employee_branch_id()
));

create policy product_variant_options_read_branch on public.product_variant_options
for select to authenticated
using (exists (
  select 1
  from public.product_variants v
  join public.products p on p.id = v.product_id
  where v.id = variant_id and p.branch_id = public.current_employee_branch_id()
));

create policy product_variant_prices_read_branch on public.product_variant_prices
for select to authenticated
using (exists (
  select 1
  from public.product_variants v
  join public.products p on p.id = v.product_id
  where v.id = variant_id and p.branch_id = public.current_employee_branch_id()
));

create policy orders_read_branch on public.orders
for select to authenticated
using (branch_id = public.current_employee_branch_id());

create policy order_items_read_branch on public.order_items
for select to authenticated
using (exists (
  select 1 from public.orders o
  where o.id = order_id and o.branch_id = public.current_employee_branch_id()
));

create policy payments_read_branch on public.payments
for select to authenticated
using (exists (
  select 1 from public.orders o
  where o.id = order_id and o.branch_id = public.current_employee_branch_id()
));

create policy refunds_read_branch on public.refunds
for select to authenticated
using (exists (
  select 1 from public.orders o
  where o.id = order_id and o.branch_id = public.current_employee_branch_id()
));

create policy refund_items_read_branch on public.refund_items
for select to authenticated
using (exists (
  select 1
  from public.refunds r
  join public.orders o on o.id = r.order_id
  where r.id = refund_id and o.branch_id = public.current_employee_branch_id()
));

create policy inventory_items_read_branch on public.inventory_items
for select to authenticated
using (branch_id = public.current_employee_branch_id());

create policy inventory_movements_read_branch on public.inventory_movements
for select to authenticated
using (branch_id = public.current_employee_branch_id());

grant usage on schema public to authenticated;
grant select on
  public.branches,
  public.branch_settings,
  public.employee_profiles,
  public.products,
  public.product_option_groups,
  public.product_option_values,
  public.product_variants,
  public.product_variant_options,
  public.product_variant_prices,
  public.orders,
  public.order_items,
  public.payments,
  public.refunds,
  public.refund_items,
  public.inventory_items,
  public.inventory_movements,
  public.v_transaction_history,
  public.v_daily_sales,
  public.v_product_performance,
  public.v_category_performance,
  public.v_inventory_status
to authenticated;

grant update (name, address, contact_number) on public.branches to authenticated;
grant insert (branch_id, currency_code, timezone, language, receipt_header, receipt_footer)
  on public.branch_settings to authenticated;
grant update (currency_code, timezone, language, receipt_header, receipt_footer)
  on public.branch_settings to authenticated;

revoke all on sequence public.order_number_seq from public, anon, authenticated;

revoke all on function public.touch_updated_at() from public, anon, authenticated;
revoke all on function public.current_employee_branch_id() from public, anon;
revoke all on function public.current_employee_role() from public, anon;
revoke all on function public.is_branch_manager(uuid) from public, anon;
revoke all on function public.save_employee_profile(uuid, text, text, text) from public, anon;
revoke all on function public.save_product_catalog_item(jsonb) from public, anon;
revoke all on function public.create_inventory_item(uuid, text, text, text, numeric, numeric) from public, anon;
revoke all on function public.adjust_inventory_stock(uuid, uuid, text, numeric, text, text) from public, anon;
revoke all on function public.sync_completed_order(uuid, text, uuid, timestamptz, jsonb, bigint) from public, anon;
revoke all on function public.record_refund(uuid, uuid, bigint, text, jsonb) from public, anon;
revoke all on function public.void_order(uuid, uuid, text) from public, anon;
revoke all on function public.handle_product_image_object() from public, anon, authenticated;

grant execute on function public.current_employee_branch_id() to authenticated;
grant execute on function public.current_employee_role() to authenticated;
grant execute on function public.is_branch_manager(uuid) to authenticated;
grant execute on function public.save_employee_profile(uuid, text, text, text) to authenticated;
grant execute on function public.save_product_catalog_item(jsonb) to authenticated;
grant execute on function public.create_inventory_item(uuid, text, text, text, numeric, numeric) to authenticated;
grant execute on function public.adjust_inventory_stock(uuid, uuid, text, numeric, text, text) to authenticated;
grant execute on function public.sync_completed_order(uuid, text, uuid, timestamptz, jsonb, bigint) to authenticated;
grant execute on function public.record_refund(uuid, uuid, bigint, text, jsonb) to authenticated;
grant execute on function public.void_order(uuid, uuid, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
);

create policy product_images_read_branch on storage.objects
for select to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_employee_branch_id()::text
);

create policy product_images_insert_manager on storage.objects
for insert to authenticated
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_employee_branch_id()::text
  and public.is_branch_manager(public.current_employee_branch_id())
);

create policy product_images_update_manager on storage.objects
for update to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_employee_branch_id()::text
  and public.is_branch_manager(public.current_employee_branch_id())
)
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_employee_branch_id()::text
  and public.is_branch_manager(public.current_employee_branch_id())
);

create policy product_images_delete_manager on storage.objects
for delete to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_employee_branch_id()::text
  and public.is_branch_manager(public.current_employee_branch_id())
);
