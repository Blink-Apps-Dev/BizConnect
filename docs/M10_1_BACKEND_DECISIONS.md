# M10.1 — Backend and Account Foundation Decisions

**Status:** decision document only. No code, dependency, package file or service
has been changed or installed.
**Date:** 2026-11-16
**Author context:** solo developer, local-first Next.js prototype, no paid
infrastructure yet.
**Related:** [`MULTI_BUSINESS_ARCHITECTURE.md`](MULTI_BUSINESS_ARCHITECTURE.md),
[`PRODUCT_STATUS.md`](PRODUCT_STATUS.md)

This document evaluates the realistic backend options and recommends **one**
stack for BizConnect. It also defines the first implementation sequence,
migration plan, costs, trade-offs and verification gates. It does **not** claim
that any server-side isolation or production security exists today.

---

## 1. Current constraints that drive the decision

The existing application is a single Next.js App Router project with:

- One client route (`/`) and client-side view state.
- No server data layer, API, session, database, migration system or audit trail.
- Two localStorage snapshots:
  - `bizconnect.state.v1` — persona, onboarding, tier, hours and Community data.
  - `bizconnect.workspace.v1` — one Bloom Boutique workspace, currently version 2.
- `businessId` on workspace records, but the active business is implicit and
  client-owned.
- A plan tier in `AppContext`; quotas and lead/conversation limits are enforced
  only in client code.
- No real authentication: sign-in is explicitly mock.
- A deterministic AI engine and seed-specific aliases in `src/lib/ai/knowledge.ts`.
- Only one workspace business, Bloom Boutique (`biz_bloom_boutique`).

The backend must let the existing app keep running while a server-backed path is
introduced. The domain is relational (business → products/services/policies,
customers → conversations → messages/drafts → leads/activity), so a relational
database with transactions and constraints is the appropriate foundation.

---

## 2. Option comparison

Pricing and free-tier facts below were checked against vendor pages on
**16 November 2026**. Prices can change; re-check before purchase.

| Option | Database / auth | Free development | Isolation model | Production path | Main trade-off |
| --- | --- | --- | --- | --- | --- |
| **Supabase Cloud** | Postgres + built-in Auth + RLS + CLI/Studio | Local Docker stack at $0; hosted Free project | Postgres RLS plus server checks; testable with pgTAP | Pro from **$25/mo**; database is portable SQL | Free project pauses after inactivity and has no managed backups; Auth email needs custom SMTP for real users |
| **Neon + Managed Better Auth** | Serverless Postgres + newer managed Better Auth | 1 GB/project, 100 CU-hours, 100 projects, auth up to 60k MAU | Postgres RLS can be enabled; app checks; auth integration is newer | Usage-based, no base fee; roughly $15/mo for a small always-modest workload | More assembly; auth product is newer; scale-to-zero cold starts |
| **Neon + Auth.js/Better Auth self-hosted** | Postgres + open-source auth in the Next app | $0 database + $0 auth libraries | App-layer checks plus RLS if configured | Cheap and portable | You own sessions, email verification, reset, OAuth, MFA and security hardening |
| **PocketBase** | Single binary + SQLite + built-in auth | $0 locally | API rules, not Postgres RLS | One server; no horizontal write scaling | SQLite one-writer limit, no Postgres, weaker relational/reporting path; migration is a rewrite risk |
| **Firebase / Firestore** | NoSQL + Firebase Auth | 1 GiB, 50k reads/20k writes per day, 50k MAU | Separate Security Rules language | Blaze usage-based; Cloud Functions require Blaze | Poor fit for the relational domain, joins/reporting and database-level tenant constraints |
| **Self-hosted Supabase** | Full Supabase stack on your server | $0 licence, but needs ~4 GB RAM / 2 cores / 40 GB minimum | Same RLS model | You operate everything | Backups, upgrades, monitoring and availability become your job; not suitable for this solo project now |

### 2.1 Why not the others

- **PocketBase** is attractive for a tiny prototype, but its embedded SQLite
  database serialises writes and cannot be scaled horizontally without a
  different architecture. BizConnect needs relational joins, transactional
  entitlements and a credible path to tenant-safe production; moving off it
  later would be a data-layer rewrite.
- **Firebase** solves auth quickly but the workspace is relational. Firestore
  would require duplicating/denormalising data, and its security rules are a
  separate system from SQL constraints. Reporting and tenant joins would be
  harder, increasing migration and long-term complexity.
- **Self-hosted Supabase** removes the subscription fee but not the operational
  work: OS hardening, upgrades, secrets, Postgres maintenance, backups,
  monitoring and disaster recovery. That is the wrong use of a solo developer's
  time before product-market fit.
- **Neon + auth** is a credible runner-up. Its free database allowance is more
  generous, it does not pause a project for a week, and Managed Better Auth now
  covers up to 60k MAU on Free. However, its managed auth is newer than
  Supabase Auth, and the project would still need to assemble conventions,
  local auth testing and email delivery. For a first server milestone, that is
  more security surface to own.

### 2.2 Recommendation

**Use Supabase Cloud for Postgres, authentication and database-enforced RLS,
developed locally with the Supabase CLI. Keep all application data access behind
Next.js server code. Use SQL migrations and generated REST/RPC calls rather than
adding an ORM or a second backend.**

This does **not** mean exposing the database directly to the browser. The
architecture is:

```text
Browser
  -> Next.js server (Route Handlers / Server Actions)
       - validates session and membership
       - checks role and entitlement
       - calls Supabase with the user's session / scoped RPC
  -> Supabase Postgres + Auth
       - RLS as defence in depth
       - transactional functions for create-business/quota operations
```

The publishable/anon key may be used by the browser only for auth/session
operations. Tenant tables should not be queried directly from client components.
The secret/service-role key is server-only, restricted to migrations/import
administration, and never shipped to the client. Ideally normal application
queries use the authenticated user context with RLS, not the service role.

**Why this is the best fit for this project:** one developer gets a relational
database, mature authentication, a local zero-cost stack, SQL migrations, RLS
testing tools, a predictable paid upgrade and a portable PostgreSQL schema with
the least new security code to own. The main costs are free-tier pausing,
limited free storage/backups and Supabase-specific auth integration.

---

## 3. Recommended architecture

### 3.1 Components

| Layer | Choice | Notes |
| --- | --- | --- |
| Application | Existing Next.js 15 app | No rewrite; add server route handlers and a repository adapter. |
| Auth | Supabase Auth via `@supabase/ssr` | Cookie-based SSR sessions, middleware token refresh, email/password initially. |
| Database | Supabase Postgres | SQL migrations committed under `supabase/migrations/`. |
| Tenant isolation | Explicit server membership checks + Postgres RLS | Both layers; RLS tests in `supabase/tests/`. |
| Entitlements | Server module + SQL plan/entitlement rows | Server resolves; client receives read-only flags. |
| Migrations | Supabase CLI | One migration history for local and hosted. |
| Local dev | Supabase CLI/Docker stack | Postgres, Auth, Studio; no cloud dependency. |
| Email | Supabase built-in for local/early testing, custom SMTP for real users | Not selected yet; see costs. |
| Hosting | Existing/Next host, separate decision | Vercel Hobby is non-commercial; Pro is $20/mo if used commercially. |
| Client data store | Server adapter; localStorage only as legacy/demo fallback | No dual-write and no localStorage tenant source in server mode. |

No new dependency is added by this document. When implementation begins, the
minimum likely packages are `@supabase/supabase-js`, `@supabase/ssr` and the
Supabase CLI as a dev dependency. That dependency decision needs its own review
and lockfile change. Use the Supabase data API/RPC through the server client so
serverless routes do not each open direct Postgres connections; reserve pooled
direct connections for migrations and maintenance scripts.

### 3.2 Identity and tenancy

The target model from the M10 architecture remains:

```text
auth.users (Supabase-managed)
  -> user_profiles
  -> billing_accounts
       -> subscriptions -> plan_versions
       -> businesses
            -> business_profiles
            -> memberships (user + role) -> invitations
            -> workspace rows (all carry business_id)
            -> assistant_settings / assistant_threads
            -> app_installations
```

- Supabase Auth owns credentials, email verification, reset tokens and sessions.
- `profiles` is the personal profile; it must not be used as the business owner
  name.
- A business is a tenant, not an auth user. The user's active business is a
  preference/session value, never an authorization claim by itself.
- `memberships` has `owner`, `admin`, `agent`, `viewer`; exactly one active owner
  per business, enforced by index and transaction.
- Every tenant table has `business_id NOT NULL` and a foreign key. Composite
  constraints keep child records in the same tenant.
- RLS policies use `auth.uid()` and the membership table; server handlers also
  check membership and role. A missing membership returns `403`/`404`, not an
  empty success.

### 3.3 Entitlements

Implement an entitlement interface before paid behaviour:

```ts
type Entitlements = {
  planId: string;
  businessLimit: number;
  teamSeatLimit: number;
  aiRequestsPerDay: number;
  assistantMessagesPerMonth: number;
  assistantEnabled: boolean;
  appHubMode: "off" | "read" | "write";
  advancedAnalytics: boolean;
};
```

- Resolve entitlements from `subscriptions` + immutable `plan_versions` on the
  server for every sensitive mutation.
- Keep usage counters in transactional rows keyed by billing account/business
  and period.
- Create-business, invitation acceptance and quota consumption must run through
  SQL functions/transactions that lock and check the limit, not a read-then-write
  in the browser.
- Return read-only entitlement data to the client for display. Never trust a
  browser tier to authorize an action.
- Do not integrate payments in M10.1. Free grants and development plan switches
  are local/admin operations; paid plans must not be fabricated.

**Business limits are not final.** The M10 proposal (Free 1, Pro 2, Premium 5)
is a placeholder. The only safe M10.1 assumption is **Free = one owned
business**. Pro/Premium business counts, team seats, assistant quotas and
whether the owner AI allowance is account-wide all require product confirmation.
Store these values as data/configuration so confirming them is not a schema
rewrite.

---

## 4. Local development and environment

### 4.1 Local workflow

1. Install Docker/OrbStack (or a compatible container runtime) on the development
   machine. The Supabase CLI stack runs Postgres, Auth and Studio locally.
2. Add the Supabase CLI as a dev dependency, run `supabase init`, and commit
   `supabase/config.toml`, migrations, seed data and RLS tests.
3. Start the local stack with `supabase start`; use the local URL and keys in an
   untracked `.env.local`. Do not commit local keys.
4. Run migrations with `supabase db reset` for a clean local database.
5. Use a local email inbox (Supabase's local mail UI) for sign-up/reset tests;
   no external email is needed for development.
6. Run `supabase test db` for RLS policy tests and the existing Node tests in
   parallel.

The local workshop environment may not have Docker available. That is acceptable
for this planning phase; implementation must verify Docker availability before
choosing between the local stack and a hosted development project. A hosted Free
project is a fallback, not the primary development loop.

### 4.2 Environment separation

- Local: local Supabase URL/keys, no production data.
- Staging/preview: a separate Supabase project or branch/database; never share
  production secrets with preview deployments.
- Production: separate project, restricted dashboard access, secret/service key
  only in server environment variables, backups enabled.
- Use `.env.local`/host secrets; never commit keys. The publishable key is not a
  secret but still should be environment-specific.
- Do not put Supabase secrets in `NEXT_PUBLIC_*`.

### 4.3 Data access rules

- Browser may use the auth client for sign-in/refresh only.
- Server route handlers use the user-scoped server client so RLS applies.
- The service-role/secret key is used only by controlled migrations, an explicit
  import job and admin maintenance; it bypasses RLS and must never be imported
  into client code.
- Revoke broad `anon`/`authenticated` table grants where possible; expose data
  through server endpoints and narrowly scoped RPCs.
- All writes validate membership, role, entitlement and allowed fields; never
  accept `business_id`, `owner_id` or role from a client body.
- Use parameterized SQL/RPC calls and generated types.

---

## 5. Migration of Bloom Boutique

The current localStorage data must be imported once, explicitly, without
silently uploading or deleting it.

### 5.1 Source mapping

| Current data | Destination | Handling |
| --- | --- | --- |
| `currentPersona` / personal profile | `auth.users` + `profiles` | Authenticated importer becomes the user; no impersonation of a real person. |
| `tier`, `billingCycle` | Free/dev subscription; no paid grant | Import only a valid free/demo entitlement. Never fabricate Pro/Premium. |
| Workspace `business` / `profile` | `businesses` + `business_profiles` | New server UUID; store legacy id in an import map. |
| Products, services, policies | tenant tables | Rewrite `business_id`; preserve semantic ids in legacy map, mint new server ids. |
| Embedded customers | `customers` | Deduplicate only inside the imported business. |
| Conversations, messages, drafts, approvals | tenant tables | Preserve relationships/timestamps/status. |
| Leads, lead notes, activity, notification reads, runs | tenant tables | Import history as sample/imported data where needed. |
| `usage.aiDrafts` | `usage_counters` | Import only today's counter, or start at zero with a visible note. No historical quota grant. |
| Community comments/listings/inquiries/cart | personal/business Community tables | Map persona-owned rows to the user; map store-owned listings to the imported business. Preserve local ids in the map. |
| `switchedStoreId` | Community preference | Do not create a BuildWorks workspace; it is not part of Bloom. |
| Chat/Orgs/AI Hub session history | Not migrated | Session-only today; confirm in the import report. |
| `activeView`, search, modal state | Not migrated | UI-only. |

### 5.2 Import procedure

1. User signs up/signs in. A server-side importer validates the localStorage
   snapshot (version 2) without writing.
2. Show a preview: business name, counts per collection, invalid rows, unknown
   version, and what will not migrate.
3. Require explicit confirmation and offer a downloaded JSON backup.
4. Run a single transaction/controlled import:
   - create/get `billing_accounts` and Free `subscriptions`;
   - create business, profile, owner membership;
   - insert knowledge/workspace/relationships;
   - write `legacy_imports` with a fingerprint and idempotency key.
5. Reconcile counts and foreign keys; show a report. Retrying must not duplicate.
6. Keep the original localStorage untouched until the user verifies the server
   copy. Then mark it read-only/deprecated; do not dual-write.
7. Test with a second account to prove the imported business is inaccessible.

### 5.3 Rollback and cutover

- Feature flag: `DATA_SOURCE=local|server`; default remains `local` until the
  server path passes all gates.
- The legacy import is one-way. If the server import is wrong, discard the
  server tenant (after explicit confirmation), restore the local snapshot and
  fix the importer. Do not merge silently.
- After parity, server becomes the source of truth; localStorage is retained
  only as a demo/export fallback, not a second live database.
- Never seed a new real account with fake Bloom customers; seed data is explicit
  demo/import data and labelled as such.

---

## 6. Costs

### 6.1 Supabase

| Item | Free | Pro |
| --- | --- | --- |
| Monthly price | $0 | from **$25** |
| Database | 500 MB, shared CPU/500 MB RAM | 8 GB disk, $10 compute credit (one Micro); then usage |
| Auth | 50,000 MAU | 100,000 MAU, then per-MAU |
| Egress | 5 GB + 5 GB cached | 250 GB + 250 GB cached |
| File storage | 1 GB | 100 GB |
| Backups | none | daily, 7 days |
| Pausing | after 7 days of low activity | not paused for inactivity |
| Projects | 2 active | each project billed separately |

**Free-tier implications:**

- A demo can pause after a week of low activity; it can be restored, but the
  site will not answer until it is. For a portfolio/demo this is acceptable if
  documented; for users it is not.
- No managed backups. Before importing real data, run and store a manual
  `supabase db dump`/export; test restore.
- 500 MB is enough for a long time for text seed data, but customer assistant
  transcripts, uploads and activity logs can grow. Set retention and monitor.
- Shared CPU has no SLA and may be slow under load; do not promise production
  performance.
- Built-in Auth email is limited to 2 messages/hour and only project-team
  addresses. Real signup/invites/resets need custom SMTP (or an email hook). A
  free transactional email tier may suffice, but that is an additional service
  and must be chosen separately.
- Two active projects: local development avoids consuming a cloud project.

### 6.2 Realistic monthly budget

| Scenario | Estimated monthly |
| --- | --- |
| Local development | $0 (existing machine + Docker) |
| Hosted prototype, no real users | $0 Supabase Free, $0 app host if non-commercial/free tier allows it |
| Commercial launch, minimum credible | Supabase Pro ~$25 + application host ~$20 if Vercel Pro + domain/email ~$1–5 → roughly **$45–50/mo before tax** |
| Alternative app host with commercial free tier | potentially ~$25/mo + domain/email, subject to host limits |
| Paid AI provider | **not included**; must be budgeted separately when enabled |

Vercel's Hobby plan is for personal/non-commercial use; commercial deployment
needs Pro from $20/month. The application host remains a separate decision.
Supabase's Free plan is suitable for development and a low-traffic demo, not a
production promise.

### 6.3 Cost controls

- Stay on local Supabase for day-to-day work.
- Use Free until real external users require persistence/backups; then budget
  Pro.
- Keep message/activity retention bounded.
- No AI provider until explicitly funded; deterministic template remains default.
- Set spend alerts and avoid add-ons; self-hosting is not a cost shortcut for a
  solo developer once operations time is counted.

---

## 7. Security trade-offs and non-claims

### 7.1 Why Supabase is acceptable

- Postgres RLS is a real database boundary when policies are correct and the
  service key is not exposed.
- Auth is mature and integrates with SSR cookies.
- SQL migrations, constraints and transactional functions provide stronger
  tenant guarantees than localStorage.
- Local and hosted environments use the same schema and policies.

### 7.2 Risks introduced by this choice

| Risk | Mitigation |
| --- | --- |
| RLS policy mistake exposes rows | Server-only data access; deny-all default; pgTAP allow/deny tests for every operation and role; no direct table grants where avoidable. |
| Service/secret key leaks and bypasses RLS | Server-only env, separate keys per environment, rotation, never in `NEXT_PUBLIC_*`, never in logs. |
| Free project paused / no backup | Document demo limitation; manual exports; upgrade before real users. |
| Auth email only reaches team | Custom SMTP or email hook before inviting real users. |
| Shared CPU and no SLA | Low-traffic beta only; upgrade/monitor before production. |
| Vendor lock-in | Standard Postgres schema and SQL migrations; auth/session integration would need replacement, so keep auth behind a small adapter. |
| Supabase Auth is a hosted dependency | Keep personal profile data in your schema; test export/recovery path; do not store business-critical data only in auth metadata. |
| Data region/compliance | Choose region deliberately; do not claim compliance before review. |
| Public assistant abuse/cost | Server quotas/rate limits, template default, provider budgets not enabled yet. |
| Local Docker absent | Use hosted dev project or install a compatible runtime; verify before implementation. |

### 7.3 Production security status

**Not production-secure today.** Nothing in the current app authenticates a real
user, authorizes a tenant or prevents localStorage tampering. Even after adding
Supabase, security must not be claimed until:

1. Server membership checks cover every endpoint.
2. RLS tests pass for two users and all roles.
3. Cross-account requests are tested and denied.
4. Entitlements are server-enforced under concurrency.
5. Secrets are server-only and rotation/backup procedures exist.
6. Real email, session expiry, logout and account recovery are tested.
7. The Bloom migration is reconciled and a second account cannot see it.

---

## 8. Implementation sequence for M10.1

These are future tasks. Nothing below is being installed or changed now.

### Step 1 — Freeze and scaffold (1–2 days)

- Record this decision; confirm Docker availability.
- Create a branch and a documentation-only backup.
- Add Supabase project structure only when authorized:
  `supabase/config.toml`, migrations directory, seed policy, RLS test directory.
- Define local/hosted environment variables without committing secrets.

**Exit:** local Supabase starts; empty migrations apply; no application behavior
changes.

### Step 2 — Identity and tenancy schema (3–5 days)

- Migrations for `profiles`, `billing_accounts`, `plan_versions`,
  `subscriptions`, `businesses`, `business_profiles`, `memberships`,
  `audit_events`, `legacy_imports`.
- Owner-only constraint; one Free business limit; membership helper functions.
- Deny-all RLS baseline and policies for own profile/memberships/business.
- SQL tests for select/insert/update/delete as owner, member and non-member.

**Exit:** two authenticated test users cannot see each other's business; server
checks and RLS both pass.

### Step 3 — Auth and server context (3–5 days)

- Supabase SSR client/middleware, sign-in/out, session refresh, protected route
  helper.
- `GET /api/session`, `GET /api/me`, membership-aware business bootstrap.
- `requireUser`, `requireMembership`, `requireRole`, `requireEntitlement`
  helpers; structured 401/403/404 errors.
- Auth tests: signup, verification (local inbox), login, logout, expired session,
  reset, invitation acceptance.

**Exit:** no business data is returned without a valid session and membership.
Existing UI still runs in local mode.

### Step 4 — Server workspace parity and migration tooling (1–2 weeks)

- Add tenant tables for products, services, policies, customers, conversations,
  messages, drafts, approvals, leads, activity, notifications, runs, usage.
- Repository interface with local adapter (unchanged) and server adapter.
- Import preview/commit/reconcile for the Bloom snapshot, idempotent and
  reversible.
- Server-enforced plan caps and an entitlement summary endpoint.
- Feature flag switches reads/writes; no dual-write.

**Exit:** existing M9.6 workflows pass against server persistence; Bloom import
counts match; a second account gets zero rows; local mode still works.

### Step 5 — Hardening and cutover (3–5 days)

- pgTAP CI in the local/CI Supabase stack.
- Integration tests for every server endpoint with two users and roles.
- Manual browser smoke tests at desktop and 390px; existing `npm test`,
  `npx tsc --noEmit`, `npm run build`.
- Backup/restore drill, logout/recovery test, secret scan.
- Keep local demo available; server mode becomes default only after sign-off.

**Exit:** documented test matrix passes; no claim of production security until
hosted staging repeats the same isolation tests.

**Realistic M10.1 estimate:** 4–6 weeks for one developer, with the workspace
parity/import step being the largest. The switcher, paid multi-business limits,
customer assistant and App Hub remain later milestones.

---

## 9. Verification strategy

### 9.1 Database / RLS

For every tenant table, test as two users and each role:

- A member can select/insert/update/delete only rows for their business.
- A non-member gets no rows on read and is rejected on write.
- A viewer cannot write; an agent cannot change settings; an admin cannot change
  billing/ownership.
- A user cannot set `business_id` to another business in an insert/update.
- A child row cannot reference a foreign tenant's parent.
- Service-role-only operations are not reachable from the browser.

Use `supabase test db` (pgTAP) in CI and locally. Policy tests are part of the
definition of done for every table.

### 9.2 Server/API

- Two real auth sessions call every endpoint; assert positive and negative.
- Guess IDs, forged bodies, removed memberships, archived businesses, stale
  revisions and over-limit creation.
- Create-business and AI-usage concurrency tests (parallel requests cannot
  exceed the entitlement).
- Auth: verification, reset, logout, expired/revoked sessions, invitation
  reuse/expiry/wrong-email acceptance.
- Secrets: search the client bundle and repository for service keys.
- Existing tests/build plus browser checks at 1440 and 390.

### 9.3 Migration

- Dry-run report with counts and invalid rows.
- Import twice; assert no duplicates.
- Compare counts/relationships and old/new IDs.
- Verify no BuildWorks workspace or Chat/Orgs history is invented.
- Verify second-user access is denied at both API and RLS layers.
- Backup and restore drill before deleting any local snapshot.

### 9.4 Production gate

Only after all above plus hosted staging tests may the app claim server-side
tenant isolation. Production security is not implied by using Supabase.

---

## 10. Open decisions requiring confirmation

1. **Pro/Premium business limits** — the M10 2/5 proposal is not approved.
   Only Free = 1 owned business is assumed for M10.1.
2. **Team-seat limits** and whether invited members consume seats.
3. **Owner AI allowance:** account-wide or per-business; current daily values
   remain until decided.
4. **Assistant quotas/provider:** Free template-only? monthly caps? paid model?
5. **Downgrade behaviour:** read-only/export-only over-limit businesses.
6. **Team billing:** personal billing account for now or future organisation.
7. **Email provider** and verification/reset policy for real users.
8. **Application host:** Vercel Pro vs another commercial-friendly host.
9. **Data region, retention, deletion grace period and backup policy.**
10. Whether billing/payments are in scope after M10.1 or deferred.

Do not hard-code the proposed paid business limits before these are resolved.
The entitlement schema should store limits as data/configuration.

---

## 11. Explicit non-claims and boundaries

- No backend, auth, database, dependency, package file or app source was changed
  in this planning milestone.
- The current app remains a single-business localStorage prototype.
- Supabase Free does not provide production backups, uptime/SLA or unlimited
  email; it is a development/low-traffic tier.
- No production security has been implemented or verified.
- No paid service is required for the next documentation/decision step; future
  implementation will need a free Supabase project and local Docker, and a paid
  tier only when real users need persistence and backups.

---

## 12. Recommendation summary

**Recommended:** Supabase Cloud (Postgres + Auth + RLS), local Supabase CLI
development, Next.js server-only data access, SQL migrations and pgTAP tenant
tests, with the existing Bloom workspace migrated once behind a feature flag.

**First implementation task:** create the local Supabase scaffold and the
identity/tenancy migration set on a branch, with deny-all RLS plus tests proving
that two users cannot see each other's business. Do not connect the UI, install
production keys, or change localStorage behavior in that task.

**Do next after that:** auth/session helpers and server context, then the
Bloom import and server workspace parity. Do not build the business switcher,
paid limits, assistant or App Hub until cross-account isolation is proven.
