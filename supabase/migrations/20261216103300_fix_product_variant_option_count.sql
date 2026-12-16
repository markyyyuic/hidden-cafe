create or replace function public.save_product_catalog_item_core(p_product jsonb)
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
  v_option_count integer;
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
    if jsonb_typeof(v_options) is distinct from 'object' then
      raise exception 'Each variant must select exactly one value from every option group';
    end if;
    select count(*)::integer into v_option_count from jsonb_object_keys(v_options);
    if v_option_count <> v_group_count then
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

notify pgrst, 'reload schema';
