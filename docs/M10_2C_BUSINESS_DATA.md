# M10.2C.2 — Business Data Foundation

Milestone M10.2C.2 makes a created business maintainable: its owner can edit the
business profile and manage real, persistent products and services. Everything is
stored in Supabase, read and written with the signed-in user's own JWT, and
authorised by business-scoped RLS plus validated database functions.

Parent commit: `2f4dd15374f671537cd1e4dd6e25ff9001a98b3c` (M10.2C.1).

## 1. What a user can do

| Capability | Where | Authorisation |
| --- | --- | --- |
| View a business profile | `/api/businesses` (existing) → Business → Overview | active member (`is_business_member`) |
| Edit name, category, description, city, region, country, currency | `PATCH /api/businesses/[businessId]` | active owner/admin (`is_business_admin`) |
| List products and services | `GET /api/businesses/[businessId]/products` | active member |
| Create a product or service | `POST /api/businesses/[businessId]/products` | active owner/admin |
| Edit an item | `PATCH /api/businesses/[businessId]/products/[productId]` | active owner/admin |
| Archive an item | same PATCH with `archived: true` | active owner/admin |
| Switch availability | same PATCH with `isAvailable` | active owner/admin |

There is no delete control and no DELETE policy: archiving is a reversible
database state (`archived_at`), not a destructive client operation.

## 2. Database design

Migration: `supabase/migrations/20261119130000_business_catalog.sql`.

### `public.business_products`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | primary key |
| `business_id` | `uuid` | `references businesses(id) on delete cascade` |
| `name` | `text` | 2–120 characters after trim |
| `description` | `text` | ≤ 500 characters |
| `item_type` | `business_item_type` | enum `product` \| `service` |
| `price_minor_units` | `bigint` | 0 … 100000000000 (i.e. up to 1,000,000,000.00) |
| `currency` | `text` | `^[A-Z]{3}$`, defaults to `INR` |
| `is_available` | `boolean` | availability, distinct from archiving |
| `archived_at` | `timestamptz` | null = active |
| `created_at`, `updated_at` | `timestamptz` | `updated_at` maintained by the existing trigger |

Constraints and indexes:

- `business_products_business_name_lower_key` — unique `(business_id, lower(btrim(name)))`,
  so a double-submitted form cannot create two identical items and names are
  unique per business (archived items keep their name reserved).
- `business_products_business_created_idx` — `(business_id, created_at desc)` for the
  list query.
- check constraints mirror the API validation on name, description, price, currency.

### Money

Money is an integer count of **minor units** (paise, cents) in a `bigint`. There
is no `numeric`, `float`, `real` or `money` column for prices, and no arithmetic
is performed on a fractional value at any layer:

- the browser sends a decimal string (`"1250.50"`);
- `parseMoneyToMinorUnits` converts it with string arithmetic (`whole + padded
  fraction`) → `125050`;
- the API passes the integer to the database function;
- display formatting (`formatMinorUnits`) groups digits from the integer, never
  via `Intl` on a float.

Rounding is never silent: a third decimal place, a negative amount, exponent
notation or comma grouping is rejected with a field error.

## 3. RLS and grants

`business_products`:

| Policy | Operation | Predicate |
| --- | --- | --- |
| `business_products_select_member` | SELECT | `is_business_member(business_id)` |
| `business_products_insert_admin` | INSERT | `is_business_admin(business_id)` |
| `business_products_update_admin` | UPDATE | `is_business_admin(business_id)` (USING and WITH CHECK) |

No DELETE policy, no DELETE grant. `anon` has no table privilege at all.
`authenticated` gets `SELECT` plus column-scoped `INSERT`/`UPDATE` grants that the
invoker functions need; `business_id` is not in the UPDATE column list, so an item
can never be moved to another business. There is no service-role client anywhere.

### Functions

All three are `SECURITY INVOKER` with `SET search_path = ''`, fully qualified
objects, `EXECUTE` revoked from `public`, `anon` and `authenticated` and then
granted **only** to `authenticated`:

| Function | Purpose |
| --- | --- |
| `update_business_profile(p_business_id, p_name, p_category, p_description, p_city, p_region, p_country_code, p_currency)` | One atomic update of `businesses.name` + the existing `business_profiles` columns. Re-checks `is_business_admin`; a viewer gets `42501 not_permitted`, a missing/foreign business `P0002 business_not_found`. |
| `create_business_product(...)` | Validates and inserts one item for a business the caller administers. |
| `update_business_product(...)` | Updates or archives one item, with `p.id = p_product_id AND p.business_id = p_business_id` in the predicate. A foreign or missing item raises `P0002 business_item_not_found`. |

Ownership is never accepted as a parameter: every function takes `auth.uid()`
from the session. `p_owner`, `p_user_id` and `p_billing_account` do not exist.

Because the functions run as the caller, the committed RLS policies and column
grants remain the actual enforcement point; the explicit role precheck only makes
the refusal message precise.

## 4. API

All responses are `Cache-Control: no-store`. Mutations require a same-origin
request and `application/json`.

| Method | Path | Success | Notable failures |
| --- | --- | --- | --- |
| PATCH | `/api/businesses/[businessId]` | `200 { business }` | `403 not_permitted`, `404 business_not_found`, `409 business_name_taken`, `422 invalid_input`/`unsupported_field`, `401`, `415`, `403 untrusted_origin`, `503` |
| GET | `/api/businesses/[businessId]/products` | `200 { products }` | `401`, `404 business_not_found`, `503 products_unavailable` |
| POST | `/api/businesses/[businessId]/products` | `201 { product }` | `403 not_permitted`, `409 product_name_taken`, `422`, `413`, `503` |
| PATCH | `/api/businesses/[businessId]/products/[productId]` | `200 { product }` | `403`, `404 product_not_found`, `409`, `422`, `503` |

Only the documented fields are accepted. Any other key — `ownerId`, `businessId`,
`role`, `priceMinorUnits`, `archived` on create — is rejected with
`422 unsupported_field` rather than silently dropped.

## 5. Application layer

```
src/lib/catalog/validation.ts   money parsing/formatting, product validation
src/lib/catalog/service.ts      CatalogStore, parsing, error classification
src/lib/catalog/endpoints.ts    route handlers, status mapping
src/lib/catalog/client-adapter.ts  user-scoped Supabase client → CatalogStore
src/lib/businesses/{validation,service,endpoints,client-adapter}.ts
                                profile update path added to the M10.2C.1 modules
src/app/api/businesses/[businessId]/...
src/app/components/businesses/shared.ts           input/error helpers
src/app/components/businesses/BusinessProfileCard.tsx
src/app/components/businesses/BusinessProductsPanel.tsx
src/app/components/views/BusinessView.tsx         detail tabs: Overview / Products
```

States rendered: signed out, session loading, provider unavailable + retry,
empty business list, allowance reached, catalogue loading, catalogue unavailable +
retry, empty catalogue, active list, archived list, saving, inline validation,
success notice and error banner. No row is shown optimistically: a mutation
replaces a row only after the server returns it.

## 6. Tests

- `tests/catalog.test.ts` — money parsing/formatting, product and profile
  validation, catalogue and profile services, all four endpoint surfaces,
  migration structure, route/adapter/screen wiring.
- `tests/businesses.test.ts` — updated fixtures and fakes for the extended
  `BusinessStore` and `BusinessView`.
- `supabase/tests/006_business_catalog.test.sql` — 41 pgTAP assertions: function
  privileges, anon denial, owner profile update, invalid country/currency,
  duplicate name, viewer and non-member refusals, product/service creation, price
  and type validation, duplicate item names, direct-insert denial under RLS,
  cross-tenant read denial, member read, archive stamping, cross-business update
  denial, viewer update denial, `business_id` immutability, and the three policies
  existing in `pg_policies`.

**Not executed here:** the migration and pgTAP suite were never run against a
live Postgres — this workspace has no Docker and no hosted Supabase access. They
are prepared, not proven. Nothing was applied to the hosted project.

## 7. Known limitations

- No item deletion; archived items stay visible and keep their name reserved.
- No product images, SKUs, tax, stock or variant support.
- Prices are stored in the currency chosen at creation; changing the business
  currency does not convert existing items, which is why each item stores its own.
- Opening hours, `handle` editing and business archiving remain out of scope.
- The unit tests prove application behaviour with fakes; the SQL is reviewed but
  unexecuted until a Docker-capable environment runs `supabase db reset` and
  `supabase test db`.

## 8. Recommended next milestone

M10.2C.3 — connect one vertical slice to the business id: e.g. business-scoped
inbox or leads with the same membership/RLS pattern, so the demo shows a second
real dataset under the selected business rather than another settings screen.
