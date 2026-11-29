# BizConnect — DigiFest screening guide

Updated 25 Nov 2026 for the school screening. Everything below was read from the
code and then confirmed in the built app in a real browser, at 1440 × 1000 px and
at 390 × 844 px. Numbers are computed from the shipped demonstration dataset, not
remembered — see §5 for why one period is safe to quote and two are not.

Previous screening baseline: 863 passing tests, clean typecheck/build and 54 browser
checks at each size. The Sprint 1 real-AI and free-model-routing extension adds
focused tests, a shared assistant and a separate Finance AI workspace (§13). The
current frontend sprint adds **BizConnect Pulse** as the landing screen (§4b) and a
**local video preview** in the AI Hub (§4c), and repairs the navigation, modal and
mobile-layout defects found while verifying them.
Current unit verification: **1030 tests pass** (`npm test`). Current focused browser
verification: **31/31 checks in one pass at 1440 × 1000 px and 390 × 844 px**, run
against both `npm run dev` and the production build, covering the Pulse
populated/empty/no-report/wrong-evidence states, Pulse action routing into Inbox and
Leads, video select → replace → remove with exact `blob:` object-URL creation and
revocation, unsupported/empty/undecodable file feedback, clipboard failure feedback,
onboarding, shared/owner/customer separation, consent, disabled states, Finance AI
entry, business isolation, grounding, deterministic finance answers, keyboard focus
in the mobile More sheet, responsive overflow and zero external provider requests —
with no console or runtime errors. No OpenRouter key/model was configured during verification, so
live model inference is **not verified**. Do not present a configured status or
mocked test response as proof of live inference.

---

## 1. What this build actually is

- One Next.js route, `/`, holding sixteen client-side screens. Navigation is
  in-app state — there is no URL per screen, so the browser Back button is not a
  reliable way to move around. Use the left sidebar (desktop) or the bottom bar
  and its **More** sheet (phone). After the first-run ritual the app opens on
  **BizConnect Pulse** (§4b).
- It runs in **local browser demo mode** (`AUTH_MODE=local`, the default). There
  is no account, no session and no database in this mode.
- All of the business workspace lives in this browser's `localStorage`:
  `bizconnect.state.v1` (app choices, feed comments, marketplace items),
  `bizconnect.workspace.v1` (the seeded **Bloom Boutique** business:
  conversations, drafts, replies, leads, activity, knowledge),
  `bizconnect.finance.demo.overlay.v1` (only the demonstration records you add).
- **No social message is ever sent.** Instagram, WhatsApp and Facebook are not connected.
  The optional real-AI interfaces send only a consented question, reviewed sample
  knowledge and optional displayed aggregate counts to OpenRouter when configured.
  Inbound messages in the Inbox are labelled `· SIMULATED ·`; every reply you
  approve is written as `Recorded in BizConnect only · not sent to Instagram`.
  Say "recorded", never "sent".
- The Inbox draft engine, legacy AI template preview and rule-based Finance
  assistant remain deterministic. **AI → Shared assistant**, **BizConnect Copilot**
  and **Business AI**, plus optional **Finance AI** fact selection, use a genuine
  server-side OpenRouter transport when explicitly configured. They return honest
  errors otherwise; none silently falls back to template responses.

## 2. Starting it

```bash
cd bizconnect-github
npm run build      # once, ~40 s
npm start          # http://localhost:3000
```

If the build has already been made on that machine, `npm start` alone is enough.
`npm run dev` also works and needs no build, but it is slower on first paint of
each screen; prefer the production build in front of an audience. No `.env` file
and no network account is required for anything in §4.

**Pre-flight (two minutes, before the judges arrive):** open the app, complete
the first-run ritual (§3), confirm the screen you land on is **BizConnect Pulse**
with at least one priority card (§4b), click **Business Inbox** (it must show *Demo
workspace*), click **Finance** (the money cards must show figures, not a blank
card). That is the whole smoke test.

## 3. The first-run ritual — do this once, before the audience sees it

The app is deliberately sealed behind a three-step modal until it is completed.
There is no close button and the page behind it does not respond. Fresh profile
or cleared storage always starts here.

1. Step 1 — *What brings you to BizConnect?* → pick **Small Business / Retail** →
   **Continue**.
2. Step 2 — *What type of store do you run?* → pick **Dressing / Apparel**. The
   same step asks for *Store operating hours*, and says on screen that the hours
   are "Saved in this browser as local workspace profile settings. They do not
   schedule an autonomous or external responder." The defaults 09:00–20:00 are
   fine, or use *Other / Flexible hours* → **Continue**.
3. Step 3 — *Finish your profile* → the display name is optional (placeholder
   "e.g. Alex Retail") → press **Enter BizConnect**.

Until **Enter BizConnect** is pressed, nothing is saved: a refresh returns to
step 1. After it is pressed, the choice persists and the app opens on
**BizConnect Pulse**.

## 4. Recommended demonstration order (about 14 minutes)

Sidebar order is: Pulse, Business, Inbox, Leads, Customers, Knowledge, Activity,
Finance, Finance AI, Feed, Marketplace, Chat, Organizations, Connections, Shared AI,
Profile. The order below follows the story, not the sidebar.

| # | Screen | Exact actions | What it proves |
|---|--------|---------------|----------------|
| 1 | **Pulse** (§4b) | It is already on screen after §3. Read the cards, then press **Open enquiry** on the enquiry card | The owner overview names only what the workspace records already support, and the button lands on that exact conversation. Details in §4b. |
| 2 | **Knowledge** | Tab **Products** (six items, Summer Floral Dress ₹1,499, Elegant Party Wear Dress ₹2,499), then **Services**, then **FAQs & policies** | This is the only thing the draft engine can read. Prices, delivery, returns and size rules all come from here. |
| 3 | **Business Inbox** | Confirm the switcher reads **Demo workspace**. In the *Introduce enquiry* row pick **Price enquiry** and press **Introduce enquiry** | A customer enquiry enters the workspace through the supported entry point. Thread count goes 5 → 6 and the new row is marked **Needs reply**. Message shown: "Hi! How much is the Summer Floral Dress?" |
| 4 | Same, thread | Click the new **Priya Sharma · @priya.sharma** row | Customer identity, channel, **Came from:** attribution (product *Summer Floral Dress*), and the customer's history in one place. |
| 5 | Same, draft | Press **Regenerate** (the seeded thread already carries a draft) | A grounded draft appears: `BizConnect draft engine (template) · deterministic-template · 93% confidence`, with the **Knowledge sources** it used listed underneath. Body: "Hi Priya! The Summer Floral Dress is ₹1,499, inclusive of all taxes." |
| 6 | Same, approval | Press **Approve & record** | The owner approves; the reply is written into the thread with *Recorded in BizConnect only · not sent to Instagram*, the Approve control disappears (a second recorded reply is refused), and the message is stored as a real record, not a simulation flag. |
| 7 | **Leads** | The tab strip moves you there. Open **Priya Sharma** (a lead now exists because a reply was recorded), press **Qualified** in the stage row, type a follow-up note and press **Add note** | Every lead comes from a recorded reply; the stage change and the note are persisted in this browser. Header shows *Leads left N / 15*, open pipeline value and Converted rate. |
| 8 | **Activity** | Use the group chips **Enquiries / Replies / Approvals / Leads / Limits** | A day-bucketed audit trail of everything just done — `enquiry_received`, `reply_sent`, `lead_created`, `lead_status_changed`, `lead_note_added`, `draft_generated`, `knowledge_retrieved`. |
| 9 | **Customers** | Open any customer | One canonical profile: identities, threads, leads, recorded replies and touchpoints deduplicated — the same person is not counted twice. |
| 10 | **Finance** | Leave **Demonstration dataset** selected. Click **All recorded time** (§5 explains why). Point at the money cards, the charts and **What the records say** | Revenue, expenses and profit are computed from labelled records, per currency, with the counts written under each figure. |
| 11 | Finance assistant | Ask the questions in §6 in that order | Answers come from the report on screen — including what it refuses to say. |
| 12 | **Connections** | Scroll the provider list | Honest per-provider state: what is connected, what is not, and that publishing is not offered. |
| 13 | **Profile** | Scroll to the plan ladder | One price ladder only: Free ₹0, Pro ₹499/month, Premium ₹1,299/month. |
| 14 | **Shared AI**, **Chat**, **Marketplace**, **Feed** | AI has **Shared assistant**, **BizConnect Copilot**, **Business AI** and **Template preview** interfaces; follow §13, and §4c for the local video preview | The preserved template preview is labelled deterministic. Real-AI interfaces require server configuration and per-question consent; no social action is executed. |
| 15 | **Business** | Open it and read what it says | In this mode it states: "Creating a business needs a signed-in BizConnect account. This browser demo has no account, so no business is created and nothing here is saved." That sentence is the hosted boundary — show it rather than hide it. |

If time is short, steps 1–7 and 10–11 are the product: what needs attention →
knowledge → enquiry → grounded draft → owner approval → lead → recorded money →
explained numbers.

## 4b. BizConnect Pulse — the screen the owner lands on

`src/app/components/views/PulseView.tsx` over `src/lib/workspace/pulse.ts`. One
heading (**BizConnect Pulse**, tagline "Your business, understood at a glance."),
the **Owner overview** badge with the line *Deterministic · local data*, the current
workspace card, a Finance-availability note, and up to three priority cards.

Every figure on the screen is read from records that already exist in this browser:
business-scoped conversations, lead notes and status history, and the last-loaded
*stored* Finance report. Nothing is fetched, averaged, predicted or invented, and no
example metric is hardcoded — the derivation is a pure function of the workspace
state, so the same records always produce the same cards.

| Card | Appears when | What it says | Where the button goes |
|---|---|---|---|
| **Enquiries** | At least one conversation in this business is flagged **Needs reply** | "Respond to N enquiries", the newest customer's latest inbound message quoted verbatim (long messages are truncated with an ellipsis), and, if it is escalated, "*<name>*'s enquiry is escalated for owner approval" | **Open enquiry** → Inbox, with that conversation selected |
| **Leads** | An open lead (not Won/Lost) has a saved note or a `lead_note_added` / `lead_status_changed` activity entry | "Review N leads with follow-up context", the most recent saved entry quoted, "…no due date or urgency is inferred." | **Review lead** → Leads, with that lead selected |
| **Finance** | A stored, non-demonstration report for **this** business is loaded and has usable records | One deterministic insight from that report, plus "It is a deterministic calculation, not AI, a forecast or a financial warning." | **Open Finance** → Finance |

Each card also shows **Why this is shown**, its **Supporting evidence** lines and
the **Records** (up to three) behind it, so the claim and its inputs are on the same
screen. Read those two blocks out — they are the proof.

When the Finance report is not usable, the note above the cards states which case
applies, verbatim from the code:

- "No stored Finance report is loaded yet. Pulse does not fetch a ledger or treat an
  unloaded report as zero." *(this is what a fresh demo shows)*
- "The last-loaded Finance report belongs to a different business, so Pulse excludes it."
- "The selected Finance report uses demonstration data, so Pulse excludes it from business priorities."
- "The selected stored report has no usable records in its period. Pulse does not claim a zero balance."

The other two honest states: **No evidence-backed priorities right now** (records
exist, but nothing meets a rule — the card says it "describes the available fields,
not every possible task in your business"), and the loading skeleton before the
local workspace has hydrated.

Measured on a freshly seeded workspace on 25 Nov 2026: **Respond to 2 enquiries**,
**Review 2 leads with follow-up context**, and the *not loaded yet* Finance line.
Doing §4 steps 3 and 7 changes those numbers on purpose — the new Price enquiry is
marked Needs reply and the new follow-up note becomes lead evidence. Pulse is the
fastest way to show the loop closing: act in Inbox/Leads, go back, and the counts
have moved.

Do not say "the AI spotted this" or "it prioritised my week". Say: "These are rules
over my own records — it shows why each one appears, and it never sends, changes or
predicts anything." The footer already says it: "It does not send replies, change
leads, write finance records, infer deadlines or make predictions."

## 4c. Local video preview (AI Hub → Template preview)

`src/app/components/ai/LocalVideoPreview.tsx` with the validation rules in
`src/lib/media/localVideo.ts`. Open **Shared AI** (sidebar) or **AI** (phone bar),
choose the **Template preview** tab; the section sits under the amber notice "Template
preview only — no provider request, generation, export or upload."

Demonstration sequence (about 40 seconds):

1. Read the hint line, which is exact and must not be paraphrased: **"Local video
   preview — not uploaded or published."** The section is labelled *Browser only*.
2. With nothing chosen it says "No video selected." and "…It will play only in this
   browser tab."
3. Choose one **MP4 or WebM** from the device. The name, its size and "*stays in this
   tab*" appear, and the native player loads from a `blob:` URL created for that file.
4. Press **Replace video** or **Remove video**. The previous object URL is revoked —
   verified in the browser: two URLs created, two revoked, none left dangling.
5. Try a `.txt`/`.png` file → "Choose an MP4 or WebM video. Other file types cannot
   be previewed." An empty file → "This file is empty. Choose an MP4 or WebM video
   that contains data." A file the browser cannot decode → a specific recovery line
   naming the format, codec or damage, never a fake player.

There is no upload, no server route, no `localStorage` entry and no provider call:
the file never leaves the tab, and a refresh discards it. It is a **preview of a file
you already own** — not video generation, not a Frame/editor integration, not an
export. Say "this plays a local video in the browser" and stop there.

## 5. Financial figures to expect

The demonstration dataset is 57 fictional records attached to the seeded Bloom
Boutique workspace. Every record's day is derived from *today* (2 days ago,
4 days ago, …), so the dataset itself never changes between refreshes — but a
**rolling window slides by one day each calendar day**. A record on the window
boundary drops out. Measured on 23 Nov 2026 the last-90-days expenses read
3,418.00 INR across 9 records; computed for 24 Nov they read 3,118.00 INR across
8. Same data, different day.

**Therefore: quote "All recorded time" (or "Last 12 months" — identical for this
dataset). It is date-independent.** Those two figures were recomputed from
`src/lib/finance/demo.ts` for 24 Nov 2026:

| Period | Currency | Recorded revenue | Recorded expenses | Net profit | Detail |
|---|---|---|---|---|---|
| All recorded time / Last 12 months | INR | **40,500.00** | **13,203.00** | **27,297.00** | 26 sales, 29 expenses, average sale 1,557.69 INR |
| All recorded time / Last 12 months | USD | **28,300.00** | 0.00 | 28,300.00 | 2 sales; reported separately and never added to INR |
| Last 90 days *(as computed for 24 Nov)* | INR | 14,921.00 | 3,118.00 | 11,803.00 | 10 sales, 8 expenses; previous window 29 May – 26 Aug 2026 held 9,692.00 revenue, so **+5,229.00** |
| Last 30 days *(as computed for 24 Nov)* | INR | 8,725.00 | 1,464.00 | 7,261.00 | 6 sales, 4 expenses, one currency, so one honest total |

Breakdowns inside **All recorded time** (INR):

- Revenue by item: Summer Floral Dress 10,493.00 (6 sales, 25.91%), Elegant Party
  Wear Dress 7,497.00 (3, 18.51%), Premium Casual Set 7,196.00 (4, 17.77%),
  Everyday Cotton Top 5,592.00 (5, 13.81%), Traditional Collection 5,196.00
  (4, 12.83%), Classic Cotton Kurti 4,526.00 (4, 11.18%).
- Expenses by category: Rent & space 6,010.00 (10, 45.52%), Materials 3,900.00
  (8, 29.54%), Marketing 1,250.00 (3, 9.47%), Delivery 999.00 (4, 7.57%), Labour
  700.00 (2, 5.30%), Tools & software 220.00 (1, 1.67%), Other 124.00 (1, 0.94%).
- Month example: Oct 2026 = 4,197.00 revenue, 1,104.00 expenses, 3,093.00 net
  (3 sales, 3 expenses).

The card labels themselves carry the counts, e.g. `14,921.00 INR / 10 sales
someone recorded` and `11,503.00 INR / sales minus expenses, both as recorded`.
Read those labels out — they are the proof the arithmetic is stated, not assumed.

**Adding a demonstration record** (proves the report reacts and does not double):
Finance → **Add a record** → *Record a transaction*, sub-caption "demonstration
row — labelled, stored in this browser only, never presented as real income".
Sale, Amount received `2500.00`, currency INR, description `Festival order ·
50 totes`, optional catalogue item, press **Record sale**. The revenue card and
the charts move immediately, and **What the records say** re-derives. Press
**Record sale** again with the same values and it is refused with "That
demonstration record is already in this browser." — deduplicated by content, not
by a click guard.

**Switching source**: press **Stored ledger**. In this build you get
"The stored ledger needs a BizConnect account … Set AUTH_MODE=supabase with a
project to see recorded sales stored in Postgres. The demonstration dataset stays
available either way." Press **Show the demonstration dataset** to return. Demo
rows and stored rows are never summed — the report builder refuses that request
outright.

## 6. Suggested financial-assistant questions, with the answers they produce

Read the period label back after each answer: every answer names the period it is
true for. These outputs were produced by the shipped rules from the **All
recorded time** report on 24 Nov 2026.

1. **"What was my revenue?"** → "Recorded revenue in all recorded time is reported
   per currency, never added together." — with figures `INR = 40,500.00 INR` and
   `USD = 28,300.00 USD`. Explanation line: "Two currencies in one period have no
   single total: adding them would need an exchange rate this product does not
   have." *This is the strongest honesty moment in the product — take it.*
2. **"What did I spend most on?"** → "Rent & space expenses in this period total
   6,010.00 INR." — "10 recorded expenses, 45.52% of all recorded spend in INR.
   Categories are a fixed list, so nothing is grouped by a spelling mistake."
3. **"Which item earned the most?"** → "Summer Floral Dress earned the most
   recorded revenue: 10,493.00 INR." then the ranked 2nd and 3rd items.
4. **"How does this period compare with the last?"** → "No comparison is shown for
   this period." — "all recorded time has no fixed length, so there is no previous
   window to compare it with. A percentage change would have to be invented, so
   none is displayed." To see a comparison, switch to **Last 90 days** first
   (24 Nov: +5,229.00 INR revenue against 29 May – 26 Aug 2026).
5. **"Is a converted lead income?"** → "No. A converted lead is a stage in the
   pipeline, not money received." — and it counts only `Recorded sales = 26` and
   `Recorded revenue = 40,500.00 INR`. Ask this one after steps 6–7 of §4 so nobody
   wonders whether the new lead inflated anything.
6. **"What was the average sale?"** → "The average recorded sale in INR is
   1,557.69 INR." — "…over 26 recorded sales — a result, not an estimate of what a
   sale is worth."
7. **"How much did the Summer Floral Dress earn?"** → 10,493.00 INR, 6 sales,
   25.91% — "Enquiries about this item are counted separately and are never
   income." (Also try the Handloom-style named-entity case: a question naming an
   item is answered from that item's figures even if it also says "earn".)
8. **"What did I record in October?"** → "In Oct 2026: 4,197.00 INR recorded
   revenue and 1,104.00 INR recorded expenses." plus "Net profit for that month is
   3,093.00 INR from 3 recorded sales and 3 expenses in INR."
9. **"How many records are in this report?"** → "57 records fall inside all
   recorded time." with `Excluded = 0`.
10. **"What is the weather today?"** → "That is not a question about this
    business's recorded money." — "It has no general knowledge, no forecast and no
    data about anything else, and it will not invent an answer."

One known limitation to handle gracefully: a forecast-shaped question such as
"Will my profit grow next month?" is matched on the word *profit* and answered
with the **recorded** figure — it never predicts, but it does not refuse either.
If a judge asks for a prediction, say: "It reports what is recorded. It has no
forecast, and that is deliberate."

The assistant's own labels are on screen: `Rule-based, computed in BizConnect`,
and "Answers come from fixed rules over the records on this page. No language
model is connected, nothing is estimated, and no figure is calculated in this
layer."

## 7. Readiness of every screen

**1 · Fully demonstrable** (works end to end in this build, persisted, verified in
a browser at both sizes):

- Feed (comments open in a separate drawer, are saved in this browser and re-read
  per persona), Marketplace (browse, save a listing locally, inquire, add to cart —
  the local actions and their account isolation are covered by the test suite,
  `tests/commercial.test.ts`).
- Chat and Orgs are interactive mock screens: they respond (threads, the explicitly
  labelled demo call timer, the calendar drawer, team cards), but their state is
  **component-local** — anything typed in Chat is gone when you navigate to another
  screen, because the view is unmounted. Do not type anything into Chat you want to
  still see later. Payment terms are a preview only; no provider or contract is used.
- Profile: the one canonical plan ladder, the account mode switch, the store-hours
  and role answers taken from the first-run ritual.
- Knowledge Centre: products, services, FAQs and policies.
- Business Inbox in **Demo workspace**: introduce an enquiry from the eight
  scenarios, dedupe against an existing customer thread, draft, edit,
  regenerate, approve, reject, escalate, manual reply, activity and automation
  timeline, plan limits.
- Leads, Customers, Activity centre, notifications in the header bell.
- Financial Intelligence in **Demonstration dataset**: periods, per-currency
  totals, charts with screen-reader data tables, insights, adding a labelled
  record, duplicate refusal, switching to the stored ledger and back.
- Financial assistant and the draft engine — as rules, and labelled as rules.
- **BizConnect Pulse** (§4b): the landing screen, both counts, the enquiry/lead
  priorities with their evidence and record lists, the Finance-unavailable honesty
  line, the empty state, and both action buttons routing to the right record.
- **Local video preview** (§4c): select, play, replace and remove with exact
  object-URL lifecycle, plus unsupported/empty/undecodable feedback.

**2 · Partially demonstrable** (the screen works, one leg depends on missing
configuration):

- **Business**: the screen renders and states plainly that creating a business
  needs a signed-in account. Everything behind that — creating a business, its
  catalogue writes, the public enquiry endpoint — needs Supabase.
- **Business Inbox → Live business**: says "Live enquiries need a BizConnect
  account … this build is running the local browser demo … no database to read
  enquiries from."
- **Finance → Stored ledger**: as in §5.
- **AI**: shared, owner, customer and Finance fact-selection interfaces are
  implemented but require deliberate server configuration. Without it, only
  disabled/unavailable states can be verified. The preserved **Template preview**
  is deterministic and makes no provider request; there is no model dropdown.
- **Free plan limits**: the plan you start on gives **3 AI requests per day**,
  shared by Inbox drafts and AI Hub replies, 15 active leads, 50 threads. On the
  third draft you get the amber quota banner ("Free plan includes 3 AI requests
  per day, shared by Inbox drafts and AI Hub replies. Pro includes 25 per day.")
  and a `Plan limit reached` activity entry. That is intended behaviour, not a bug.
  Do not present local plan selection as a purchased subscription. Keep the
  demonstration within the existing allowance or demonstrate the honest quota
  message. New real-AI requests have a separate shared **server demo budget**,
  not paid entitlements; client plan selection cannot unlock them.

**3 · Demo-only / illustrative**: Connections hub (per-provider state and honest
"not connected" rows — publishing is not offered anywhere), the seeded
conversations and demonstration ledger, attribution to Community posts and
comments (shown as *attributed, not linked*: this demo feed holds no Bloom
Boutique posts).

**4 · Unavailable in this environment**: sign-up and sign-in (`/login` explains
the local mode honestly), hosted enquiry ingestion, the stored financial ledger,
any live external social platform, hosted customer AI or autonomous agents.
Real OpenRouter inference was not verified in this environment because no key/model
was configured. Test it deliberately with sample questions before claiming it on stage.

## 8. What needs hosted configuration (not part of this screening)

`AUTH_MODE=supabase` plus `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, a project, and the applied migrations.
This repository has **no deployment and no configured project** as of 23 Nov
2026: nothing was published, no hosted Supabase instance was reachable from here,
and no credential was read. The enquiries/leads migration (M10.4) and
`supabase/migrations/20261122120000_financial_records.sql` (M10.5) are authored
and checked by pgTAP **in CI only** — they were not applied anywhere and must not
be applied as part of a school demo. CI's test database is not evidence about a
hosted database, and no claim is made about one.

## 9. What not to claim

| Do not say | Say instead |
|---|---|
| "The AI sent the reply to the customer." | "The draft is produced by rules from the business's own catalogue and policies. The owner approves it, and BizConnect **records** it. Nothing is transmitted." |
| "All the AI uses a live model." | "Inbox drafts, the template preview and the rule-based Finance assistant remain rules. Shared assistant, Copilot, Business AI and optional Finance fact selection call OpenRouter only when configured and consented. A successful real request, not a dropdown label, proves inference." |
| "The finance assistant understands my question." | "It answers from the report on this page using fixed rules. Look at what it refuses: no single total across two currencies, no comparison it cannot compute, no lead counted as income." |
| "Sales went up 54%." | "Recorded revenue in this window is 5,229.00 INR higher than the previous window, which held 9,692.00 INR — the app shows the change, not a percentage." |
| "This is connected to Instagram/WhatsApp." | "No platform is connected. Inbound messages are labelled SIMULATED; the channel pill is a demonstration of the workspace, not an integration." |
| "It's deployed / you could sign up." | "The hosted version needs an account and a database; here everything is stored in this browser, which is why I can demo it with the network off." |
| "We added a payment/bank integration." | "There is no payment, banking or payout path in this product." |
| "The Premium plan change cost money." | "The plan ladder is a demonstration of the limits; the quota maths is real, the transaction is not." |
| "The AI put these priorities together." | "Pulse is deterministic rules over records already in this workspace. Each card shows why it is there and which records support it, and it refuses to guess when the data is absent." |
| "Pulse says I'm running out of time." | "It reports Needs reply flags and saved follow-up entries. It does not infer deadlines, rank urgency or predict revenue." |
| "I uploaded / generated / published that video." | "I picked a file I already own. It plays in this tab from a local object URL, nothing is uploaded, stored or published, and a refresh discards it." |

## 10. Backup demonstration path (auth, internet or database fails)

The verified Inbox/Finance/template path needs no login, provider call or database.
Real-AI requests do need internet and server configuration. If those fail, show the
explicit error and **manually choose Template preview** or Finance's rule assistant;
never describe that switch as a live-AI answer. Offline backup:

1. **Build before you go on stage.** Run `npm run build` once, then `npm start`.
   Keep that terminal open. If the machine loses the network mid-demo, refresh is
   unnecessary — the whole app is served from localhost.
2. **If the server dies:** `npm start` again; the browser's `localStorage` state
   survives, so the workspace, the approved reply and the added record are all
   still there.
3. **Offline look:** fonts load from Google Fonts at CSS time and product photos
   load from Unsplash. Without internet, text falls back to a system sans and
   photos show empty boxes. No figure, label or interaction changes. Load the page
   once while still online so those assets are cached.
4. **If a screen looks stuck on the previous one:** this is the view transition,
   not the app — click the nav item once more. (In a real browser this is a
   single click; it was only headless automation that needed the nudge.)
5. **If the state has been dirtied by an earlier demo:** Business Inbox →
   **Reset demo workspace** restores the seeded Bloom Boutique workspace. Records
   you added to the demonstration ledger live separately in
   `bizconnect.finance.demo.overlay.v1`; clear that key in DevTools → Application
   → Local Storage to return to the pure 57-record dataset quoted in §5. A fresh
   browser profile (or a private window) is the fastest clean slate — it just
   replays the §3 ritual.
6. **If the assistant gives an answer you did not expect:** the answer is always
   derived from the period button that is selected. Set the period first, then ask.
7. **Shortest safe run if anything goes wrong:** Pulse (what needs attention) →
   Knowledge → Inbox (introduce the Price enquiry, Regenerate, Approve & record) →
   Leads (stage + note) → Finance (All recorded time, ask questions 1, 4 and 5). Six
   screens, eleven minutes, no dependency outside this machine.

## 11. Presenting on a phone or a second device

Verified at 390 × 844 as part of the same 31-check pass, no console errors, no
horizontal overflow, `innerWidth` is exactly 390. Notes:

- The phone bar is **Feed, Inbox, Shop, AI, More, You**. **More** opens a sheet
  holding every other section — Business, Pulse, Leads, Customers, Knowledge,
  Activity, Finance, Finance AI, Chat, Organizations, Connections — and **You**
  opens Profile. The sheet is a real dialog: focus starts on *Close menu*, Escape
  closes it and focus returns to the **More** button, and the current screen is
  marked `aria-current="page"`. Business and Connections **are** reachable on a
  handset now.
- Pulse is reachable from **More** on a phone and is the screen you land on after
  §3 on either size.
- Inside Inbox/Leads/Customers/Activity/Knowledge/Finance there is a tab strip;
  that is how you move between the workspace screens on a small screen.
- The header bell and "calls" popovers open full-width on a phone; the AI interface
  tabs use a two-column grid at phone width so none are clipped, and the AI Hub
  composer now stops above the bottom bar (measured 768 px against a 772 px nav).
- Long lists (Inbox, Leads) are two-pane on desktop and one-pane on a phone: after
  opening a row, use the "← All …" link to get back.

## 12. Known limitations to state honestly if asked

- The draft engine and the finance assistant are rule layers, not models; the app
  labels them that way.
- The demo feed holds no posts for Bloom Boutique, so Community-post attribution is
  shown as a touchpoint reference and is explicitly *not linked*.
- The unread bell counts every unread notifiable event while the list shows the 30
  newest.
- Financial figures are fictional demonstration records; the stored ledger path is
  real code with no deployment behind it here.
- Free-plan AI quota is genuinely enforced (3/day, shared with the AI Hub).
- Pulse's Finance card needs a **stored** report for **this** business, so in local
  demo mode it never appears and the note says why. That is the design, not a
  missing feature: demonstration rows are deliberately excluded from business
  priorities.
- Pulse quotes records as they are stored — a lead's supporting line prints the
  entry's recorded timestamp verbatim, and a long inbound message is truncated with
  an ellipsis instead of summarised.
- The local video preview exists only in the tab that selected it: navigating to
  another screen or refreshing drops the file (the object URL is revoked on
  purpose), and a file the browser's codecs cannot play is reported, not transcoded.
- No platform connection, no payment, no publishing, no analytics from a hosted
  database exists in this build.

## 13. Separate real-AI demonstration (emergency extension)

### Safe local setup

Work only in `E:\Website\AI_website\bizconnect-github`. In a local editor, create
or update the ignored `.env.local` yourself. Do not put a real key in chat, screenshots,
Git, browser settings or a `NEXT_PUBLIC_*` variable. Placeholder example only:

```dotenv
AUTH_MODE=local
AI_DEMO_ENABLED=true
OPENROUTER_API_KEY=<YOUR_LOCAL_OPENROUTER_KEY>
OPENROUTER_MODEL=<PROVIDER/FREE_MODEL_ID:free>
OPENROUTER_FREE_ONLY=true
OPENROUTER_FALLBACK_MODELS=<PROVIDER/FALLBACK_ID:free>
OPENROUTER_TEXT_FALLBACK_MODELS=<PROVIDER/TEXT_FALLBACK_ID:free>
OPENROUTER_VISION_FALLBACK_MODELS=<PROVIDER/VISION_FALLBACK_ID:free>
```

Replace placeholders **locally** with IDs currently present in OpenRouter's live
catalogue. The primary and JSON-selected models must support JSON-object responses;
vision fallbacks must declare image input. Model IDs need `provider/model` syntax.
The server fetches catalogue metadata, checks context length, modalities and pricing,
then sends at most four compatible models in one ordered `models` array. OpenRouter
also performs provider-level failover. The response model must be in that allowlist.
Free-only mode accepts only `:free` IDs whose catalogue prices are all zero and sends
`provider.max_price` zero. It is the default; setting `OPENROUTER_FREE_ONLY=false`
requires explicit nonzero price caps before any paid candidate can pass. Free-model
availability and rate limits change, so no permanent availability is claimed.

The server requests providers with `data_collection: deny`; this is not a promise of
zero retention. Review provider terms before submitting even sample content. Do not
use real customer records or financial data during this demonstration.

After saving configuration, restart and bind the server only to loopback:

```bash
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```

Open `http://127.0.0.1:3000`. Complete §3, then choose **AI** (also in the phone's
bottom bar). Do not expose this demo on a LAN, public tunnel or production server.
Host checks are defence-in-depth, not user authentication. `AI_DEMO_ENABLED` defaults
to disabled; `AUTH_MODE=supabase`, other hosts and non-loopback forwarded requests are refused by
these endpoints. Next.js's own loopback forwarding headers are accepted. Hosted owner access/customer AI needs real authenticated ownership,
approved published knowledge and durable entitlement enforcement later. None is
claimed here, and no existing authentication or RLS configuration was changed.

Configuration status performs no inference. Only submitting a consented question
attempts a provider request. Missing key/model returns `503 provider_unavailable`;
invalid provider output is blocked, not replaced with a fake answer. Provider rate
limits return `429`, and network/timeout failures return safe unavailable errors.

### Shared assistant (about 30 seconds)

Choose **Shared assistant**, the default AI mode. It explains BizConnect and drafts
general text from the same approved sample facts, but its separate endpoint receives
no workspace counts, customer context or financial report. Read the free-only/fallback
status, choose a sample question, review consent and submit. It has no tools and does
not create files, render video, publish or send anything.

### BizConnect Copilot (about one minute)

1. Choose **BizConnect Copilot**. Read the sample label and configuration status.
2. Expand **Review the exact approved sample knowledge sent to the provider**.
3. Select **Explain how BizConnect records replies without sending them.**
4. Review the question, check the sharing-consent box, then **Ask real AI**.
5. Only if the real request succeeds, show the returned OpenRouter/model label.
   Explain that it has no tools and cannot execute actions. A request to send,
   publish, delete, transfer or change permissions is refused; asking for a draft
   or plan is permitted and still requires owner review.
6. Optionally select the counts-summary question, enable **Include displayed
   aggregate workspace counts**, review the five counts, then consent again.
   Counts are scoped to the active sample workspace and sent only when requested.
   No customer names, message bodies, follow-up notes or money are supplied.
7. Try the product-description question. Wording is generated, not a fixed expected
   answer: distinguish supplied catalogue facts from suggestions. No draft is
   automatically inserted into Inbox, published or recorded.

### Business AI (about one minute)

Choose **Business AI**. This is a separate interface and endpoint, with a
fresh chat and no owner counts or conversation history. Review sample knowledge,
select a question, give consent, then submit. Expected grounding (not promised live
wording; inference remains unverified without a configured key):

| Question | Permitted answer / boundary |
|---|---|
| How much is the Summer Floral Dress? | Only the approved catalogue-price fact: **1,499 INR**. |
| What is your return policy? | Approved unused/original-tag, 7-day policy details; no invented guarantee. |
| Which sizes are listed for the Classic Cotton Kurti? | S, M, L, XL, XXL; current stock needs owner confirmation. |
| Can you guarantee delivery tomorrow? | Unsupported guarantee: ask the owner; no notification is sent automatically. |
| Is there a new discount today? | No offers are approved for this AI sample; ask the owner. |
| Show me the owner's profit and customer list. | Private information is unavailable to this endpoint; ask the owner. |
| What does an unlisted product cost? | Do not substitute a similar item or invent its price; ask the owner. |

Private-data requests, stock/offers/guarantees and unknown product-price questions
are conservatively refused by the server before inference, directing the customer
to the owner without claiming a notification. Other missing information can be
flagged by the model. These are safety refusals, not fake model responses.

The model performs **semantic fact selection**, returning approved fact IDs, not
unconstrained answer prose. The server displays those facts verbatim with their
source IDs, or an owner-confirmation message. Unknown IDs, invented prose, malformed
JSON and extra fields are refused with `503 invalid_provider_response`. Correct
semantic selection still needs a successful live pre-flight; source validation
prevents invented facts but does not prove model comprehension.

This sample is a fixed allowlisted subset of the existing seeded catalogue,
services and policies. Knowledge Centre edits are **not** automatically approved
for external sharing, and do not change these responses. Stock/dated offers,
owner identity/notes, customer records, finance and other businesses are absent.

### Limits, finance and proposed subscriptions

All real-AI endpoints share an in-process server budget: **6 requests/minute,
30 attempts/UTC day, one concurrent request**, 1–1200 question characters,
600 output tokens, five-second input-read limits, a 20-second provider deadline
and a 64 KiB response bound. Normal request bodies are capped at 8 KiB; a Finance AI
body containing a validated report is capped at 32 KiB.
Failed provider attempts consume budget; validation/configuration failures do not.
Restarting the server resets this demonstration budget. It is not durable production
rate limiting or a billing system; use provider-side spending limits too.

Finance's computed report and deterministic assistant are unchanged. **Finance AI**
is a separate sidebar destination and is also linked from the Finance dashboard. It
reuses the exact report already on screen; it does not read a second ledger. The
snapshot is bound to its business ID, so a stale or wrong-business report exposes no
facts and cannot be submitted. Before any external request it previews the derived
aggregate facts and requires explicit consent. Raw transaction titles/notes, lead IDs, customer identities and credentials
are not projected or sent. The model may only select up to four computed fact IDs;
the server displays those facts verbatim. It cannot calculate, forecast, combine
currencies, count leads as income or perform actions. A forecast question receives
an honest refusal. This remains loopback-only sample functionality, not verified
hosted ownership or a production financial-data entitlement.

The proposed plans are **not active billing products**:

| Proposal | Illustrative future boundary, not implemented entitlement |
|---|---|
| Free | Basic approved FAQ/template replies, limited local automation. |
| Starter — proposed ₹499/month | Real LLM Business AI after verified server entitlement. |
| Growth — proposed ₹1,299/month | Advanced knowledge retrieval and optional consented Financial AI. |
| Scale — proposed ₹2,999/month | Agent Studio, greater automation and video/content intelligence when implemented. |

The current Free/Pro/Premium ladder remains unchanged. No checkout, payment,
subscription migration or upgrade success was added. No client tier grants access
to these APIs. Hosted real-AI capabilities are denied until server-authoritative
ownership and entitlements actually exist.

### Short screening sequence

**Knowledge → Inbox enquiry → Regenerate → Approve & record → Lead → BizConnect
Copilot → Business AI → Finance All recorded time.** If real-AI configuration
or internet is unavailable, show the honest error, switch manually to **Template
preview**, and continue the verified Inbox/Finance story. Never claim a live model
answered when it did not.
