# BizConnect — Multi-Business Architecture

**Status:** planning only — nothing in this document is implemented.
**Date:** 2026-11-16 (M10 planning phase)
**Scope:** personal accounts, business tenancy, memberships, subscriptions,
customer-facing assistants, data migration and the future App Hub.
**Current product:** one local-first workspace for Bloom Boutique. There is no
server, real login, database, billing service or external integration.

This document describes the target architecture and a migration path. The
working prototype must remain runnable in its current local mode during the
transition.

---

## 1. Executive summary

The current application is a **single-browser, single-business demo**. It
already stamps most records with a `businessId`, which is useful, but the active
business, the subscription tier and the signed-in person all live in one
localStorage snapshot. Those are convenience scopes, not a security boundary.

The proposed system separates five ideas that are currently conflated:

1. **User** — one personal login and personal profile.
2. **Billing account** — the subscription owner; initially one per user.
3. **Business** — an isolated tenant with its own workspace, knowledge and
   customer-facing assistant.
4. **Membership** — a user's role and access inside a business.
5. **Entitlement** — server-resolved rights from the subscription, controlling
   how many businesses, seats, AI requests and assistant messages are allowed.

A personal user gets one owned business on Free. Paid plans add business slots.
Invited team members do not consume the owner's business slots. A business
switcher changes the active tenant only after the server verifies membership.

**Recommended implementation boundary:** first reach server-backed parity for
the existing single business, *then* add business switching. Do not build the
switcher on top of localStorage and retrofit authorization later.

No dependency, paid service or vendor has been selected or added by this
planning milestone.

---

## 2. Current architecture (as built)

### 2.1 Runtime and state

- Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, framer-motion.
- One client route, `/`. Navigation is `activeView` state; no deep links.
- No backend, database, session cookie, authorization layer or audit trail.
- No real auth: the sign-in modal is explicitly mock authentication.
- All state is in the browser and readable/editable by anyone with access to the
  browser profile.

Two localStorage keys hold everything:

| Key | Owner | Contents |
| --- | --- | --- |
| `bizconnect.state.v1` | `AppContext` | Active persona/store, onboarding, plan tier, billing cycle, role, store hours, Community comments, local Marketplace listings, inquiries and cart. |
| `bizconnect.workspace.v1` | `WorkspaceProvider` | The complete `WorkspaceState`: business, profile, products, services, policies, campaigns, conversations, messages, drafts, approvals, leads, activity, notification read marks, automation runs and daily AI usage. |

### 2.2 How tenancy works today

- `WorkspaceState.business` is the single source of the active tenant.
- Products, policies, services, conversations, messages, drafts, leads,
  activity, campaigns and runs all carry `businessId`.
- Reducers, selectors, the Knowledge Centre and the reply engine compare against
  `state.business.id` and ignore foreign rows. This is good preparation for a
  server, but it is **client-side filtering only**.
- Only Bloom Boutique (`biz_bloom_boutique`) has a workspace. Switching the
  Community persona or the Bloom/BuildWorks store account changes the Community
  `ownerId`; the Business Inbox, Knowledge and Leads remain Bloom Boutique.
- The plan tier comes from `AppContext`, and the workspace derives limits from
  that tier. Usage (`usage.aiDrafts`) lives inside the one workspace.
- AI aliases in `src/lib/ai/knowledge.ts` are keyed to seed product/service IDs
  (`prod_floral`, `svc_bulk`, etc.), so retrieval is not yet business-generic.

### 2.3 What is genuinely functional

- Local workspace CRUD, draft generation, approval, escalation, leads/customers,
  activity, notifications and knowledge retrieval.
- Client-side plan caps for shared daily AI requests, conversations and active
  leads.
- Community comments, local Marketplace listings/inquiries/cart, per-account
  filtering.
- Session-only Chat, Orgs, calls and AI Hub conversation history.

### 2.4 What must not be mistaken for production security

| Concern | Today | Consequence |
| --- | --- | --- |
| Identity | Mock login / persona switch | No verified user identity. |
| Tenant authorization | Client filters `businessId` | A user can edit storage or call client code directly. |
| Plan enforcement | Client-side checks | Limits are bypassable. |
| Data isolation | One browser snapshot | No server-side boundary between users. |
| Auditability | Activity is local UI data | No trustworthy audit log. |
| Customer AI | None | No public endpoint, visitor identity, rate limit or retention policy. |
| App Hub | None | No installed-app, OAuth-token or scope model. |

### 2.5 Gaps that motivate this design

1. Personal vs business identity is conflated (`currentPersona` supplies the
   workspace owner name and hours).
2. There is exactly one workspace snapshot and one implicit active business.
3. Subscription tier is a browser setting, not a server entitlement.
4. No `users`, `businesses`, `memberships`, invitations or role checks exist.
5. No per-business assistant configuration or public customer channel exists.
6. Knowledge retrieval contains Bloom-specific aliases.
7. AI usage is stored inside the tenant snapshot, which would multiply quotas if
   copied per business.
8. There is no concurrency control, migration ledger or server audit trail.
9. There is no App Hub registry, install or connector-token model.

---

## 3. Target architecture

### 3.1 Principles

1. **Server derives the tenant.** A browser may say which business it wants, but
   every request resolves the business through an authenticated membership.
2. **Deny by default.** Missing membership, role, entitlement or published
   knowledge means no access.
3. **Personal identity is global; business data is tenant-local.**
4. **Entitlements are resolved server-side** from a billing account and plan
   version. Client flags are display hints only.
5. **One active workspace snapshot in the client.** Switching tenants resets it;
   never merge two businesses in one React state tree.
6. **Keep the UI and deterministic engine.** Evolve through adapters rather than
   rewriting the working product in one step.
7. **Modular monolith first.** One deployable server with clear modules is more
   suitable for one developer than microservices.
8. **Approved applications only.** The App Hub is a reviewed registry, not an
   arbitrary plugin runtime.

### 3.2 Proposed topology

```text
Browser (Next.js UI)
  |  HTTPS, HttpOnly session cookie
  v
Next.js server / BFF
  |-- auth + membership + entitlement middleware
  |-- business workspace API
  |-- public assistant API
  |-- billing webhook adapter (future)
  |-- App Hub launch/connect API
  |
  +--> PostgreSQL (users, businesses, memberships, workspace data,
  |                 assistant threads, usage, audit, app installs)
  +--> object storage (future uploads/exports; not needed for v1)
  +--> email provider (invitations, handoff notices; future)
  +--> job queue (future App Hub sync, assistant moderation; optional at first)
  +--> AI provider adapter (server-only key; deterministic template default)
```

A single relational database is the recommended baseline because the domain is
highly relational and needs transactions, constraints and tenant-scoped joins.
The specific hosting, database vendor and OIDC provider remain open decisions.
PostgreSQL and a managed OIDC provider are the default evaluation targets, not a
purchase decision.

### 3.3 Identity and account model

```text
User 1---1 PersonalProfile
  |
  +---1 BillingAccount 1---* Subscription
  |         |
  |         +---* Business (owned)
  |
  +---* Membership *---1 Business
  |         |
  |         +---* Invitation
  |
  +---* Community records (comments, marketplace activity)

Business 1---1 BusinessProfile
  |---1 AssistantSettings
  |---* Products / Services / Policies
  |---* Customers / Conversations / Messages / Drafts / Leads / Activity
  |---* AssistantThreads / AssistantMessages
  |---* AppInstallations
```

- A **user** is one verified personal account. Email is unique. A user can own or
  join multiple businesses.
- A **billing account** holds the subscription. For the first implementation it
  is one personal billing account per user. This preserves “one personal account
  per user” while leaving room for a future team/organisation billing account.
- A **business** is the tenant. It is not a login. Every business belongs to one
  billing account and has exactly one active owner membership.
- A **membership** links a user to a business with a role. The same user can be
  owner of one business and agent in another.
- A **personal profile** is global: display name, avatar, handle, preferences.
- A **business profile** is public-facing and tenant-owned: business name, handle,
  category, city, support contact, hours, timezone and currency.

### 3.4 Roles and permissions

| Capability | Owner | Admin | Agent | Viewer |
| --- | --- | --- | --- | --- |
| View workspace | Yes | Yes | Yes | Yes |
| Reply/draft/leads/customers | Yes | Yes | Yes | Read only |
| Edit knowledge/products/services | Yes | Yes | Optional (default no) | No |
| Assistant settings | Yes | Yes | No | No |
| Invite/remove members | Yes | Yes | No | No |
| Billing/plan/business deletion | Yes | No | No | No |
| App Hub install/connect | Yes | Yes | No | No |
| Transfer ownership | Yes (two-step) | No | No | No |

There must be exactly one active `owner` per business. Enforce this with a
partial unique index (for example, unique `business_id` where `role = 'owner'
and status = 'active'`) and require an explicit ownership-transfer transaction;
never allow “last owner removed”.

### 3.5 Personal versus business profiles

Current `BusinessProfile.ownerName` and `ownerRole` are synchronised from the
Community persona. That must stop.

- Personal name, avatar and personal handle live in `user_profiles`.
- A business's public identity lives in `business_profiles` and is edited in
  Business Settings, not by switching a Community persona.
- The owner's display name is derived from the owner membership when needed, but
  it is not part of the business's public knowledge unless the owner explicitly
  publishes a contact name.
- Store hours, timezone, currency and support contact become business settings.
  They must not be global `AppContext` fields.
- The customer-facing assistant should introduce itself as the business, not
  expose the owner's personal name or masked phone unless configured.

### 3.6 Business limits and how additional businesses count

Proposed plan values (to be confirmed before implementation; prices and existing
workspace limits stay unchanged during planning):

| Entitlement | Free | Pro | Premium |
| --- | --- | ---: | ---: |
| Owned businesses | 1 | 2 | 5 |
| Team seats per owned business | 1 | 3 | 10 |
| Owner AI requests/day (account-wide) | 3 | 25 | 100 |
| Customer assistant | Template only | Included, capped | Included, higher cap |
| Customer assistant messages/month | 100 | 1,000 | 5,000 |
| App Hub | Not available | Read-only approved apps | Approved apps, write connectors |
| Advanced analytics | No | No | Yes |

Rules:

- The count is of **owned businesses under the billing account**, not
  memberships. Being invited into someone else's business never consumes a slot.
- Archived businesses still count while their data is retained. Permanently
  deleted businesses release a slot. This avoids archive/create churn.
- Creation, restore and ownership acceptance are server mutations that check
  `business_limit` transactionally. A client-side “Add business” button is never
  the enforcement point.
- On downgrade, existing businesses are **not deleted**. The owner selects which
  businesses remain writable; the rest become read-only/exportable until the
  plan is upgraded or businesses are permanently deleted. The server refuses new
  writes to over-limit businesses.
- Ownership transfer does not silently release or consume a slot; both billing
  accounts are re-evaluated.
- Customer assistant quotas are separate from owner AI requests. A customer
  conversation must never consume the owner's daily Inbox/AI Hub allowance.

### 3.7 Central entitlement service

One server module resolves entitlements:

```ts
resolveEntitlements({ billingAccountId, at }): {
  planId, planVersion,
  businessLimit, teamSeatLimit,
  aiRequestsPerDay, assistantMessagesPerMonth,
  assistantProviderMode, appHubMode, advancedAnalytics,
  effectiveFrom, graceUntil
}
```

- `plan_versions` are immutable; subscriptions point at a version.
- Entitlement overrides are explicit, audited rows, not hard-coded user checks.
- The client receives a read-only view (`canCreateBusiness`, remaining counts,
  feature flags). The server re-resolves for every sensitive mutation.
- AI usage is stored in `usage_counters` keyed by billing account, business and
  metric/period. The daily owner allowance is **account-wide** so adding a
  business cannot multiply the daily quota. Per-business usage remains visible
  for reporting and abuse detection.
- Payment webhooks (when payments exist) must be idempotent, signature-verified
  and applied in a transaction. Billing is not part of this milestone.
- No entitlement may be inferred from a JWT claim alone when it can change
  server-side.

---

## 4. Proposed data model

All tenant tables carry a mandatory `business_id`. IDs are server-minted UUIDs
or ULIDs; the client never chooses a tenant or primary key. Timestamps are UTC.

### 4.1 Identity, billing and tenancy

| Table | Important fields / rules |
| --- | --- |
| `users` | `id`, verified `email` unique, `created_at`, `status`. |
| `user_profiles` | `user_id` unique, display name, avatar, personal handle, locale. |
| `billing_accounts` | `id`, `owner_user_id`, display name, status. |
| `plan_versions` | Immutable limits/features JSON, version, effective dates. |
| `subscriptions` | `billing_account_id`, `plan_version_id`, status, period, provider refs, grace. |
| `entitlement_overrides` | Explicit, scoped, expiring grants with reason and audit. |
| `businesses` | `id`, `billing_account_id`, status (`active`/`archived`), created/deleted timestamps. |
| `business_profiles` | `business_id` unique, name, handle unique, category, city, support email/phone, timezone, currency, hours. |
| `memberships` | `user_id`, `business_id`, role, status; unique active user/business pair. |
| `invitations` | Hashed token, business, email, role, inviter, expiry, accepted/revoked at. |
| `audit_events` | Actor, business, action, target, IP/request id, redacted metadata. |

### 4.2 Business workspace

| Table | Notes |
| --- | --- |
| `products` | Tenant-scoped catalogue; SKU unique per business, never globally. |
| `services` | Tenant-scoped service definitions. |
| `policies` | Delivery/returns/payment/FAQ etc.; `kind`, `status`. |
| `business_knowledge_documents` | Optional future extracted/chunked knowledge with source version. Not needed to start. |
| `customers` | Per-business customer record; dedupe only within a business. |
| `conversations` | Social/inbox threads; source and `business_id`. |
| `messages` | Conversation messages; can include assistant handoff transcript. |
| `drafts`, `approvals` | AI reply drafts and owner decisions. |
| `leads`, `lead_notes` | Pipeline; references customer and conversation within the same tenant. |
| `activity_events` | Append-only business event log. |
| `notification_reads` | Per-user/business read marks. |
| `automation_runs` | Future jobs; tenant-scoped. |
| `usage_counters` | Billing account/business/metric/period; increment transactionally. |

Every foreign key between tenant tables must include or validate the same
`business_id`. A database constraint or trigger should reject a lead linked to a
conversation from another tenant. Application checks alone are not enough.

### 4.3 Customer-facing assistant

| Table | Notes |
| --- | --- |
| `assistant_settings` | One row per business; see section 6. |
| `assistant_threads` | `business_id`, random public token, visitor session id, status, consent/retention, created/last message. |
| `assistant_messages` | Thread/business, role (`visitor`/`assistant`/`system`), body, citations, provider/model metadata, safety flags. |
| `assistant_handoffs` | Thread, requesting reason, linked owner conversation, assignee, status. |
| `assistant_rate_limits` | Per-business/IP/session counters, bounded windows. |

Do not reuse the simulated social `conversations` table for anonymous public
chat. A handoff may create a normal owner conversation with a source like
`website_assistant`, copying the relevant transcript after consent.

### 4.4 App Hub

| Table | Notes |
| --- | --- |
| `app_definitions` | Reviewed catalogue: slug, name, scopes, launch URL, OAuth metadata, status. |
| `app_installations` | Business + app + installed_by + config + status. |
| `app_connections` | Encrypted provider tokens, refresh status, scopes, expiry. Server-only. |
| `app_events` | Install, launch, disconnect, webhook result; no raw tokens. |

### 4.5 Tenant enforcement

1. API/service functions take a **resolved membership context**, not a raw
   `businessId` from the body.
2. Every query includes `business_id = context.businessId`.
3. Enable PostgreSQL row-level security on tenant tables as defence in depth,
   setting the user/business context per transaction. Application scoping remains
   required because RLS does not replace correct queries.
4. Composite uniqueness such as `(business_id, sku)` prevents cross-tenant
   collisions.
5. Server-generated public tokens never become authorization for private data.
6. Integration tests must attempt horizontal access with two real accounts and
   assert `403`/`404`, not just check that the UI hides a button.

---

## 5. Safe business switching

### 5.1 Server flow

1. User signs in and receives an HttpOnly, Secure, SameSite session cookie.
2. `GET /api/session` returns the user's memberships and the last active
   `businessId` **only if the membership is still active**.
3. The client requests a business bootstrap:
   `GET /api/businesses/:businessId/bootstrap`.
4. The server verifies membership (and, for sensitive operations, role and
   entitlement) and returns only that business's workspace DTO.
5. Switching calls `POST /api/session/active-business` with the target id. The
   server rechecks membership and updates a per-user preference/session.
6. The client aborts in-flight requests, clears all business-scoped caches and
   selection state, and remounts the workspace provider keyed by `businessId`.
7. A stale response from the previous tenant must be discarded by request key or
   abort signal, never merged into the new tenant.

### 5.2 Client rules

- Keep only one full workspace snapshot in memory.
- Do not persist tenant records in localStorage after server migration.
- Cache keys include `businessId`; do not share `['products']` across tenants.
- Clear `focusConversationId`, `focusLeadId`, `focusCustomerId`, notices,
  assistant thread ids and unsaved editors on switch.
- A removed membership or expired session must force a re-auth/membership refresh,
  not fall back to the previous business.
- Add a lightweight business switcher for users with more than one membership,
  plus a “Create business” action gated by `canCreateBusiness`.
- Use optimistic concurrency: each business has a revision/ETag. Mutations send
  the expected revision; a mismatch returns `409` and the client refetches.

### 5.3 Failure cases

| Case | Required behaviour |
| --- | --- |
| Membership revoked while active | Next request returns 403; clear workspace and show membership picker. |
| Business archived | Read-only or forced switch; no writes. |
| Downgrade over business limit | Extra businesses read-only; owner chooses writable set. |
| Stale tab after switch | Revision mismatch or session mismatch; refetch, never overwrite another tenant. |
| Concurrent edits | `409` conflict, show reload/merge choice. |
| Deleted business | 404 with no data returned; switcher removes it. |

---

## 6. Customer-facing AI assistant

Each business gets an independent, configurable assistant. It is separate from
the owner's AI Hub and Inbox drafting, and it must never read another tenant's
knowledge.

### 6.1 Configuration (`assistant_settings`)

- `enabled`, public slug, display name, greeting, tone/persona.
- Allowed knowledge categories and whether draft/internal records are eligible
  (customer retrieval should normally be published records only).
- Business hours/timezone and after-hours wording.
- Handoff destination (email or owner inbox), handoff message and triggers.
- Provider mode (`template` initially; approved LLM later), model tier, max output
  and monthly message cap.
- Allowed embed origins, rate limits, consent/privacy text and retention days.
- Whether to collect an email/phone (default no) and what it is used for.
- Escalation rules for refunds, complaints, legal, safety and unknown answers.

### 6.2 Public access flow

```text
Visitor widget (business public slug)
  -> GET  /api/public/businesses/:slug/assistant
  -> POST /api/public/businesses/:slug/assistant/threads
       - creates random thread token, sets scoped visitor cookie
       - rate-limits by IP + business + session
  -> POST /api/public/assistant/threads/:threadToken/messages
       - resolves business from the thread, never from request body
       - checks assistant enabled + monthly entitlement
       - retrieves published business knowledge only
       - calls the server-side provider
       - stores visitor + assistant messages and citations
       - optionally hands off to the owner inbox
```

- Public responses expose only the business profile, published knowledge,
  approved assistant messages and a thread token.
- No provider API key, internal prompt, customer record, lead note, draft,
  internal policy or other business data may reach the browser.
- Rate limit by IP, session and business; cap message length and thread turns;
  add abuse monitoring and optional CAPTCHA if traffic warrants it.
- Treat visitor text as untrusted. Defend against prompt injection, attempts to
  reveal system prompts or other tenants, and requests for unpublished data.
- Only perform side effects through explicit server tools. The first assistant
  should be read-only: answer and hand off; no order changes, refunds or posting.
- Public assistant usage is metered separately from owner AI usage. A cap reached
  returns a clear handoff/closed state rather than silently continuing.

### 6.3 Knowledge retrieval

The current deterministic engine must become business-generic:

- Remove seed-ID alias maps (`prod_floral`, `svc_bulk`, etc.) from the tenant
  retrieval path.
- Build candidates from each business's own names, SKUs, categories, tags,
  descriptions and approved FAQs.
- Escape/parameterize search; never concatenate untrusted text into SQL.
- Keep source citations on every answer and store the retrieval snapshot used.
- Publish only records with `status = published` to the public assistant.
- On missing knowledge, escalate/hand off. Never invent price, stock, delivery
  promises, refunds or discounts.
- Embeddings/vector search are optional later; they are not required for the
  first server-backed assistant and would add cost/complexity. Start with
  tenant-scoped lexical/full-text retrieval plus the existing deterministic
  reasoning.

### 6.4 Storage and privacy

- Store assistant threads per business. The owner can list/read them only with
  membership and appropriate role.
- Anonymous visitors get an opaque session; do not create a customer identity
  unless they provide contact details with consent.
- Retention is per business (default proposal: 30 days for anonymous threads;
  transcripts kept only when handed off or consented).
- Provide delete/export for a business and redact PII from logs.
- Assistant transcripts must not be included in AI training or cross-business
  analytics without explicit consent.
- Handoff creates a normal owner conversation only once, idempotently, and never
  duplicates messages on retry.

---

## 7. Ownership, invitations and teams

- Creating a business creates the business, profile, owner membership and
  assistant defaults in one transaction, after checking the entitlement.
- Invitations are email-bound, hashed at rest, expire (proposal: 7 days), can be
  revoked, and are single-use. Acceptance verifies the signed-in email matches.
- Roles are checked server-side on every operation; UI hiding is not security.
- Removing a member revokes sessions/caches on the next request and reassigns
  owned work only through an explicit transfer.
- Ownership transfer requires the current owner to initiate and the recipient to
  accept; it must be audited and cannot leave the business ownerless.
- Seat limits are checked when an invitation is accepted, not merely when sent.
- Future team billing can attach the subscription to a team billing account; the
  initial personal billing account should not make that impossible.

---

## 8. Future App Hub

The App Hub is for approved external applications such as YouTube. It is not a
marketplace for arbitrary code and it must not bypass tenant authorization.

### 8.1 Model

- **Definition:** reviewed app metadata, requested scopes, launch URL, OAuth
  configuration, support/contact and status. Only platform-reviewed definitions
  are visible.
- **Installation:** per business, installed by owner/admin, with configuration
  and entitlement checks.
- **Connection:** provider OAuth tokens encrypted server-side, scoped to the
  business, with refresh/expiry and revocation. Tokens never reach the browser.
- **Launch:** server checks membership, installation, entitlement and connection;
  returns a short-lived signed launch URL or starts OAuth. External pages open in
  a controlled window/iframe with CSP and sandbox restrictions where supported.
- **Events:** install, launch, connect, disconnect and webhook outcomes are
  audited; tokens and payload secrets are redacted.
- **Uninstall:** revoke tokens and stop future jobs; retain only the audit record
  required by policy.

### 8.2 YouTube example

1. Owner installs “YouTube” for one business and reviews scopes.
2. Server performs OAuth with state/PKCE and stores the refresh token encrypted.
3. Initial scope is read-only channel/insights data. Publishing/uploading is a
   later, separately reviewed write scope.
4. A background worker syncs approved metrics into business analytics; it never
   writes them into another tenant.
5. An assistant action that would publish requires an explicit owner approval and
   an entitlement; it is not an autonomous side effect.

### 8.3 Security constraints

- No arbitrary third-party JavaScript inside BizConnect.
- Allowlist origins and redirect URLs; validate OAuth state and PKCE.
- Verify webhook signatures, deduplicate events and store minimal payloads.
- Least-privilege scopes, per-business connections, rotation/revocation.
- Rate-limit and monitor connector jobs; failures must not block the core inbox.
- Do not expose tokens in logs, client state, URLs or error messages.

---

## 9. API and authorization shape

### 9.1 Endpoint outline

```text
POST   /api/auth/*                         session/OIDC callbacks
GET    /api/me                             personal profile + memberships
GET    /api/session                        active business + entitlements view
POST   /api/session/active-business        membership-checked switch
GET    /api/billing                        plan/entitlement summary
GET    /api/businesses                     memberships/owned businesses
POST   /api/businesses                     entitlement-checked create
GET    /api/businesses/:id/bootstrap       active workspace DTO
PATCH  /api/businesses/:id                 settings (owner/admin)
GET    /api/businesses/:id/{products,services,policies,...}
POST   /api/businesses/:id/{...}           scoped mutations
GET    /api/businesses/:id/assistant       assistant settings (owner/admin)
PATCH  /api/businesses/:id/assistant
GET    /api/businesses/:id/assistant/threads
POST   /api/businesses/:id/members/invite
POST   /api/invitations/accept
GET    /api/apps                           approved catalogue
POST   /api/businesses/:id/apps/:slug/install
GET    /api/public/businesses/:slug/assistant
POST   /api/public/businesses/:slug/assistant/threads
POST   /api/public/assistant/threads/:token/messages
```

- Public routes are the only unauthenticated data routes and return public DTOs.
- Internal routes resolve user → membership → role → entitlement. Never trust a
  `businessId` in a request body as proof of access.
- Return `401` for no session, `403` for no membership/role/entitlement and `404`
  for resources that do not exist **in the resolved tenant**. Avoid leaking
  whether another tenant's id exists.
- Validate all input with a schema; enforce field allowlists so clients cannot set
  `business_id`, `owner_id`, status or timestamps directly.
- Add CSRF protection for cookie-authenticated mutations, secure headers, request
  size limits and rate limits.
- Use transactions for membership creation, approvals/leads, invitations,
  usage increments and handoffs.

### 9.2 Backend choice and dependencies

No backend package or paid service has been added. Before implementation, the
project needs an explicit decision on:

- hosting/runtime for the Next.js server and database,
- managed PostgreSQL vs self-hosted,
- OIDC/auth provider or a self-hosted auth library,
- email delivery for invitations/handoffs,
- object storage (only when uploads/exports exist),
- a queue/scheduler (only when App Hub sync or background automation exists),
- AI provider and budget (only when moving beyond the deterministic template).

Decision criteria: server-side authorization support, transactional database,
regional/data-residency needs, predictable cost at low volume, export/backup
options, one-developer operability and a clear path to deleting user data. A
vendor is not selected in this document.

### 9.3 Suggested module boundaries

```text
src/server/
  auth/            session, OIDC, invitations
  tenancy/         businesses, memberships, roles, switching
  entitlements/    plans, subscriptions, usage
  workspace/       products, policies, inbox, leads, activity
  assistant/       settings, retrieval, public threads, handoff
  apps/            registry, installs, OAuth connections
  db/              schema, migrations, repositories, RLS helpers
  http/            route handlers, validation, errors, CSRF, rate limits
```

Keep the existing pure domain helpers (`plans.ts`, knowledge builders, reply
engine) where practical. Add a repository interface with a local adapter for the
demo and a server adapter for production, then switch by feature flag.

---

## 10. Migration strategy

### 10.1 Preconditions

- Take a source backup before migration work.
- Freeze the shape of `bizconnect.state.v1` and `bizconnect.workspace.v1` during
  the server cutover; record the workspace version (currently 2).
- Keep the current local app runnable as an explicit **demo mode** until server
  parity is proven.
- Do not silently upload browser data. Import is a deliberate, authenticated,
  user-confirmed action with a preview.

### 10.2 Mapping

| Legacy | New owner | Notes |
| --- | --- | --- |
| Persona (`currentPersona`) | `users` + `user_profiles` | Demo persona becomes the signed-in user during an import; never a real identity claim. |
| `tier` / `billingCycle` | `subscriptions` | Imported as a demo/free grant only; no paid entitlement is fabricated. |
| `business` + `profile` | `businesses` + `business_profiles` | Bloom Boutique becomes one business under the importing user. New UUID; retain `legacy_id` for traceability. |
| `products`, `services`, `policies` | same names | Remap tenant id; preserve record ids only if unique per tenant. |
| `customers` embedded in conversations | `customers` | Deduplicate only inside the imported business. |
| `conversations`, `messages`, `drafts`, `approvals` | same | Preserve relationships and timestamps. |
| `leads`, lead notes | same | Keep customer/conversation links inside the tenant. |
| `activity`, notification reads | same | Import as historical records, marked imported where needed. |
| `usage.aiDrafts` | `usage_counters` | Import today's counter only, or start at zero with a note; do not grant historical quota. |
| Community comments/listings/inquiries/cart | personal user records | Persona-owned records map to the user; store-owned listings map to the imported business. Preserve local ids in a legacy map. |
| `switchedStoreId` | Community preference | Not a business membership; do not create a BuildWorks workspace. |
| Chat/Orgs/AI Hub history | **not imported** | Session-only today; explicitly out of scope. |

### 10.3 Import procedure

1. Authenticate the user and check whether an import already exists for this
   user + legacy fingerprint (`legacy_imports`).
2. Parse and validate the local snapshot without writing. Show counts, version,
   unknown/invalid rows and a warning that Chat/Orgs history is not included.
3. Require explicit confirmation and offer a downloadable JSON backup.
4. In one transaction: create/attach the user's business slot, business, profile,
   owner membership, knowledge and workspace records; write the legacy id map.
5. Record an idempotency key and import audit event. Retrying must not duplicate
   records.
6. Reconcile counts/checksums and run tenant-scope assertions. Show a report.
7. Keep the local snapshot in a read-only `legacy` backup for rollback; do not
   delete it until the user confirms the server copy.
8. Switch the UI to the server adapter only after successful reconciliation.

### 10.4 Failure and rollback

- If the import fails, the local demo remains the source of truth and no partial
  tenant is visible.
- Import must be idempotent and safe to retry.
- A feature flag switches back to local mode during the transition.
- Never merge imported data into an existing business without an explicit
  user choice and a preview of conflicts.
- Seeded demo customers must be labelled sample data; production imports should
  not fabricate a pipeline.

---

## 11. Security, privacy and production readiness

### 11.1 Threat model and controls

| Risk | Control |
| --- | --- |
| IDOR / guessing another business id | Resolve membership on every request; tenant-scoped queries; test 403/404 across accounts. |
| Role escalation | Server role checks; owner-only billing/deletion/transfer; no client role claims. |
| Cross-tenant knowledge leak in AI | Tenant-scoped retrieval; published-only public retrieval; citations; negative tests with two businesses. |
| Public assistant prompt injection | Treat visitor text as untrusted; isolate instructions; read-only tools; no secret/system-prompt disclosure. |
| AI cost abuse | Server quotas, rate limits, per-IP/session caps, budget alerts, provider timeouts. |
| Invitation theft | Hashed single-use tokens, email binding, expiry, revocation, audit. |
| Billing webhook forgery | Signature verification, replay protection, idempotent transactions. |
| App OAuth token theft | Encrypted at rest, server-only, scoped per business, revoke on uninstall. |
| XSS/session theft | HttpOnly/Secure/SameSite cookies, CSP, no tokens in localStorage, output escaping. |
| Data loss | Backups, migrations, import preview/rollback, deletion grace period. |
| Log leakage | Redact message bodies, emails, tokens and provider payloads. |

### 11.2 Privacy requirements

- Collect only what a business needs; do not require customer email/phone for a
  public assistant question.
- Per-business retention and deletion; export on request.
- Keep customers scoped to one business. Do not build a global customer graph.
- State clearly whether assistant transcripts are used for model improvement; the
  default must be no.
- Mask phone numbers in UI where possible; encrypt sensitive fields at rest if
  stored.
- Add terms/privacy links and consent copy before collecting any real PII.

### 11.3 Production-secure definition

A feature is production-secure only when:

1. The server authenticates the user and authorizes the business/role.
2. The database enforces tenant foreign keys and the query is tenant-scoped.
3. Entitlements are resolved server-side and cannot be bypassed by editing the
   client.
4. Negative cross-account tests pass.
5. Audit events exist for sensitive changes.
6. Secrets never enter the browser, repository or logs.
7. Rate limits, backups, retention and deletion paths are documented and tested.

The current app meets none of these for multi-user use. It remains a prototype.

---

## 12. Implementation sequence (one developer)

Estimates are planning ranges, not commitments. Each phase ships behind a flag
and has an exit test.

### Phase M10.1 — Decisions and backend foundation (1–2 weeks)

- Confirm plan/business/assistant limits and hosting/auth choices.
- Threat model, data-flow diagram, schema and migration ADRs.
- Add auth/session and server-only environment configuration.
- Set up migrations, repository layer, CI checks and backup/restore drill.

**Exit:** a signed-in user can read their own empty profile; no tenant data yet.

### Phase M10.2 — Single-business server parity (2–4 weeks)

- Implement users, billing account, one business, owner membership, workspace
  schema and server APIs.
- Move products/services/policies/inbox/leads/activity behind a repository
  adapter; keep the deterministic engine.
- Import Bloom Boutique with preview and reconciliation.
- Run the current UI against the server in a feature-flagged mode.

**Exit:** all current M9.6 workflows pass with server persistence, and a second
account cannot read the first account's data. Still one business.

### Phase M10.3 — Businesses, roles and switching (2–3 weeks)

- Add membership roles, invitations, business creation and the switcher.
- Enforce business limits and account-wide AI usage.
- Add read-only downgrade/archive behaviour, concurrency revisions and audit.
- Add “create business” with empty (not seeded) knowledge.

**Exit:** one user can own the Free business plus entitled extras, switch safely,
and two accounts/memberships pass positive and negative access tests.

### Phase M10.4 — Customer assistant and handoff (2–3 weeks)

- Add assistant settings, public endpoints, tenant-scoped retrieval, quotas and
  rate limits.
- Store assistant threads/messages; implement handoff to the owner inbox.
- Replace seed-specific aliases with business-generic retrieval.
- Add privacy/retention controls and abuse tests.

**Exit:** two businesses have isolated assistants; a public visitor can ask a
question, receive a grounded answer, and hand off; cross-tenant retrieval tests
fail closed.

### Phase M10.5 — App Hub foundation (2–3 weeks, later)

- Registry, reviewed definitions, installs, scopes, OAuth connection storage,
  safe launch and audit.
- Start with a read-only YouTube connection; no autonomous publishing.

**Exit:** an owner can install/revoke a reviewed app for one business; tokens are
never exposed to the browser and another business cannot use the installation.

**Realistic overall range:** 9–15 weeks for one developer, excluding payment
provider integration, legal review and external app approval. The App Hub should
not delay the account/tenant foundation.

### Testing strategy per phase

- Unit tests for entitlements, role matrices, business-slot counting and import
  mapping.
- Integration tests against a real relational database with two users, two
  billing accounts and at least three businesses.
- Negative tests: guessed IDs, removed membership, foreign child rows, downgrade,
  archived business, over-limit creation, stale revision, invalid invite.
- Public assistant tests: disabled assistant, cap reached, prompt injection,
  cross-tenant knowledge, handoff idempotency, retention deletion.
- Migration rehearsal with the real local snapshot and count reconciliation.
- Browser smoke tests for switching, empty states and 390px layouts.
- Load/abuse checks for the public assistant before exposing it.

---

## 13. Risks and dependencies

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Scope explosion | Foundation slips; UI drifts | Ship M10.2 parity before switching/assistant. |
| Tenant leak | Critical privacy breach | Server-derived tenant, RLS defence, two-account tests, review checklist. |
| Migration data loss | Loses the demo/business | Preview, idempotent import, backup, reconciliation, rollback flag. |
| Auth lockout / invite failure | Owners cannot access | Test recovery, support path, email fallback, owner recovery procedure. |
| Entitlement bypass | Revenue/abuse | Resolve on server, transactional counters, no client trust. |
| AI cost or abuse | Unexpected bill | Caps, rate limits, template default, provider budget alerts. |
| Public prompt injection | Data leak or bad answer | Published-only retrieval, read-only tools, output controls, audits. |
| App token compromise | External account damage | Encryption, least scopes, revocation, no client tokens, review. |
| One-developer operations | Outages, slow delivery | Modular monolith, managed infrastructure, runbooks, backups. |
| Plan/business rules unresolved | Rework | Sign off limits before schema and UI. |
| Seed/demo confusion | Fake data in real tenant | Explicit demo mode; never seed a production business silently. |

Dependencies to resolve before M10.1: backend host, relational database, auth
provider/library, email, budget for AI usage, legal/privacy copy and a decision on
whether Free includes a template-only customer assistant. Payment integration is
not required for the account foundation, but the billing-account model should be
chosen now.

---

## 14. Open product decisions

1. Exact paid business counts and team-seat numbers.
2. Whether Free includes a template-only public assistant and its monthly cap.
3. Whether owner AI allowance is account-wide (recommended) or per business.
4. Whether customer assistant usage is included, metered or an add-on.
5. How downgrades treat over-limit businesses (read-only vs export-only).
6. Team billing: personal billing account initially, team account later?
7. Public assistant identity/consent and retention defaults.
8. App Hub availability by plan and which scopes are read-only initially.
9. Data region, backup retention and deletion grace period.

These must be decided before implementation; this document proposes defaults but
does not silently lock them in.

---

## 15. What this milestone does not do

- Does not add authentication, a database, APIs, a server adapter or a business
  switcher.
- Does not change plans, quotas, billing or existing workspace behaviour.
- Does not build the customer assistant or App Hub.
- Does not add dependencies or select/pay for a service.
- Does not migrate or delete the Bloom Boutique localStorage snapshot.
- Does not claim that multi-business support exists.

The current application remains a single-business prototype. The next step is an
architecture decision and a server-backed single-business parity milestone, not a
UI switcher.
