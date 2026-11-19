# M10.2C.1 — Secure business creation and ownership

Status: implemented on `main`, not deployed. Migration written but **not applied**
to the hosted Supabase project.

## 1. What a user can now do

A signed-in user opens **Business** in the sidebar and can:

1. see an empty state when they own no business;
2. enter a name, pick a category and add a short description;
3. create the business and become its owner;
4. see the created business in the list, with its handle and category;
5. open it to a business profile showing real stored values and the owner role.

The plan allowance is shown as `N of M businesses used` and is read from the
database, not from the UI.

## 2. Why creation is a database function

The committed tenancy migrations deliberately give the client roles:

- no `insert` grant and no insert policy on `public.businesses`;
- no `insert` grant on `public.billing_accounts`;
- a membership insert policy that requires the caller to already own or admin
  the business — impossible for a business that does not exist yet.

That is the correct, closed default. Creating a business therefore needs exactly
one narrowly-scoped `SECURITY DEFINER` entry point:

`public.create_business(p_name text, p_category text, p_description text)`

| Requirement | How it is met |
| --- | --- |
| Only the caller can create for themselves | no owner parameter exists; the owner is `auth.uid()` |
| `auth.uid()` validated | raises `42501` before any work when null |
| Empty `search_path` | `set search_path = ''`, every object schema-qualified |
| Plan limit inside the transaction | `business_limit_for_billing_account()` is evaluated before the first insert |
| Concurrent duplicates | `pg_advisory_xact_lock(hashtextextended('bizconnect:create_business:' \|\| uid, 0))` serialises per user, and the count is re-read under that lock |
| Duplicate names | `businesses_billing_account_name_lower_key` unique index → `23505` |
| Atomic owner membership | the membership row is inserted in the same transaction |
| Billing relationship | the personal `billing_accounts` row is created in the same transaction if missing |
| Grant scope | `revoke … from public, anon, authenticated` then `grant execute … to authenticated` |
| No service role | the route uses the cookie-bound, user-scoped SSR client only |

Two invariants hold even if the function is bypassed:
`billing_accounts_one_active_per_owner_idx` (one personal account per user) and
`businesses_billing_account_name_lower_key` (no duplicate business name within an
account).

## 3. Plan entitlements, without inventing paid tiers

The limit is resolved from data:

```
subscriptions (open status) → plan_versions.entitlements ->> 'businessLimit'
```

No plan row and no entitlement → **1**, the Free rule this milestone must
enforce. An unparseable entitlement also falls back to 1 rather than granting
more. No paid plan, price or override is seeded by any migration; the pgTAP
suite inserts its own `businessLimit: 2` fixture inside a rolled-back transaction
to prove the limit is data-driven rather than hard-coded.

## 4. Files

| File | Purpose |
| --- | --- |
| `supabase/migrations/20261119120000_business_creation.sql` | invariants, limit resolver, create function, grants |
| `supabase/tests/005_business_creation.test.sql` | 26 pgTAP assertions |
| `src/lib/businesses/validation.ts` | name/category/description rules shared by form and API |
| `src/lib/businesses/service.ts` | load, create, limit, response parsing, error classification |
| `src/lib/businesses/endpoints.ts` | `/api/businesses` GET/POST handler, status mapping |
| `src/lib/businesses/client-adapter.ts` | user-scoped Supabase adapter |
| `src/app/api/businesses/route.ts` | Next.js route, `force-dynamic` |
| `src/app/components/views/BusinessView.tsx` | screen: empty, form, list, detail, states |
| `tests/businesses.test.ts` | 63 unit + structural assertions |
| `src/app/{page.tsx,context/AppContext.tsx,components/layout/Sidebar.tsx}` | view registration |

## 5. API

`GET /api/businesses` → `200`

```json
{
  "businesses": [
    { "id": "…", "name": "Priya Design Studio", "handle": "priya-design-studio",
      "category": "Creative & Design", "description": "…", "role": "owner",
      "status": "active", "createdAt": "2026-11-19T09:00:00Z" }
  ],
  "limit": { "accountLimit": 1, "owned": 1, "canCreate": false }
}
```

`POST /api/businesses` with `{ name, category, description? }` → `201`

| Case | Status | Code |
| --- | --- | --- |
| created | 201 | — |
| invalid field | 422 | `invalid_input` |
| unknown key (owner, plan, ids) | 422 | `unsupported_field` |
| allowance used | 409 | `business_limit_reached` |
| duplicate name on this account | 409 | `business_name_taken` |
| not signed in | 401 | `unauthenticated` |
| provider/DB unavailable | 503 | `businesses_unavailable` |
| cross-site POST | 403 | `untrusted_origin` |
| non-JSON | 415 | `unsupported_media_type` |
| body over 2 KiB | 413 | `payload_too_large` |

All responses are `Cache-Control: no-store, max-age=0`.

## 6. Local demo mode

`AUTH_MODE=local` shows a notice that business creation needs a signed-in
account. No form, no fake business, nothing written to storage. The demo
workspace continues to run exactly as before.

## 7. Limits of this milestone

- The business profile is read-only. Editing name, category, handle or
  description, and deleting/archiving a business, are later milestones.
- Inbox, leads and knowledge are not scoped to the new business yet.
- No paid plan exists, so `canCreate` is false after the first business. The
  upgrade path is a plan change, not a payment flow — billing is out of scope.
- The pgTAP suite could not be executed here (no Docker/Supabase runtime). It is
  written for `npx supabase test db` and is run by the `database` CI job.
