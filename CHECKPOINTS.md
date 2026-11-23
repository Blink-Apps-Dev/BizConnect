# BizConnect checkpoints

## M9.4 — Commercial and interaction consistency

**Status: implemented and verified.** Backup:
`.backups/src-pre-milestone9.4-20261116-104852.tar.gz`.

- **One price ladder.** `src/lib/billing/plans.ts` now owns `Tier`,
  prices, limits and entitlements. `AppContext` imports that tier type,
  migrates a stored legacy `plus` selection to Pro, and derives
  `canChangeModel` / `canRunSubAgents` / `canUseAutoResponder` from
  `canUseFeature`. The Header pricing modal and Profile subscription cards
  render `PLANS`/`PLAN_ORDER` (₹0 / ₹499 / ₹1,299) instead of the removed
  ₹0/₹299/₹999 ladder. Plan switches are saved locally and say no payment is
  taken.
- **Feed comments.** The composer now writes through
  `addFeedComment` into the existing `bizconnect.state.v1` payload, displays
  the saved comment immediately and after reload, and keeps the existing
  share-to-chat behaviour.
- **Marketplace.** Publish saves a `LocalMarketplaceListing` (existing
  `MarketplaceItem` shape) for the active account and explicitly says it was
  not published. Inquire records a local inquiry (\"no message was sent\") and
  lists it under Recorded inquiries. Add to Cart maintains a local cart with
  quantities, totals and removal; no checkout, payment or order occurs.
- **Profile workspace tiles.** The dead Calendar/Notes/Reminders tiles were
  replaced by routes to existing surfaces: Business Inbox, Leads & Notes,
  Activity Timeline, and a scroll to the existing Payment Methods card. The
  dead \"+ Add\" payment control was removed.
- **Isolation and persistence.** Community records live in the existing
  AppContext storage, are validated on hydration, and are scoped to the active
  persona or store page; switching accounts hides another account's comments,
  listings, inquiries and cart without deleting them.
- **Verification.** `npm test` 122/122, `npx tsc --noEmit` clean,
  `npm run build` OK (Next.js 15.5.25, `/` 95.6 kB). Production build checked
  in the Cloud browser at 1440px and 390px: comment add/reload, local publish,
  inquiry, cart, profile routes, pricing modal, plan persistence, account
  isolation and no horizontal overflow.

**Limitations.** Everything is local to this browser; there is no public
marketplace, seller messaging, checkout or payment. The default inquiry text
for a user's own local listing names that user as the seller, which is
accurate but not useful — treat own listings as local drafts. A usage counter
in the AI Hub still reflects its own creator-credit model, not the workspace's
`aiDraftsPerDay` limit.

## M9.5 — Knowledge Centre and business intelligence foundation

**Status:** complete and verified.

- **One knowledge source.** Added a Knowledge Centre over the existing
  workspace collections — `business`, `profile`, `products`, `services` and
  `policies` (including FAQs). No second CRM or database was introduced.
- **Management UI.** Business profile editing, product CRUD with price, sizes,
  stock, description and fit note; service CRUD with details needed; policy and
  FAQ CRUD; search across each tab; explicit delete confirmation. Owner name,
  role and hours stay Profile-owned and read-only here.
- **Draft grounding.** The deterministic reply engine now filters products,
  services and policies by the active `businessId`, retrieves with the customer
  message (FAQ keyword overlap), answers from service records and FAQs, and
  escalates when the product/policy/FAQ is missing. Existing template labels
  (`BizConnect draft engine (template)` / `deterministic-template`) are
  unchanged — this is not presented as an LLM.
- **Inbox sources.** Drafts now list every supporting knowledge source with its
  kind, label and detail (for example product price and stock). Revisions feed
  new or regenerated drafts; deleted records make future drafts escalate.
- **Navigation and responsive UI.** Knowledge is available from the sidebar,
  workspace tabs and the Profile workspace tile. Verified in the production
  build at 1440px and a true 390px mobile viewport with no horizontal overflow.
  Modal layers were raised above the fixed mobile nav and given bottom clearance.
- **Verification.** `npm test` 146/146, `npx tsc --noEmit` clean, `npm run build`
  OK (`/` 101 kB / 231 kB). Browser checks covered product/service/FAQ creation,
  product and profile edits, persistence after reload, search, delete
  confirmation, an edited price appearing in a new Inbox draft with its source
  detail, template labeling and the 390px layout. No console errors.

**Limitations.** Drafting remains deterministic retrieval/templates, not an
LLM, and only emphasises the records above. Business isolation is enforced in
the reducer, selectors and engine for the workspace's single active business;
there is no multi-business switcher in this milestone. Historical drafts keep
the sources they were generated from until regenerated. Analytics was not
started.

## M9.6 — Reliability, consistency and product-readiness audit

**Status:** complete and verified.

- **Audit.** Reviewed all client views, both storage keys, plan enforcement,
  Community/workspace isolation and the local-only/simulated boundaries. Wrote
  the honest product overview, feature inventory, dead controls, security
  limitations and multi-business architecture recommendation to
  `docs/PRODUCT_STATUS.md`.
- **One AI allowance.** Removed the separate AI Hub creator-credit counter.
  Inbox drafts and AI Hub replies now consume the same daily counter derived
  from the canonical plan (`3/25/100` for Free/Pro/Premium). Both surfaces show
  the same remaining count, zero blocks sending, and the quota copy explains the
  shared allowance. AI Hub now avoids claiming that videos, documents, posts or
  deployments are created.
- **Marketplace self-inquiry.** Added a shared `isOwnMarketplaceItem` guard,
  enforced in the context action and disabled in the listing UI. An owner cannot
  create an inquiry against their own local listing; no inquiry is stored.
- **Responsive fixes.** Chat and Orgs no longer force a 472px canvas at a 390px
  viewport. Their list/detail panes switch to a single full-width pane on
  phones, with back controls; the Chat utility drawer is a bounded overlay.
- **Persistence consistency.** `Reset Demo` now clears/reseeds both the
  Community storage and the workspace storage, resets view/search/tier, and
  reopens onboarding. Previously it left Inbox/Knowledge data behind.
- **Verification.** `npm test` 156/156 (10 new reliability tests),
  `npx tsc --noEmit` clean, `npm run build` OK (`/` 101 kB / 231 kB).
  Production browser checks at 1440px and true 390px covered shared AI usage
  across AI Hub and Inbox, zero-limit blocking, own-listing inquiry prevention,
  reset behaviour, Chat/Orgs single-pane layouts, Inbox/Leads/Customers/Activity/
  Knowledge/Marketplace/AI views and navigation. No console errors.

**Limitations.** The app remains a single-browser, single-business demo with no
backend, real auth, payments, messaging or LLM. Multi-business isolation is
client-side only and requires the server/membership architecture documented in
`docs/PRODUCT_STATUS.md` before a switcher is built. Chat/Orgs/AI chat and several
Feed controls remain session-only or inert; these are listed explicitly rather
than presented as finished.

## M10.3 — Social Connections Hub (honest integration foundation)

**Status: implemented and verified. No external account is connected, and this
milestone did not start one.**

- **Provider registry.** `src/lib/social/providers.ts` is the single source of
  truth for Instagram, WhatsApp, Facebook, YouTube, LinkedIn and X: official
  name, blurb, account requirement, three capabilities, enablement preview,
  verified official docs URL and brand colour. Honesty is two-axis — what the
  platform's own API allows (`official | restricted | none`) is recorded
  separately from how far BizConnect's connector has got (`beta | coming-soon`),
  so a card can never imply a capability the build has.
- **Connection model.** `src/lib/social/connection.ts` resolves a record against
  the registry into status, headline, detail and the actions that status
  actually supports. A `connected` claim needs evidence — a provider-named
  account label *and* an ISO-8601 timestamp — or it is downgraded and its label
  is dropped; credential-shaped fields are rejected on ingest. Records are
  scoped by `businessId`, and a missing business resolves to nothing rather
  than to everything.
- **Official marks, no new dependency.** `src/app/components/brands/marks.ts`
  carries the platforms' own glyph geometry as path data, drawn in
  `currentColor` inside a brand-coloured tile (`ProviderMark.tsx`). The map is
  keyed by `SocialProviderId`, so a registry entry without a mark is a compile
  error.
- **Hub.** `ConnectionsView.tsx` plus `ConnectionCard.tsx` and
  `ConnectionDialog.tsx`: title and explanation, honesty banner, connected /
  not-connected / beta / coming-soon overview, filter chips with counts, a
  useful empty state, per-platform capability table captioned as the platform's
  rules, what a connection would enable, and what BizConnect will not do. The
  dialog behind Connect/Reconnect/Manage has no form, no input and no success
  state — it lists what is missing and links to the official docs. `Modal`
  gained an optional `labelId` so the dialog card carries the dialog semantics.
- **Wiring.** `social` added to `ViewId`, `BG_THEMES`, `page.tsx` VIEWS, the
  desktop sidebar (with a Beta pill) and the Profile workspace tile that routes
  there on a phone. Community, Chat, the Business Inbox and the AI assistant are
  untouched, and the hub says out loud that they stay separate.
- **Verification.** `npm test` 544/544 (68 new in `tests/social.test.ts`),
  `npm run typecheck` clean, `npm run build` OK, `git diff --check` clean.
  101 production-browser checks at 1440px and 390px over CDP: six cards with
  drawn glyphs in the platform's own colour, all "Not connected", overview
  0/6/3/3, filter and empty states, dialog content/focus/Escape/backdrop,
  `rel="noopener noreferrer"` on every docs link, official doc hosts only, no
  horizontal overflow, Connect controls hit-testable above the mobile nav, and
  Feed/Marketplace/Inbox regressions. No console errors.

**Limitations.** Nothing can be connected: there is no approved OAuth app, no
provider credentials or redirect URLs, and no server-side place to keep a token,
so the hub resolves `NO_CONNECTIONS` against no business and every card reads
"Not connected". The connection-record shape, ingest validation and business
scoping exist as a pure layer ready for a real table and endpoint, but no
connection is stored, read or persisted anywhere. Capability notes describe the
platforms' documented products at documentation altitude — no endpoint,
permission string, rate limit or price was asserted.

## M10.4 — Complete Business Inbox and lead pipeline

**Status: implemented and verified; the migration is authored, not applied.**

- **One Inbox, two record stores.** `InboxView.tsx` keeps its single view and
  adds a visible `Demo workspace / Live business` switch (`InboxSourceSwitch`).
  The demo side is the existing seeded localStorage CRM, untouched; the live
  side (`LiveEnquiriesSection.tsx`) renders only records the API returns for a
  business on the signed-in account. No second Inbox was created.
- **Pipeline surface.** `EnquiryPipelinePanel.tsx` reads
  `GET /api/businesses/{id}/enquiries` and shows thread history, the customer
  and catalogue-product context already stored on the enquiry, the grounded
  draft with its source list, owner approve/edit/reject, the recorded reply, the
  enquiry status control and a four-stage `Lead pipeline` strip
  (**New / In Progress / Converted / Closed**) with per-stage counts and the
  transitions `pipeline_transition_is_allowed` permits. Loading, empty, error
  and success states are all rendered, plus a business picker for a multi-
  business account.
- **Entry point.** `EnquiryComposer.tsx` mounts as the Business → Enquiries tab
  and posts only to `POST /api/enquiries`; the handle comes from the loaded
  business and a business without one gets an explicit "No enquiry address yet"
  card. Submission is validated twice (client then server, then again inside the
  database), and the reference to a product is checked against the catalogue.
- **Server layer.** `src/lib/enquiries/` splits into `validation.ts` (field
  ladder, `PIPELINE_STATUSES`, 3-per-10-minutes limits), `service.ts`
  (`loadPipeline`, `replyToEnquiry`, `changeEnquiryStatus`, `changeLeadStatus`,
  `submitEnquiry`, `classifyEnquiryError`, `assembleThreads`), `endpoints.ts`
  (method / content-type / same-origin / body-size guards and the typed error
  responses), `client-adapter.ts` (RLS-scoped selects plus the four RPCs) and
  `drafting.ts`. Five thin `route.ts` handlers force-dynamic-mount it.
- **Drafting stays deterministic.** `drafting.ts` reuses `detectIntent` and the
  stored catalogue/knowledge rows; it quotes a price only from
  `price_minor_units`, cites the source rows it used, and escalates with no
  invented detail when nothing grounded answers the question. The UI labels it
  the rule-based assistant, never a live model, and a reply is only recorded
  after the owner approves: "Recorded in BizConnect only · not sent to any
  platform."
- **Database.** One new ordered migration,
  `20261121120000_enquiry_pipeline.sql`: a `pipeline_status` enum, five tables
  (`business_customers`, `enquiries`, `enquiry_messages`, `leads`,
  `enquiry_activity`) with FKs to the existing `businesses`,
  `business_memberships` and `business_products`, plus indexes on every read
  path. Money is integer minor
  units. RLS is enabled on all five with **no** FORCE/RLS BYPASS, table grants
  are revoked from `anon` and `authenticated` and re-granted as column-level
  minimums; ten named policies scope every statement by membership (select) or
  staff role (write). Reads run `SECURITY INVOKER`; the one anon-executable
  function is `submit_enquiry`, which returns only the new id and status and
  enforces the rate limit and duplicate check in-database. `reply_to_enquiry`
  cannot mark anything converted — conversion is a separate, authorised status
  change. No service-role client exists anywhere in the request path.
- **Verification.** `npm test` 660/660 (116 new in `tests/enquiries.test.ts`),
  `npm run typecheck` clean, `npm run build` OK, `git diff --check` clean.
  33/33 production-browser checks over CDP at 1440px and 390px: the switch, the
  demo threads, the live header and "written by the API" note, honest
  degradation without an account or database (no invented pipeline), the five
  endpoints refusing with `pipeline_not_configured` / 405 rather than fake
  success, and no horizontal overflow or console errors. The CI job
  `database-verification.yml` resets a clean local stack, applies every
  migration and runs all seven pgTAP suites: `007_enquiry_pipeline.test.sql`
  now passes with its full 121 assertions. It took a follow-up commit to get
  there — the suite had not granted the roles under test read access to its own
  fixture table (so two reference-validation checks died on 42501 before
  reaching `submit_enquiry`, and the file aborted partway), and one lead
  assertion was checking a status that is actually valid.

**Limitations.** Nothing in this milestone was applied to the hosted Supabase
project and its configuration was not touched, as the rules require, so the
live pipeline was never browser-driven against real stored rows: the UI is
proven to mount, switch sources, gate and degrade honestly, while the SQL
semantics are proven in CI rather than here. The public composer files against
a business handle from the signed-in Business screen only — no anonymous
storefront page posts to it yet. External platforms remain unconnected, so a
reply is recorded inside BizConnect and sent nowhere, and the assistant stays
the deterministic drafter rather than a live model.

## M10.5 — Financial Intelligence

**Status: implemented and verified; the migration is authored, not applied.**

- **One dashboard, two record sources.** `FinanceView.tsx` owns the single
  financial surface and switches visibly between `Demonstration dataset` and
  `Stored ledger`, both rendered by the same `FinanceDashboard.tsx`. No second
  dashboard, no second charting page: one navigation entry in `Sidebar`,
  `WorkspaceTabs`, `BG_THEMES`, `page.tsx` and the Profile workspace tiles.
- **Money rules.** `src/lib/finance/` holds them: `money.ts` (integer minor
  units, string grouping, no float anywhere, `divideRoundHalfUp`,
  `basisPoints`, `rowToMinorUnits` shared with the catalogue and enquiry
  parsers), `period.ts` (inclusive calendar-day windows, month buckets,
  `previousPeriod`), `validation.ts` (field ladder, date bounds, body limit),
  `report.ts` (`buildFinancialReport` → totals, per-currency groups, monthly
  series, revenue by item, expenses by category, comparison, insights,
  `unusableCount`), `demo.ts`, `service.ts`, `endpoints.ts`,
  `client-adapter.ts`. Two currencies are two labelled groups; they are never
  added together, because the product has no exchange rate.
- **A lead is still not income.** Nothing in the financial layer reads
  `leads.value_minor_units`: `FinanceLeadRef` carries an id and a status only,
  the pipeline is used for counts and context, and demo leads map `WON` to a
  *converted count* with no amount. Sales are recorded by the owner; a status
  change writes no money row, and no database trigger turns one into a
  transaction. The dashboard header and every hidden chart table say so.
- **Charts are hand-built and accessible.** `FinanceCharts.tsx` draws the
  monthly trend and the breakdown bars with plain SVG/divs (no new
  dependency), each with a `figcaption` legend, an explicit axis-truncation
  note, a keyboard-scrollable `overflow-x-auto` group, and a clipped
  `sr-only` data table whose numbers are the same `formatMinorUnits` strings
  the report produced. Empty periods render a refusal card, never a zero line;
  comparisons render only when the previous window actually held records.
- **Demonstration figures stay fictional and labelled.** `demo.ts` derives rows
  from a fixed table for `today` — deterministic, stable ids, no `Math.random`,
  no clock. Rows are derived, never written into the ledger, and every surface
  that shows them is labelled `demonstration`. `buildFinancialReport` refuses a
  request that mixes demo and stored rows (`mixed_sources`), so a fictional
  amount cannot enter a real total. Records a person adds through the demo form
  live in a separate localStorage overlay keyed by business id, with a
  content-derived id, so refreshing cannot double-seed and filing the same sale
  twice creates no second row.
- **The assistant is a rule layer, and says so.** `assistant.ts` answers from
  the report object only — no arithmetic, no `new Date`, no fetch, no storage,
  no Supabase import (asserted by source guards). Named items, categories and
  months win over generic money words; unanswered or non-financial questions get
  a refusal; a missing previous window is explained instead of padded with a
  percentage; `ASSISTANT_DISCLAIMER` states it is deterministic and not a live
  model.
- **Database.** One new ordered migration,
  `20261122120000_financial_records.sql`: exactly one table,
  `public.financial_transactions` (kind `sale`/`expense`, `amount_minor_units`
  bigint with the same ceiling as the catalogue, explicit `currency`,
  `occurred_on` date, `title`, optional `product_id`/`lead_id`, fixed expense
  categories, `recorded_by`), insert-only (no UPDATE/DELETE grant or policy),
  a partial unique index for one sale per lead, five indexes on the read paths,
  RLS with `is_business_member` for reads and `is_business_staff` for writes,
  revoke-then-column-grants, no anon access, and the `SECURITY INVOKER`
  `record_financial_transaction()` RPC that re-validates every field and
  resolves each reference inside the caller's own business. Historical
  migrations are untouched and nothing was applied to the hosted project.
- **Verification.** `npm test` 863/863 (203 finance tests across
  `tests/finance.test.ts`, `tests/finance-api.test.ts`,
  `tests/finance-assistant.test.ts`), `npx tsc --noEmit` clean,
  `npm run build` OK with both finance routes, `git diff --check` clean.
  62/62 production-browser checks over CDP at 1440px and 390px: the five money
  metrics, period presets and a custom range, the empty-period refusal, the
  multi-currency notice, charts and hidden tables, the demo record form (the
  headline total grew by exactly the amount filed, a repeat created no second
  row), the assistant answering/refusing, stored mode degrading honestly
  without a configured project, an injected foreign-business overlay row staying
  invisible, and no horizontal overflow or console errors at phone width. That
  last check found a real bug: `sr-only` on a `<table>` keeps the table's
  min-content width and forced Chrome to zoom the 390px page out to 514px, so
  the tables are now wrapped in a clipped `sr-only` div. The CI
  `database-verification.yml` job is where `008_financial_records.test.sql`
  (95 assertions) runs; there is no Docker, `psql` or Supabase CLI here, so its
  result is not claimed as local.
- **Verification follow-up (the pgTAP suite needed a fix).** The first CI run of
  the M10.5 commit aborted in `008_financial_records.test.sql` —
  `ERROR: function ok(text, unknown) does not exist` plus
  `Bad plan. You planned 95 tests but ran 10`. Cause: four schema assertions
  were written as `select ok(has_table(...), '...')`, but `has_table`,
  `has_column` and `has_index` return a text diagnostic, not a boolean — unlike
  the `has_*_privilege` family, which really is boolean and stays wrapped (that
  is the pattern `007_enquiry_pipeline.test.sql` proves). They are now called
  directly with the description as their last argument, and the suite still
  issues exactly 95 assertions. CI run 45049284713 (`1350865`) is green on both
  jobs: `008_financial_records.test.sql ......... ok`, `Files=8, Tests=330,
  Result: PASS`, and `Application tests and typecheck` ✓.

## M10.6 — DigiFest screening readiness (repairs and evidence, no new features)

Goal was demonstrability, not scope: make the existing screens openable,
explainable and testable in front of teachers. Repository verified first — root
`E:/Website/AI_website/bizconnect-github`, remote
`github.com/Blink-Apps-Dev/BizConnect`, branch `main`, HEAD `381e111` equal to
`origin/main`, working tree clean apart from this milestone's two edits.

- **Critical repairs only (3 files, no new dependency, no migration, no hosted
  change).** (1) `FinanceView` no longer renders the "Loading the ledger…" card
  when nothing was requested: the card is now gated on `source.status ===
  "loading" && selected`, so local demo mode cannot show a spinner promising a
  read next to the honest "needs a BizConnect account" block. (2) `/login` said
  "Your session is held in secure cookies by the server. Nothing is stored in
  this browser's local storage" in *every* mode, which is false in `AUTH_MODE=local`
  — the footer is now conditional on `authMode` and local mode says plainly that
  there is no account, no session, and the workspace is in this browser's local
  storage. (3) `tests/commercial.test.ts` "appends local comments after the seed
  comments, oldest first" asserted a relative-time label (`/ago|just now/`) while
  pinning its fixtures to a frozen 16 Nov date; `formatRelative` switches to an
  absolute date past seven days, so the suite went red on 23 Nov by itself. The
  two comment fixtures are now anchored to `Date.now()`, which is what the test
  is actually about (the label is derived at render, never frozen).
- **First-run gate documented, not bypassed.** The app is sealed behind a
  non-dismissable three-step onboarding modal (`hideClose`, `onClose={() => {}}`)
  until **Enter BizConnect**, and nothing is saved before that press. It is not a
  bug and was not changed; `docs/DIGIFEST_SCREENING_GUIDE.md` §3 gives the exact
  ritual (Small Business / Retail → Dressing / Apparel → Enter BizConnect) so a
  presenter is never stranded in front of an inert dashboard.
- **Journey verified end to end in a real browser.** Headless Edge over CDP
  against the production build served on :3272: **54/54 checks at 1440×1000** and
  **54/54 at 390×844**, no console errors, `window.innerWidth === 390` with no
  horizontal overflow. The checks cover the §3 journey in order — knowledge
  products/services/FAQs, enquiry intake (5 → 6 conversations, marked Needs
  reply), grounded draft labelled `deterministic-template · 93% confidence` with
  its Knowledge sources, approve → *Recorded in BizConnect only · not sent to
  Instagram* with `simulated: false` stored, lead stage change + follow-up note
  persisted, activity groups, customer touchpoints, the finance cards/charts/
  insights/assistant, all fourteen screens, and the live-mode degradations.
  Method note that cost hours: framer-motion's exit animation under
  `AnimatePresence mode="wait"` only completes if the viewport override is left
  alone — re-issuing `Emulation.setDeviceMetricsOverride` between clicks restarts
  it and the old view stays mounted, which looked like broken mobile navigation
  and was purely an automation artefact. Click once, then poll.
- **Figures recomputed rather than remembered.** `docs/DIGIFEST_SCREENING_GUIDE.md`
  §5–§6 were generated by running the shipped `demo.ts` / `report.ts` /
  `assistant.ts` from the compiled test output for two consecutive days. Because
  every demonstration record is placed at `daysAgo` from *today*, the rolling
  windows drift one record per calendar day (last-90-days INR expenses are
  3,418.00 / 9 records on 23 Nov and 3,118.00 / 8 on 24 Nov) while **All recorded
  time** and **Last 12 months** are stable: 40,500.00 INR revenue − 13,203.00 INR
  expenses = 27,297.00 net over 26 sales and 29 expenses, plus a separate USD
  group of 28,300.00 from 2 sales. The guide therefore tells the presenter to
  quote the stable period and gives the assistant's verbatim rule answers,
  including its refusals.
- **Hosted audit (read-only).** Nothing is deployed, no Supabase project is
  configured for this checkout, `AUTH_MODE` is `local`, and neither the M10.4
  enquiries migration nor `20261122120000_financial_records.sql` has been applied
  anywhere. No migration, credential, RLS policy or auth setting was touched;
  CI's local pgTAP database is still the only place the SQL suites run.
- **Verification.** `npm test` 863/863 (after the brittle-date fix; it was
  862/1 before), `npm run typecheck` clean, `npm run build` clean, `git diff
  --check` clean. Push is a fast-forward on `main` from the verified `381e111`.
- **Still true and deliberately unchanged:** both assistants are rule layers and
  say so; nothing is transmitted to any platform; Community-post attribution
  remains "attributed, not linked"; the Free plan's 3 AI requests/day are really
  enforced (the guide shows the Premium switch as the mitigation); Chat and Orgs
  keep component-local state; Business and Connections are unreachable from the
  phone bottom nav.
