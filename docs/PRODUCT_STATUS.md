# BizConnect — Product Status

**Last updated:** 2026-11-17 (Milestone 10.2A CI database verification prepared)
**Stack:** Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, framer-motion.
**Runtime:** one client route (`/`) with client-side views. No backend, database,
paid API, authentication provider or external integration is connected.

This document separates what works from what is a local demo or is still
unbuilt. The app is a portfolio-quality local prototype, not a production
service.

## Run and verify

```bash
npm install       # or npm ci when a lockfile is present
npm test          # compiles the domain/tests and runs node --test
npx tsc --noEmit
npm run build
npm start         # http://localhost:3000
```

All state lives in the browser's `localStorage` for the current origin.

## Navigation and pages

There are no server routes beyond `/`; every view is client-side state.

| Area | Desktop sidebar | Mobile route | What it is |
| --- | --- | --- | --- |
| Feed | Feed | Feed | Static community posts plus local comments, likes and bookmarks |
| Business Inbox | Business Inbox | Inbox | Simulated enquiries, grounded drafts, approval, leads and activity |
| Leads | Leads | Inbox → Leads tab | Pipeline over workspace leads |
| Customers | Customers | Inbox → Customers tab | One profile per known customer |
| Activity | Activity | Inbox → Activity tab | Reverse-chronological workspace event log |
| Knowledge | Knowledge | Inbox/Profile → Knowledge | Products, services, policies, FAQs and business profile |
| Marketplace | Marketplace | Shop | Static catalogue plus per-account local listings, inquiries and cart |
| AI | AI | AI | Deterministic template assistant with the shared AI allowance |
| Chat | Chat | Chat | Session-only direct messages and demo call/calendar/notes tools |
| Orgs | Orgs | Orgs | Session-only team workspaces |
| Profile | Profile | You | Onboarding, role, hours, plan selection, demo reset and workspace shortcuts |

`WorkspaceTabs` connects Inbox, Leads, Customers, Activity and Knowledge on
mobile. Profile also links to the same workspace surfaces.

## Implemented and functional

### Community shell

- Onboarding quiz, role selection, personalised greeting and store hours.
- Persona switcher (Alex, Sam, Maya, Guest) and a store-page mode
  (Bloom Boutique). Community records are stored per active account.
- Local plan selection across Free, Pro and Premium. No payment is taken.
- Header search filters the Feed and Marketplace; Knowledge has its own search.
- Notifications are derived from real workspace `ActivityEvent` records, with
  read marks, click-through and mark-all-read.

### Feed

- Seeded posts, stories, likes, bookmarks, comments and a share-to-chat drawer.
- New comments persist in `bizconnect.state.v1`, are scoped to the active
  account and survive reload.
- Likes, bookmarks, story buttons and the overflow menu are interface-only and
  are not persisted.

### Business Inbox and workspace

- Seeded conversations from Instagram, WhatsApp and Facebook are explicitly
  labelled simulated; channels are not connected.
- Controlled enquiry scenarios can be introduced manually. A known customer is
  matched to an existing thread rather than duplicated.
- The deterministic draft engine retrieves only the active business's products,
  services, policies and FAQs, shows its knowledge sources, and escalates when
  the answer is missing or sensitive.
- Drafts can be edited, regenerated, approved, escalated or rejected. Approved
  and manual replies are **recorded in BizConnect only**; nothing is sent.
- Approval creates or updates one lead per customer, subject to the plan's
  active-lead cap.
- Leads have stages, potential value, attribution, follow-up notes and history.
- Customers aggregate identities, threads, leads, replies, enquiries and
  touchpoints.
- Activity is the canonical event log and drives the header notifications.
- Knowledge Centre CRUD covers business profile fields, products (price, sizes,
  stock, description, fit), services, policies and FAQs. Deleting a record makes
  future drafts escalate instead of quoting stale information.

### Marketplace

- Seeded catalogue with category filters, sorting, item detail and local cart.
- A published listing becomes a local `MarketplaceItem` for the active account;
  it is not published to other users.
- Inquiries and cart lines persist per account. No message, checkout, payment or
  order is created.
- The owner cannot send an inquiry about their own local listing. The UI
  disables the control and explains why; the context action also refuses it.

### AI Hub

- Deterministic, local template replies for captions, hashtags, content
  outlines and capability previews.
- Uses the **same daily AI allowance as Inbox drafts** from the canonical plan
  ladder. There is no separate creator-credit counter.
- Free 3, Pro 25, Premium 100 requests per local day. At zero, sending is
  disabled, the remaining count is shown and the next local day resets usage.
- The banner and replies state that no post, message, video, document or
  deployment is actually created. Attachments and voice input are disabled
  rather than pretending to work.

### Profile

- Role switcher, custom role, store hours, account mode and plan selection.
- Workspace shortcuts and a payment-methods display.
- `Reset Demo` clears the Community state and reseeds the workspace so both
  storage keys are reset together.

## Persistence and data flow

Two localStorage keys are the complete data store:

| Key | Owner | Contents |
| --- | --- | --- |
| `bizconnect.state.v1` | `AppContext` | Persona, onboarding, tier, billing cycle, account mode, store hours, feed comments, local listings, inquiries and cart |
| `bizconnect.workspace.v1` | `WorkspaceProvider` | Business/profile, products, services, policies, campaigns, conversations, messages, drafts, approvals, leads, activity, notification read marks, runs and daily AI usage |

- Workspace writes validate `businessId`; Community records validate `ownerId`
  and are filtered by the active scope before display.
- Workspace migration fills missing collections from the seed and refuses a
  future schema version. Community records are normalised field by field.
- `Reset Demo` resets both keys' in-memory/stored state.
- Chat messages, calendar events, reminders, notes, call history, AI Hub chat
  history and Orgs teams/messages are **session-only** and disappear on reload.
- `activeView`, search text and open modals are not persisted or deep-linkable.
- Images point at external Unsplash URLs; nothing is uploaded.
- The app does not use cookies, a service worker or a remote API.

## Plan entitlements and enforcement

| | Free | Pro | Premium |
| --- | --- | --- | --- |
| AI requests/day (Inbox + AI Hub) | 3 | 25 | 100 |
| Active leads | 15 | 150 | 1,000 |
| Conversations | 50 | 500 | 5,000 |
| Price | ₹0 | ₹499/month | ₹1,299/month |

Enforced in application logic:

- Shared daily AI usage (`state.usage.aiDrafts`) and remaining requests.
- Conversation count when introducing an enquiry.
- Active-lead cap when a reply creates a lead.
- Model switcher visibility is gated by the plan flag, but model choices are
  placeholders and do not change the engine.
- Plan changes are local and immediate; there is no billing, invoice, trial or
  entitlement service.

Display-only/not implemented: advanced analytics, autonomous sub-agents,
background automation, team seats, real multi-business support. Premium's
"Multi-business ready architecture" is roadmap wording, not a shipped feature.

## Business and account isolation

Working today:

- Community comments, local listings, inquiries and cart are filtered by a
  composite `ownerId` (`persona:<id>` or `store:<id>`). Switching account hides,
  not deletes, another account's records.
- Workspace records carry `businessId`; list views, counts, quotas, the reducer,
  knowledge selectors and the reply engine scope reads and writes to the active
  business. Foreign products, policies, services, drafts and leads are refused or
  ignored.
- Plan quotas count only the active business's records.

Important limitation:

- **There is only one workspace business** (`Bloom Boutique`). Switching the
  Community persona or the Bloom/BuildWorks store account changes the Community
  scope and the displayed owner profile, but the Business Inbox, Knowledge,
  Leads and Activity all remain Bloom Boutique's workspace. BuildWorks has no
  workspace of its own.
- There is no multi-business switcher, membership model, per-business billing or
  server-side authorization. Isolation is a client-side data-scoping rule, not a
  security boundary: anyone with browser access can edit localStorage.

### Proposed multi-business direction (planning only)

The target architecture is documented in
[`MULTI_BUSINESS_ARCHITECTURE.md`](MULTI_BUSINESS_ARCHITECTURE.md). It is a
proposal, not implemented functionality.

In summary:

- One server-owned personal user, one billing account, and one or more business
  tenants linked through role-bearing memberships.
- Free includes one owned business; paid entitlements add business slots and
  team seats. Invited memberships do not consume the owner's business limit.
- A business contains its own products, services, policies, customers,
  conversations, leads, activity and assistant configuration. Every tenant row
  requires `business_id`; the server derives the tenant from a membership, never
  from a client-supplied id.
- Subscription entitlements are resolved on the server and control business
  limits, owner AI allowance, assistant usage, team seats and App Hub access.
- The owner AI allowance is proposed as account-wide so creating another
  business cannot multiply the daily quota. Customer assistant messages are
  metered separately.
- Switching businesses invalidates the current workspace cache and loads only
  the verified member business. Archived/over-limit businesses become read-only,
  never silently deleted.
- A customer-facing assistant per business has its own settings, published
  knowledge, public threads, quotas, retention and handoff to the owner inbox.
  Anonymous assistant threads are stored separately from simulated social
  conversations.
- The future App Hub is a reviewed registry with per-business installs, scoped
  OAuth connections, encrypted server-side tokens and audited launches. YouTube
  would begin read-only; no arbitrary third-party code runs in BizConnect.

Migration would import the existing Bloom Boutique snapshot into one server
business with a preview, explicit confirmation, idempotency and reconciliation.
Chat/Orgs/AI Hub session history is not migrated. The local demo must remain
runnable until server parity is proven.

No backend, auth provider, database, paid service or dependency has been selected
or added by the M10 planning work. Multi-business support remains **unbuilt**.

### Chosen M10.1 backend direction (planning only)

The backend comparison and decision are in
[`M10_1_BACKEND_DECISIONS.md`](M10_1_BACKEND_DECISIONS.md). The recommended
foundation is:

- **Supabase Cloud** for managed PostgreSQL, Supabase Auth, Row Level Security
  and SQL migrations, with the Supabase CLI and Docker stack for local
  development.
- Existing Next.js server route handlers as the only application data boundary;
  browser components must not query tenant tables directly.
- Server-side membership, role and entitlement checks, with RLS as defence in
  depth and pgTAP tests proving cross-account denial.
- One explicit, idempotent import of the Bloom Boutique localStorage snapshot,
  behind a feature flag; localStorage stays the working fallback until server
  parity is proven.

This remains a recommendation for the server integration. No frontend, package
dependency, production service, credential or real user data has been added. The
M10.2A SQL scaffold now exists but is unverified (see below). Supabase Free is
suitable for development and a low-traffic demo,
not a production guarantee: free projects pause after inactivity, have no
managed backups and use a shared CPU. Paid Pro starts at $25/month; a commercial
application host may be a separate cost. Auth email requires custom SMTP before
real invitations/resets. Pro/Premium business limits and assistant quotas remain
undecided and must not be treated as approved.

### M10.2A prepared backend scaffold — database unverified

See [`M10_2A_IMPLEMENTATION.md`](M10_2A_IMPLEMENTATION.md). The local Supabase
project structure and initial SQL now exist, but **no database test has run**:

- `supabase/config.toml` was generated with the official CLI via `npx`; it is not
  a production configuration and contains no credentials. Public-table auto-
exposure is disabled and seed data is disabled.
- Two migrations define personal profiles, billing accounts, versioned flexible
  subscriptions/entitlements, businesses, business profiles and memberships with
  owner/admin/agent/viewer roles, constraints, foreign keys, indexes and
  timestamps.
- RLS is enabled on all eight tables with deny-by-default explicit grants. Access
  uses `auth.uid()` plus active-membership helpers, not a browser-supplied
  business id. No client delete or billing/business insert policies exist.
- Three pgTAP files define 37 assertions for two-user tenant isolation, role
  restrictions, last-owner protection and subscription/entitlement reads.
- `.github/workflows/database-verification.yml` is prepared for Ubuntu GitHub
  Actions. It starts a fresh **local** Supabase stack with CLI 3.1.0, applies
  the migrations with `db reset --no-seed`, runs all three pgTAP suites, and
  separately runs application tests and typecheck. It uses no Supabase
  credentials, hosted project or service-role key. Node 22 is pinned because
  Node 20 cannot expand the repository's quoted test glob.

Docker remains inaccessible (`/var/run/docker.sock` is not available to this
user and `sudo` is blocked). Consequently `supabase start`, `db reset` and the
workflow have **not** been executed here. `supabase test db` was attempted but
failed before any test loaded (`ECONNREFUSED 127.0.0.1:54322`); **zero of the 37
assertions ran**. The workflow also could not be dispatched because this worktree
has no Git remote and `gh` is unauthenticated. No frontend, localStorage, package
file or Bloom data was changed. The existing app still passes 156/156 tests,
typecheck and build. No tenant isolation or production security is claimed.

## Simulated, local-only or preview-only

- Instagram, WhatsApp and Facebook: inbound text is seeded/simulated, nothing is
  fetched, and replies are never transmitted.
- All AI replies are deterministic retrieval/templates, not an LLM.
- AI Hub "models" do not call external models; videos, documents, code, posts and
  deployments are outlines only.
- Chat is a local demo. Calls are an overlay timer, not WebRTC. Protected Payment
  is a preview that closes without creating a contract or payment.
- Orgs teams, messages, updates and invites are local/session-only. Invites are
  explicitly a preview and send nothing.
- Marketplace listings, inquiries and cart never reach a seller or checkout.
- Sign-in is mock authentication; the magic link and Google button send nothing.
- Payment methods in Profile are display-only demo cards.
- All plan changes and price labels are local; no subscription is activated.
- Workspace leads/activity are records inside this browser, not a CRM sync.

## Dead controls, inconsistencies and known defects

- Feed story buttons, the post overflow menu, video play affordance and story
  viewer are inert. Liking/bookmarking is local-only and not persisted. Sharing
  opens Chat but does not attach or deliver the post.
- Header voice-search and call-history controls are static. Calls are seeded
  history; no call is placed.
- Onboarding's "Display name" field is collected but not applied to the persona
  (a confirmed unfinished control).
- Chat's attachment button is inert; the in-call video button is inert; calendar
  day cells are not clickable. Chat/Orgs data is not persisted.
- Orgs create-team and team messaging work only in memory; invites are preview
  only. The invite email field has no effect on anything.
- AI Hub model labels are placeholders; selecting one does not change the reply.
  Attachments and voice input are disabled and labelled unavailable.
- Marketplace's USD reference is an approximate display value derived from INR;
  no currency conversion or checkout exists. Add to Cart is still allowed on
  one's own local listing, although inquiry is blocked.
- Workspace drafts keep the sources from when they were generated until
  regenerated; editing knowledge does not rewrite historical drafts.
- Business Inbox remains Bloom Boutique for every Community persona/store
  account (see the multi-business limitation).
- The app has no URL routing, browser back/forward view history or deep links.
- Seed data, demo images and personas are illustrative; do not treat them as
  real businesses or customers.

## Security, privacy and production readiness

- No server, authentication, authorization, database, rate limiting or audit
  trail. Anyone with access to the browser profile can read or alter all data.
- Plan quotas and business isolation are client-side and bypassable. They are not
  a substitute for server-enforced entitlements or tenant authorization.
- The only PII is seeded demo data; phone numbers are masked. Chat/org notes could
  contain anything a user types and are stored locally without encryption.
- No secrets or API keys are present in the client. External image requests go to
  Unsplash; there is no analytics, tracking pixel or paid service.
- localStorage is limited and can be full, cleared or blocked. The app degrades
  to in-memory state if writes fail.
- No CSP, security-header review, backup, export, data-deletion flow, real login,
  email verification or compliance process exists.
- The product should not be used for real customer conversations, payments or
  personal data before a backend/security milestone.

## Not built

- Real backend, database, authentication, tenant authorization or sync.
- Real messaging/channel integrations or outbound delivery.
- Real AI/LLM, semantic retrieval, file generation, video rendering, sub-agents,
  background jobs or automation.
- Public marketplace, seller messaging, checkout, orders, refunds or payments.
- Real teams/invites/membership, roles and collaboration.
- Multi-business switcher and per-business billing (architecture recommended
  above).
- Analytics/reporting, exports, admin, notifications by email/SMS, i18n and
  accessibility audit.
- Deep-linkable routes, offline/PWA support and automated browser test suite in
  the repository.

## Recommended next milestone

**M10.2B — Execute the CI database verification and harden the tenant/RLS
suite.** Push the workflow in [`M10_2A_IMPLEMENTATION.md`](M10_2A_IMPLEMENTATION.md)
to GitHub, run its `database` and `application` jobs, then fix any SQL, fixture
or policy failures. Only after all 37 assertions pass should the next server
milestone begin.

Do not start the Bloom import, business switcher, paid multi-business limits,
customer assistant or App Hub until the cross-tenant database tests genuinely
pass. Existing functionality must remain on localStorage until server parity is
separately implemented and verified.
