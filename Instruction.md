# Hidden Cafe POS implementation notes

A React, TypeScript, Vite, Tailwind CSS v4, and shadcn/ui application for Hidden Cafe POS. Shared components live in `src/components/ui` and use the warm neutral coffee theme.

See [`README.md`](./README.md) for the current system overview, implemented features, known limitations, setup steps, and release version. This file retains additional local setup and security notes.

## Run locally

```sh
npm install
npm run dev
```

Other available checks:

```sh
npm run lint
npm run build
```

## Supabase setup

The application uses the public Supabase publishable key with Row Level Security; never put a service-role key in Vite environment variables.

- `.env.local` contains this workspace's local Supabase URL and publishable key and is ignored by Git.
- `.env.example` documents the variables needed on another machine. In PowerShell, copy it with `Copy-Item .env.example .env.local`, then set `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`.
- Restart `npm run dev` after changing environment variables.

The predefined Developer account is provisioned once from a trusted local shell. The browser never creates Auth users directly and never contains a service-role credential.

### First-time account setup

1. Apply the version-controlled migrations, then deploy `supabase/functions/manage-accounts/index.ts` with `supabase/config.toml`; JWT verification is enabled, and every operation also checks trusted `app_metadata.is_developer`.
2. Add the application callback URL (for local development, `http://localhost:5173/complete-invite`) to Supabase Auth's allowed redirect URLs.
3. In a trusted local PowerShell session, set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `DEVELOPER_EMAIL`. Optionally set `APP_ORIGIN` (defaults to `http://localhost:5173`), then run `npm run provision:developer`. Do not put the service-role key in `.env.local`, Vite variables, source code, or chat.
4. The one-time script checks for an existing Developer, claims the singleton Developer slot in PostgreSQL, invites the account, and applies trusted app metadata. Follow the invitation email to set the password on `/complete-invite`.
5. Sign in as Developer and open **Staff Management**. The first employee invitation creates the initial shop and Manager profile; later invitations can be assigned a branch and role. Employees set their own passwords from their invitation email.

The Edge Function uses Supabase's server-side `SUPABASE_SERVICE_ROLE_KEY` only for account administration. Developer access is checked against trusted Auth `app_metadata`; client-editable user metadata is not used for authorization. Staff permissions default to deny and are checked by application routes, database policies, and guarded RPCs. Deactivation disables the employee profile and bans future Auth sign-ins.

## Routes

The current route map, roles, and feature descriptions are maintained in [`README.md`](./README.md). React Router maps routes in `src/App.tsx`; authenticated pages render inside the shared `AppLayout`, while sign-in and invitation completion use public routes.

## Project structure

- `src/components/layout` and `src/components/navigation` — shared application shell and navigation
- `src/components/shared` — page-level helpers
- `src/components/ui` — generated shadcn/ui components
- `src/features` — pages grouped by application area
- `src/types` — shared TypeScript types

The `@/` import alias points to `src/`. Tailwind CSS is processed by the Vite plugin and the shadcn design tokens are defined in `src/index.css`. The typed Supabase client uses `src/types/database.types.ts`; employee routes require an active profile and explicit module permission, while Developer routes require trusted Auth app metadata. Product, inventory, sales, refund, reporting, and settings operations are connected to Supabase. POS orders awaiting synchronization are persisted in IndexedDB; the catalog and active cart remain in application memory. A full offline application/PWA and automatic recipe-based inventory deduction are not configured.

## Backend

The schema, access controls, reporting views, and guarded financial operations are maintained as ordered migrations in `supabase/migrations/`. The `manage-accounts` Edge Function handles trusted staff administration. See the [database setup and migration guide](./README.md#database-and-account-setup) and [migration inventory](./README.md#database-migrations) for current deployment instructions.
