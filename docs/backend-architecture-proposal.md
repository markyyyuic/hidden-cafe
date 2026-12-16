# Coffee Shop POS Backend Architecture Proposal

**Status:** Approved and applied to Supabase project `hiddencafe` (`qcdhitinnvkxgwijxibc`). Supabase migration version: `20261216081042`.

## 1. Inspection findings

### Frontend

- The shared domain types are in `src/types/coffee-shop.ts`. Product categories are fixed to Rice Bowls, Coffee, Signature Fusion Drinks, Non-Coffee Refreshments, Snacks & Bites, and Desserts.
- Product catalog and inventory state are held in React providers and are cleared on refresh. They are not persisted locally or remotely.
- Products contain a name, description, category, availability, option groups, variants with integer minor-unit prices, image path/file, and `imageFit` (`contain` or `cover`). The product form creates starter size/temperature options by category, but the options and prices are configurable.
- POS cart lines are local to `PosPage`: product, selected variant, and quantity. Cart identity is product + variant. Order type is Dine-in or Takeout. Cash received and change are only a preview; checkout is disabled.
- `OfflineTransactionIdentity` contains a client UUID, nullable order number, and local `pending`/`synced` state. `formatOrderNumber` formats a server-provided sequence; it does not allocate one.
- Inventory items and stock movements have in-memory types and forms. A movement records its type, delta, previous/new quantities, reason, remarks, timestamp, and employee display name.
- Employee pages, login, settings, dashboard sales, transaction pages, and most reports are placeholders. There is no current order, payment, refund, employee-profile, or report-query implementation.
- Refunds, discounts, add-ons, recipes, and durable offline synchronization are not currently represented in the frontend.

### Connected Supabase project

- Project: `hiddencafe` (`qcdhitinnvkxgwijxibc`), `ACTIVE_HEALTHY`, region `ap-northeast-1`, PostgreSQL 17.
- At initial inspection, the `public` schema had no application tables and the migration list was empty. The approved migration has since created the application schema described below.
- Supabase-managed Auth, Storage, and Realtime tables exist. The inspected Auth user table and Storage bucket/object tables have no rows.
- No application policies, triggers, or RPC functions were found in `public` or other custom application schemas. The query returned only platform-provided functions.
- The repository has no `supabase/` migration files, `@supabase/supabase-js` dependency, or frontend Supabase client integration.

## 2. Implemented schema

All application tables below belong in `public`. Use UUID primary keys, `timestamptz` audit fields, foreign keys, and `CHECK` constraints. Prices are integer centavos; fractional stock quantities use `numeric`, not floating-point types.

### Branch, settings, and employees

| Table | Proposed columns and constraints | Purpose |
|---|---|---|
| `branches` | `id uuid PK`, `name`, `address`, `contact_number`, `created_at`, `updated_at` | Establish one branch now and provide a branch scope for sales, employees, products, and stock. |
| `branch_settings` | `branch_id uuid PK/FK`, `currency_code` default `PHP`, `timezone`, `language`, `receipt_header`, `receipt_footer`, `updated_at` | One-to-one shop, receipt, and general settings. |
| `employee_profiles` | `user_id uuid PK/FK -> auth.users.id`, `branch_id FK`, `email`, `full_name`, `role`, `status`, timestamps | Employee profile and authorization data. `role` is constrained to manager/cashier/barista; `status` to active/inactive. Email is a display copy maintained by trusted provisioning because clients should not query `auth.users` directly. No passwords are stored here. |

Use Supabase Auth for credentials. Employee invitations/user administration must happen through a trusted server-side flow, not a service-role key in the browser. The current frontend role/status labels map to constrained database values; permissions are enforced server-side.

### Products and configurable variants

| Table | Proposed columns and constraints | Purpose |
|---|---|---|
| `products` | `id uuid PK`, `branch_id FK`, `name`, `description`, `category` constrained to the six frontend categories, `is_available boolean`, `status` (`active`/`archived`), `image_storage_path`, `image_fit` (`contain`/`cover`, default `contain`), timestamps | Product catalog. Availability is the POS toggle; lifecycle status distinguishes archived products. The frontend currently exposes availability but not archive status. |
| `product_option_groups` | `id uuid PK`, `product_id FK`, `name`, `position`, `is_required boolean`, unique `(product_id, name)` | Defines options such as Size and Temperature. |
| `product_option_values` | `id uuid PK`, `group_id FK`, `value`, `position`, unique `(group_id, value)` | Defines values such as 12oz, 16oz, Hot, and Cold. |
| `product_variants` | `id uuid PK`, `product_id FK`, optional `sku`, `is_active`, timestamps | A sellable combination of configured product options. |
| `product_variant_options` | `variant_id FK`, `option_group_id FK`, `option_value_id FK`, primary key `(variant_id, option_group_id)` | Relates a variant to one value per option group. A composite foreign key should ensure the chosen value belongs to the referenced group; server validation ensures the group and variant belong to the same product and that the combination is unique. |
| `product_variant_prices` | `id uuid PK`, `variant_id FK`, `price_minor_units bigint >= 0`, `valid_from`, nullable `valid_until`, `created_by FK` | Price versions. At most one current price per variant. Retaining versions lets an offline order refer to the price cached when it was created rather than silently accepting a newer price. |

The frontend's option-group/value arrays become rows; its `variant.options` map becomes `product_variant_options` joins. `priceMinorUnits` maps to the currently effective `product_variant_prices` row. The offline order should retain that price-version ID. Future add-ons are not in the current UI; if introduced, add distinct modifier-group/option tables instead of treating optional paid add-ons as required product variants.

Store image bytes in a private Supabase Storage bucket, with a path such as `branch-id/product-id/file-id.ext`; store only the path and fit mode in `products`. Restrict file size and MIME types at the bucket. POS reads should use authenticated access or short-lived signed URLs. A public kiosk image policy can be considered separately.

### Orders, items, payments, and refunds

| Table | Proposed columns and constraints | Purpose |
|---|---|---|
| `orders` | `id uuid PK` supplied by the offline client; nullable unique `order_number_seq bigint`; `branch_id FK`; `cashier_id FK`; `device_id uuid`; `order_type` (`dine_in`/`takeout`); `status` (`completed`/`voided`); `client_created_at`; server `received_at` and `completed_at`; validated `total_minor_units` | Stable transaction identity, server-assigned human order sequence, and immutable completed sale header. |
| `order_items` | `id uuid PK`, `order_id FK`, nullable product/variant/price-version FKs, `product_name_snapshot`, `product_description_snapshot`, `category_snapshot`, `selected_options_snapshot jsonb`, `unit_price_minor_units bigint >= 0`, `quantity integer > 0`, generated `line_total_minor_units` | Keeps historical receipt/report data even if a product or variant later changes or is archived. |
| `payments` | `id uuid PK`, `order_id unique FK`, `method` constrained to `cash`, `status`, `amount_tendered_minor_units`, `change_minor_units`, `paid_at`, `processed_by FK` | Records the initial cash tender. A server function validates tender against the order total and calculates change. No gateway fields/integration are needed. |
| `refunds` | `id uuid PK`, `order_id FK`, `payment_id FK`, unique client idempotency UUID, `amount_minor_units > 0`, `method` constrained to cash, `status`, `reason`, `processed_by FK`, `created_at` | Append-only refund record; supports full or partial refunds without overwriting the original sale. |
| `refund_items` | `refund_id FK`, `order_item_id FK`, `quantity > 0`, `amount_minor_units > 0` | Optional item-level allocation for partial returns and future restocking rules. The refund function validates cumulative refund quantities/amounts. |

The existing UUID remains the permanent order primary key. `order_number_seq` is assigned exactly once by the server during synchronization from a database sequence, is unique, may be null before sync, and is formatted in the UI as `Order-` plus at least four digits. Sequence gaps are acceptable; numbers are never reused. The sequence is global across this project's branches unless you choose otherwise.

Local `syncStatus` belongs in the IndexedDB outbox, not the server order row: a server row has already synchronized. Retain the client creation time and device UUID for offline reconciliation, but also record authoritative server receipt/completion timestamps.

Refund state should be represented by refund records, not by replacing the original sale. Transaction-list status can be derived as completed, partially refunded, refunded, or voided from order/payment/refund records. Refund UI and refund behavior are not in the current frontend. The proposal assumes refunds are online and manager-authorized initially; supporting offline refunds needs a separate approval/idempotency policy.

Discounts are not currently supported by the frontend, so omit them from the initial schema. If added, model explicit order adjustments and validate them server-side rather than allowing arbitrary client totals.

### Inventory

| Table | Proposed columns and constraints | Purpose |
|---|---|---|
| `inventory_items` | `id uuid PK`, `branch_id FK`, `creation_payload_hash`, `name`, `category`, `unit`, `current_quantity numeric(14,3) >= 0`, `minimum_quantity numeric(14,3) >= 0`, `created_at`, `updated_at` | Stock item/ingredient record, independent from menu products. The immutable creation hash makes retried offline creates idempotent even after stock changes. |
| `inventory_movements` | `id uuid PK`, `inventory_item_id FK`, `branch_id FK`, `type` (`stock_in`/`stock_out`/`correction`), `quantity_delta`, `previous_quantity`, `new_quantity`, `reason`, `remarks`, `employee_id FK`, optional unique idempotency UUID, `created_at` | Append-only audit history. A correction stores the counted resulting stock and the delta from the prior quantity. |

Use an atomic stock-adjustment function that locks the item, rejects negative results, updates the current quantity, and appends the movement in the same transaction. Do not link products to stock items or deduct ingredients until recipe relationships are designed. Recipe tables are a later phase.

## 3. Frontend-to-backend mapping

| Frontend module / fields | Supabase tables / columns | Transformation and notes |
|---|---|---|
| Products: name, description, category, availability, status, image, fit | `products`: matching columns and branch FK | `imageFile` uploads to Storage; save its path. `imageFit` maps directly. Product lifecycle status requires an archive control in the frontend. |
| Product categories/options/variants/prices | `product_option_groups`, `product_option_values`, `product_variants`, `product_variant_options`, `product_variant_prices` | Arrays/maps become normalized rows/joins. Currency remains integer minor units; cache price-version IDs for offline orders. |
| POS cart product/variant/quantity/order type | `orders`, `order_items` | Cart key is UI-only; order line stores product/variant IDs plus immutable name/category/options/price snapshots. `Dine-in`/`Takeout` map to `dine_in`/`takeout`. |
| Cash input and change preview | `payments` | Parse the decimal input into integer centavos; the server validates and records tender/change. Checkout is currently disabled. |
| Transaction UUID/order number/sync status | `orders.id`, `orders.order_number_seq`; local IndexedDB outbox | UUID remains unchanged. Nullable sequence is assigned server-side; format the displayed `Order-####` label in the client. `syncStatus` is local-only. |
| Refund status, reason, amount, cashier | `refunds`, optional `refund_items` | Not in the current frontend. Derive partial/full-refund status from successful refund rows. Preserve the sale and its original payment. |
| Inventory item quantity, minimum, unit | `inventory_items` | Use `numeric(14,3)` for quantities to support fractional units. The UI's `lastUpdated` maps to server `updated_at`. |
| Stock adjustment/history | `inventory_movements` | `employeeName` is a join to `employee_profiles`; never accept it as authoritative text from the client. Movement rows are append-only. |
| Employees: name, email, role, status | Supabase Auth + `employee_profiles` | Auth owns credentials; profile references `auth.users.id`. Roles/statuses map to constrained values. Current employee list is placeholder data. |
| Shop and receipt settings | `branches`, `branch_settings` | `currency_code` defaults to PHP. Keep timezone on the branch settings for business-day reports. |
| Dashboard, sales, product/inventory reports | Read-only reporting views/RPCs | Existing dashboard/report sales are placeholders; do not seed them as transactions. Query sales and inventory from source records. |

## 4. Integrity, reporting, and security

### Constraints and indexes

- Foreign keys scope products, employees, orders, and inventory to a branch. Order-item product references may become null if a catalog item is removed, while snapshot fields remain.
- Restrict categories, roles, statuses, order types, movement types, and fit modes with checks. Require positive order/refund quantities, non-negative prices/tenders/stock, and unique transaction UUIDs/order sequences.
- Use a unique current-price-per-variant partial index, unique option names/values within their parent, and server-side validation for complete/unique option combinations.
- Index product lookup by `(branch_id, category, is_available, status)`, orders by `(branch_id, completed_at)` and cashier/time, order items by `order_id` and product, inventory by `(branch_id, name)`, movements by `(inventory_item_id, created_at desc)`, and refunds by `(order_id, created_at)`.
- Completed order headers, lines, payments, refunds, and movement history should be immutable except through narrowly scoped server functions. Do not cascade-delete financial history.

### Server functions and views

- `sync_completed_order`: authenticate an active cashier; validate branch, product/variant/price version, quantity and cash tender; insert order, immutable item snapshots and payment atomically; allocate the sequence once; return the same result for retries with the same order UUID. Reject reuse of an existing UUID with a different payload.
- `adjust_inventory_stock`: lock/update inventory and append movement atomically.
- `record_refund`: authorize the employee, enforce remaining refundable balance and idempotency, and append refund/refund-item records.
- `save_product_catalog_item`: manager-authorized catalog save that validates group/value/variant relationships and price updates.
- `void_order`: manager-authorized void with a full cash refund when the order total is nonzero.
- Employee invitation/account administration uses a trusted server-side Supabase Auth flow.
- `v_transaction_history`, `v_daily_sales`, `v_product_performance`, `v_category_performance`, and `v_inventory_status` expose branch-scoped history, sales, product/category performance, and stock health through `security_invoker` views.

Line totals, subtotal, change, low-stock labels, refund status, and report aggregates are derived values. The order completion function calculates and stores the final total snapshot; it must match the immutable order lines. Cash tender/change and item prices are recorded in minor units. Net sales subtract successful refunds; transaction count should distinguish original completed sales from refund events.

### RLS and Storage

- Enable RLS on every application table and grant no anonymous access.
- Employees may read their own profile; branch membership and active status are checked for all other access.
- Managers may manage products, employees, settings, refunds, and inventory. Cashiers may read the active menu and create sales only through the synchronization function. Restrict transaction visibility to authorized branch employees.
- Do not allow direct client edits/deletes to completed orders, payments, refunds, or stock movements. Use `SECURITY DEFINER` functions only where needed, with a fixed `search_path`, explicit `auth.uid()`/role checks, and minimal grants.
- Apply Storage policies to the private product-image bucket by branch and role. Never put a service-role key in the frontend.

## 5. Applied state and remaining work

- The user approved implementation. The migration is recorded in Supabase as version `20261216081042`; verification confirmed all expected application tables, views, RLS policies, security-definer RPCs, and the private `product-images` bucket.
- Generated database types are in `src/types/database.types.ts`. They are not yet connected to a Supabase client; the repository still has no Supabase client dependency or integration.
- No branch, settings, employee, product, or inventory seed records were created. Before login can work, create the initial branch and provision the first manager through a trusted administrative process. Do not expose a service-role key in the browser.
- Checkout, product persistence, employee administration, inventory persistence, refunds, and reporting remain unimplemented in the frontend.
- Offline orders use client timestamps to select retained historical price versions. Those timestamps and product text/category snapshots are client-supplied; before enabling production synchronization, add a server-issued catalog snapshot/signature policy or otherwise decide how to prevent altered offline payloads from selecting stale prices or falsifying snapshot text.
- Refunds are manager-authorized and online-only. Discounts and recipe-based inventory deduction remain out of scope.
