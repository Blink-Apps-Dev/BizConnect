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
