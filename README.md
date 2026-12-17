<div align="center">

<img src="./public/hidden-cafe.jpg" alt="Hidden Cafe · Alfresco by the Road" width="160" />

# Hidden Cafe POS

**A branch-aware point-of-sale and shop operations system for Hidden Cafe · Alfresco by the Road**

`v0.1.0` · First documented pre-1.0 release · 16 December 2026

</div>

---

Hidden Cafe POS brings sales, product setup, inventory, refunds, reporting, staff access, and audit history together in one browser-based workspace. It is built for café staff and managers, with a separate Developer area for account administration.

## At a glance

| Area | Available capabilities |
| --- | --- |
| **Dashboard** | Today's sales and transaction count, average order value, seven-day sales, top products, recent transactions, and inventory item count. |
| **Point of Sale** | Search and browse the menu, configure product options, manage a cart, select dine-in or takeout, accept cash, calculate change, and queue orders for synchronization. |
| **Products & Menu** | Create and edit products, manage categories and availability, configure option groups and variant prices, and upload/crop product images. |
| **Inventory** | Track stock quantities and thresholds, add items, record stock-in, stock-out, and correction movements, and review movement history. |
| **Transactions** | Search and page through transaction history, review payment and item snapshots, print receipts, and process authorized refunds. |
| **Refunds** | Record full or partial refunds independently of the original payment method, with item quantities, a reason, optional remarks, and the actual refund method. |
| **Reports** | Review gross sales, refunds, net sales, cash movements, refunds by method, product/category performance, and inventory health; export a sales CSV. |
| **Employees** | View branch employee profiles, roles, and active status. |
| **Developer tools** | Invite and manage staff, assign roles and module permissions, manage branches, and review system activity logs. |
| **Settings** | Configure shop details, receipt text, language, and business time zone. |

## How the main workflows work

### Point of Sale

Cashiers can search or filter products, select configured options such as size and temperature, adjust quantities, and review subtotal, total, and change before completing a sale. Orders include product and price snapshots so later catalog edits do not rewrite transaction history.

Completed orders are submitted through a database operation designed to safely identify retries. If connectivity is unavailable after the menu has loaded, a cash order can be saved in the browser's IndexedDB queue and synchronized when the connection returns. Failed orders remain visible for retry or review.

### Product catalog

Products can be active or archived, marked available or unavailable, assigned to a category, and configured with option groups and priced variants. Product images support JPG, PNG, and WebP files up to 5 MB, with cropping and display-fit settings. The POS presents the configured price or price range.

### Inventory

Staff with permission can create inventory items and record stock-in, stock-out, or correction movements with a reason and optional remarks. Minimum stock levels support low-stock and out-of-stock reporting.

### Transactions and refunds

Transaction details preserve the original order, product, option, price, cashier, and payment information. Authorized managers and Developers can record refunds without changing the original completed sale into a void:

- Refunds may be full or partial, and may include selected products and quantities.
- The actual refund method is selected separately: cash, GCash, Maya, or bank transfer.
- A reason is required; remarks are optional.
- GCash, Maya, and bank transfers must be completed outside the POS before the user confirms the transfer and submits the refund.
- The remaining refundable balance and product quantities are checked to prevent over-refunds. Duplicate submissions use a stable request identity.
- Cash refunds are recorded as cash outflows. Reports separate gross sales, refunds, net sales, and cash movements.
- Refund activity is retained in transaction history and the system audit log.

Refunds require an active connection and are not queued offline.

### Staff invitations

Developer-issued employee invitations use the branded HTML template at [`supabase/templates/invite.html`](./supabase/templates/invite.html). It retains Supabase's `{{ .ConfirmationURL }}` action link and the existing `/complete-invite` redirect, so invitation tokens and password setup continue through the existing Auth flow.

The logo loads from `{{ .SiteURL }}/hidden-cafe.jpg`. For a hosted Supabase project, set the Auth **Site URL** to the public application origin and copy the subject and HTML from this template into **Authentication → Email Templates → Invite user**. Keep the official logo available at `/hidden-cafe.jpg` on that public site. The `supabase/config.toml` template setting applies to local Supabase CLI development.

### Reports

The report period can be set to today, the last seven days, or the last thirty days. Reports include daily gross/refund/net totals, daily cash in/out/net movement, refund totals by method, product and category performance, and current inventory health. The CSV export contains daily transaction, sales, refund, and cash movement totals.

## Roles and access

- **Cashier, Barista, and Manager** are employee roles. Application modules are separately permissioned for each employee.
- **Manager** users with Transactions access and **Developers** can process refunds.
- **Developer** access is distinct from employee roles and is verified from trusted Supabase Auth app metadata. Developer-only pages include Staff Management and System Logs.
- Employees are associated with a branch. Staff invitations, branch assignment, role changes, module permissions, and account activation/deactivation are managed through the Developer tools.

Authorization is enforced in the application and backed by Supabase Row Level Security and guarded database functions. The browser uses only the Supabase publishable key; a service-role key must never be placed in frontend environment variables or committed to the repository.

## Technical overview

```mermaid
flowchart LR
    Staff[Staff browser] --> App[React + TypeScript application]
    App --> Auth[Supabase Auth]
    App --> DB[(Supabase PostgreSQL<br/>RLS, views, and RPCs)]
    App --> Storage[Supabase Storage]
    App <--> Realtime[Supabase Realtime]
    App --> Admin[manage-accounts Edge Function]
    Admin --> Auth
    Admin --> DB
```

- **Frontend:** React 19, TypeScript, Vite 8, React Router, Tailwind CSS 4, and shadcn/ui components.
- **Typography:** Montserrat for interface text and Lora for headings.
- **Backend:** Supabase Auth, PostgreSQL, Row Level Security, Storage, Realtime, and the `manage-accounts` Edge Function.
- **Data integrity:** Financial and inventory operations use server-side database functions and preserve historical snapshots.
- **Local persistence:** POS queue data is stored in IndexedDB. The catalog and current cart are held in application memory; the cart survives in-app navigation, but not a full browser reload.
- **Live updates and caching:** Shared catalog/inventory providers, short-lived request caching, and Realtime events keep frequently used screens responsive while refreshing affected data.

## Current scope and known limitations

- POS checkout currently accepts **cash only**. GCash, Maya, and bank transfer are supported as refund methods, not as automated checkout integrations.
- External refund transfers are manual; the system records the selected method and confirmation, but does not initiate transfers with GCash, Maya, or a bank.
- Offline support is an order queue, not a fully offline application. The menu must already be loaded, and refunds require connectivity.
- Inventory tracks stock movements but does not automatically deduct ingredient quantities from sales; recipe/BOM consumption is not configured.
- The app is branch-aware and staff are assigned to a branch; a branch-switching control is not currently exposed in the workspace.
- The repository provides build and lint checks. It does not currently define an automated test-suite script, and live financial workflows should be verified in a safe test environment before release.

## Getting started

### Requirements

- Node.js and npm versions supported by the installed Vite release.
- A Supabase project with the project's migrations applied.
- Supabase CLI for database migrations and Edge Function deployment.

### Install and configure

```powershell
npm install
Copy-Item .env.example .env.local
```

Set these values in `.env.local`:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Use the publishable key intended for browser clients. Never put a Supabase service-role key in `.env.local`, any `VITE_*` variable, source code, or a commit.

For Vercel, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` under Project Settings > Environment Variables for each deployment environment you use. Set the URL to the Supabase project URL in the form `https://YOUR_PROJECT_REF.supabase.co` (not the Supabase dashboard URL), then redeploy so Vite includes the values in the production build. These settings are separate from `.env.local`.

Start the development server:

```powershell
npm run dev
```

The local invitation callback URL is `http://localhost:5173/complete-invite`. In Supabase Dashboard > Authentication > URL Configuration, set the Site URL to your production Vercel URL and add `https://YOUR_VERCEL_DOMAIN/complete-invite` to the redirect URL allowlist. Add the localhost callback for local development. If you use Vercel preview deployments, add the preview callback URLs you intend to use as well.

The Vercel rewrite in [`vercel.json`](./vercel.json) serves the SPA entry point for application routes, so direct navigation and page reloads continue to work with React Router.

### Database and account setup

Link the Supabase project, apply the version-controlled migrations, and deploy the account-management function:

```powershell
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
supabase functions deploy manage-accounts
```

The function requires JWT verification and performs its own Developer authorization checks. Set `APP_ORIGIN` in the Supabase Edge Function environment to your canonical production origin so staff invitations always redirect to the deployed app:

```powershell
supabase secrets set APP_ORIGIN=https://YOUR_VERCEL_DOMAIN
```

The function falls back to the request origin when `APP_ORIGIN` is not set, which is useful for local development. Provision the initial Developer account once from a trusted local shell. Supply `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DEVELOPER_EMAIL`, and `APP_ORIGIN` as process environment variables, then run:

```powershell
npm run provision:developer
```

For local Developer provisioning, set `APP_ORIGIN=http://localhost:5173`; for production, set it to the Vercel origin. Keep the service-role key in a trusted shell or secret manager only. The invited Developer completes setup from the invitation email; Staff Management can then create the initial Manager and invite other employees.

The app automatically signs users out one hour after sign-in, including after a page reload. For server-enforced maximum session lifetime, configure **Time-box user sessions** to one hour in Supabase Dashboard > Authentication > Sessions; Supabase makes this setting available on Pro plans and above.

### Database migrations

Migrations in `supabase/migrations/` define the application's database contract. Apply them in timestamp order with `supabase db push`; do not recreate or manually edit production tables to match the frontend.

- [`20261216081042_coffee_shop_pos_core.sql`](./supabase/migrations/20261216081042_coffee_shop_pos_core.sql) — branches, settings, employees, catalog, orders, payments, refunds, inventory, policies, and reporting views/functions.
- [`20261216090334_developer_staff_access.sql`](./supabase/migrations/20261216090334_developer_staff_access.sql) — module permissions and Developer access model.
- [`20261216091047_staff_management_service_role_grants.sql`](./supabase/migrations/20261216091047_staff_management_service_role_grants.sql) — grants required by trusted staff-management operations.
- [`20261216093420_developer_access_system_logs.sql`](./supabase/migrations/20261216093420_developer_access_system_logs.sql) — Developer access checks and persistent system logs.
- [`20261216095730_enable_realtime_for_live_modules.sql`](./supabase/migrations/20261216095730_enable_realtime_for_live_modules.sql) — Realtime publication for live modules.
- [`20261216103300_fix_product_variant_option_count.sql`](./supabase/migrations/20261216103300_fix_product_variant_option_count.sql) — product variant option validation fix.
- [`20261216122358_refund_methods_and_cash_movements.sql`](./supabase/migrations/20261216122358_refund_methods_and_cash_movements.sql) — independent refund methods, cash movements, refund reporting, and guarded refund processing.

## Project commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Type-check and create the production build in `dist/`. |
| `npm run lint` | Run ESLint. |
| `npm run preview` | Preview the production build locally. |
| `npm run provision:developer` | Provision the initial Developer account from a trusted shell. |

## Versioning

The current system release is **`0.1.0`**. The version in `package.json` is the source of truth; Vite injects it into the application, and the sign-in page and workspace navigation display it. The release history is in [`CHANGELOG.md`](./CHANGELOG.md).

The project follows Semantic Versioning while it is pre-1.0:

- **Patch** (`0.1.0` → `0.1.1`) for compatible fixes.
- **Minor** (`0.1.0` → `0.2.0`) for compatible features.
- **Major** (`0.x` → `1.0.0`) when declaring the first stable release; later major versions are for breaking changes.

Use npm to bump the package and lockfile together, then update the changelog:

```powershell
npm version patch --no-git-tag-version
npm version minor --no-git-tag-version
npm version major --no-git-tag-version
```

Choose **one** bump command for a release. Create a Git tag such as `v0.2.0` when the project is connected to its Git repository and the release is ready.

## Repository map

```text
src/
  components/       Shared layout, navigation, and UI
  features/         Auth, dashboard, POS, catalog, inventory, sales, reports, staff
  lib/              Supabase client, branch context, request cache
  types/            Application and generated database types
  utils/            Currency and transaction helpers
supabase/
  functions/        Trusted Edge Functions
  migrations/       Version-controlled PostgreSQL schema and behavior
```
