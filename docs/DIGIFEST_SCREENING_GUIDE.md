# BizConnect — DigiFest screening guide

Prepared 23 Nov 2026 for the school screening. Everything below was read from the
code and then confirmed in the built app in a real browser, at 1440 px and at
390 × 844 px. Numbers are computed from the shipped demonstration dataset, not
remembered — see §5 for why one period is safe to quote and two are not.

Verification status of this document: `npm test` 863/863, `npm run typecheck`
clean, `npm run build` clean, 54/54 browser checks on desktop, 54/54 browser
checks on a 390 × 844 phone, no console errors.

---

## 1. What this build actually is

- One Next.js route, `/`, holding fourteen client-side screens. Navigation is
  in-app state — there is no URL per screen, so the browser Back button is not a
  reliable way to move around. Use the left sidebar (desktop) or the bottom bar
  (phone).
- It runs in **local browser demo mode** (`AUTH_MODE=local`, the default). There
  is no account, no session and no database in this mode.
- All of the business workspace lives in this browser's `localStorage`:
  `bizconnect.state.v1` (app choices, feed comments, marketplace items),
  `bizconnect.workspace.v1` (the seeded **Bloom Boutique** business:
  conversations, drafts, replies, leads, activity, knowledge),
  `bizconnect.finance.demo.overlay.v1` (only the demonstration records you add).
- **Nothing is ever sent.** Instagram, WhatsApp and Facebook are not connected.
  Inbound messages in the Inbox are labelled `· SIMULATED ·`; every reply you
  approve is written as `Recorded in BizConnect only · not sent to Instagram`.
  Say "recorded", never "sent".
- Both assistants are deterministic rules over data already on the page. No
  language model is connected anywhere in the demo path.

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
the first-run ritual (§3), click **Business Inbox** (it must show *Demo
workspace*), click **Finance** (the money cards must show figures, not a blank
card). That is the whole smoke test.

## 3. The first-run ritual — do this once, before the audience sees it

The app is deliberately sealed behind a three-step modal until it is completed.
There is no close button and the page behind it does not respond. Fresh profile
or cleared storage always starts here.

1. Step 1 — *What brings you to BizConnect?* → pick **Small Business / Retail** →
   **Continue**.
2. Step 2 — *What type of store do you run?* → pick **Dressing / Apparel**. The
   same step asks for *Store operating hours (powers your 24/7 bot)*; the
   defaults 09:00–20:00 are fine, or use *Other / Flexible hours* → **Continue**.
3. Step 3 — *Finish your profile* → the display name is optional (placeholder
   "e.g. Alex Retail") → press **Enter BizConnect**.

Until **Enter BizConnect** is pressed, nothing is saved: a refresh returns to
step 1. After it is pressed, the choice persists and the app opens on the Feed.

## 4. Recommended demonstration order (about 14 minutes)

Sidebar order is: Feed, Business, Business Inbox, Leads, Customers, Activity,
Knowledge, Finance, Connections, Marketplace, AI, Chat, Orgs, Profile. The order
below follows the story, not the sidebar.

| # | Screen | Exact actions | What it proves |
|---|--------|---------------|----------------|
| 1 | **Knowledge** | Tab **Products** (six items, Summer Floral Dress ₹1,499, Elegant Party Wear Dress ₹2,499), then **Services**, then **FAQs & policies** | This is the only thing the draft engine can read. Prices, delivery, returns and size rules all come from here. |
| 2 | **Business Inbox** | Confirm the switcher reads **Demo workspace**. In the *Introduce enquiry* row pick **Price enquiry** and press **Introduce enquiry** | A customer enquiry enters the workspace through the supported entry point. Thread count goes 5 → 6 and the new row is marked **Needs reply**. Message shown: "Hi! How much is the Summer Floral Dress?" |
| 3 | Same, thread | Click the new **Priya Sharma · @priya.sharma** row | Customer identity, channel, **Came from:** attribution (product *Summer Floral Dress*), and the customer's history in one place. |
| 4 | Same, draft | Press **Regenerate** (the seeded thread already carries a draft) | A grounded draft appears: `BizConnect draft engine (template) · deterministic-template · 93% confidence`, with the **Knowledge sources** it used listed underneath. Body: "Hi Priya! The Summer Floral Dress is ₹1,499, inclusive of all taxes." |
| 5 | Same, approval | Press **Approve & record** | The owner approves; the reply is written into the thread with *Recorded in BizConnect only · not sent to Instagram*, the Approve control disappears (a second recorded reply is refused), and the message is stored as a real record, not a simulation flag. |
| 6 | **Leads** | The tab strip moves you there. Open **Priya Sharma** (a lead now exists because a reply was recorded), press **Qualified** in the stage row, type a follow-up note and press **Add note** | Every lead comes from a recorded reply; the stage change and the note are persisted in this browser. Header shows *Leads left N / 15*, open pipeline value and Converted rate. |
| 7 | **Activity** | Use the group chips **Enquiries / Replies / Approvals / Leads / Limits** | A day-bucketed audit trail of everything just done — `enquiry_received`, `reply_sent`, `lead_created`, `lead_status_changed`, `lead_note_added`, `draft_generated`, `knowledge_retrieved`. |
| 8 | **Customers** | Open any customer | One canonical profile: identities, threads, leads, recorded replies and touchpoints deduplicated — the same person is not counted twice. |
| 9 | **Finance** | Leave **Demonstration dataset** selected. Click **All recorded time** (§5 explains why). Point at the money cards, the charts and **What the records say** | Revenue, expenses and profit are computed from labelled records, per currency, with the counts written under each figure. |
| 10 | Finance assistant | Ask the questions in §6 in that order | Answers come from the report on screen — including what it refuses to say. |
| 11 | **Connections** | Scroll the provider list | Honest per-provider state: what is connected, what is not, and that publishing is not offered. |
| 12 | **Profile** | Scroll to the plan ladder | One price ladder only: Free ₹0, Pro ₹499/month, Premium ₹1,299/month. |
| 13 | **AI**, **Chat**, **Marketplace**, **Feed** | Thirty seconds each, as a tour of the community side | AI Hub says plainly "This is a deterministic template assistant" and "Template preview only — no post, message, video, document or deployment is created." |
| 14 | **Business** | Open it and read what it says | In this mode it states: "Creating a business needs a signed-in BizConnect account. This browser demo has no account, so no business is created and nothing here is saved." That sentence is the hosted boundary — show it rather than hide it. |

If time is short, steps 1–6 and 9–10 are the product: knowledge → enquiry →
grounded draft → owner approval → lead → recorded money → explained numbers.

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
   `Recorded revenue = 40,500.00 INR`. Ask this one after step 6 of §4 so nobody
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

- Feed (commenting is saved in this browser and re-read per persona), Marketplace
  (browse, publish a listing locally, inquire, add to cart — the local actions and
  their account isolation are covered by the test suite, `tests/commercial.test.ts`).
- Chat and Orgs are interactive mock screens: they respond (threads, the voice/video
  call sheet, the calendar drawer, team cards), but their state is **component-local**
  — anything typed in Chat is gone when you navigate to another screen, because the
  view is unmounted. Do not type anything into Chat you want to still see later.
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

**2 · Partially demonstrable** (the screen works, one leg depends on missing
configuration):

- **Business**: the screen renders and states plainly that creating a business
  needs a signed-in account. Everything behind that — creating a business, its
  catalogue writes, the public enquiry endpoint — needs Supabase.
- **Business Inbox → Live business**: says "Live enquiries need a BizConnect
  account … this build is running the local browser demo … no database to read
  enquiries from."
- **Finance → Stored ledger**: as in §5.
- **AI Hub**: works as a deterministic template assistant; the model dropdown and
  any "live model" behaviour are plan-gated and there is no model to call.
- **Free plan limits**: the plan you start on gives **3 AI requests per day**,
  shared by Inbox drafts and AI Hub replies, 15 active leads, 50 threads. On the
  third draft you get the amber quota banner ("Free plan includes 3 AI requests
  per day, shared by Inbox drafts and AI Hub replies. Pro includes 25 per day.")
  and a `Plan limit reached` activity entry. That is intended behaviour, not a bug.
  To keep a long demo flowing: Profile → plan ladder → **Premium ₹1,299/month**;
  the Inbox limits then read `AI requests left 99`, `Leads left 997`. Switch back
  to Free afterwards if you want to show the limit.

**3 · Demo-only / illustrative**: Connections hub (per-provider state and honest
"not connected" rows — publishing is not offered anywhere), the seeded
conversations and demonstration ledger, attribution to Community posts and
comments (shown as *attributed, not linked*: this demo feed holds no Bloom
Boutique posts).

**4 · Unavailable in this environment**: sign-up and sign-in (`/login` explains
the local mode honestly), hosted enquiry ingestion, the stored financial ledger,
any live external platform, any real LLM. Do not attempt these on stage.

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
| "It uses GPT / Claude / a live model." | "It is a deterministic template engine, and the screen says so — `deterministic-template`, 93% confidence." |
| "The finance assistant understands my question." | "It answers from the report on this page using fixed rules. Look at what it refuses: no single total across two currencies, no comparison it cannot compute, no lead counted as income." |
| "Sales went up 54%." | "Recorded revenue in this window is 5,229.00 INR higher than the previous window, which held 9,692.00 INR — the app shows the change, not a percentage." |
| "This is connected to Instagram/WhatsApp." | "No platform is connected. Inbound messages are labelled SIMULATED; the channel pill is a demonstration of the workspace, not an integration." |
| "It's deployed / you could sign up." | "The hosted version needs an account and a database; here everything is stored in this browser, which is why I can demo it with the network off." |
| "We added a payment/bank integration." | "There is no payment, banking or payout path in this product." |
| "The Premium plan change cost money." | "The plan ladder is a demonstration of the limits; the quota maths is real, the transaction is not." |

## 10. Backup demonstration path (auth, internet or database fails)

The primary path **already** needs none of those three: no login, no network call,
no database. If the venue is hostile, treat this as the plan:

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
7. **Shortest safe run if anything goes wrong:** Knowledge → Inbox (introduce the
   Price enquiry, Regenerate, Approve & record) → Leads (stage + note) → Finance
   (All recorded time, ask questions 1, 4 and 5). Six screens, ten minutes, no
   dependency outside this machine.

## 11. Presenting on a phone or a second device

Verified at 390 × 844: 54 checks pass, no console errors, no horizontal overflow,
`innerWidth` is exactly 390. Notes:

- The phone has a six-item bottom bar plus an avatar: **Feed, Inbox, Shop, AI,
  Chat, Orgs** → avatar opens Profile. **Business and Connections are not
  reachable from a phone** — do not promise them on a handset.
- Inside Inbox/Leads/Customers/Activity/Knowledge/Finance there is a tab strip;
  that is how you move between the workspace screens on a small screen.
- The header bell and "calls" popovers open full-width on a phone; the AI Hub's
  own model dropdown keeps its desktop anchor and can clip at 390 px.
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
- No platform connection, no payment, no publishing, no analytics from a hosted
  database exists in this build.
