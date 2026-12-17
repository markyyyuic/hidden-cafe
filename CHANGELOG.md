# Changelog

Notable system changes are recorded here. Version numbers follow Semantic Versioning; while the system is pre-1.0, minor releases may introduce compatible features.

## [0.1.1] - 2026-12-17

### Updated

- Production staff invitations can use the configured `APP_ORIGIN` instead of the request origin.
- Authentication sessions automatically sign out one hour after sign-in, including after a page reload.

## [0.1.0] - 2026-12-16

First documented pre-1.0 release of Hidden Cafe POS.

### Available

- Supabase authentication, employee roles, module permissions, and Developer-only staff administration.
- Branch-aware dashboard, POS, product catalog, inventory, transaction history, reports, settings, and system logs.
- Cash checkout with a browser-persisted IndexedDB order queue and retryable synchronization.
- Product option groups, variant prices, image upload/cropping, and availability controls.
- Full and partial refunds with independent cash, GCash, Maya, and bank-transfer refund methods.
- Cash refund movements, refund-aware sales reporting, printable receipts, and persistent system activity logs.
- Realtime data updates, request caching, and route-based code splitting.
- System-wide Montserrat interface text and Lora headings.
