/**
 * Milestone 9.2 — functional Business Inbox.
 *
 * These tests cover the whole owner journey: a grounded AI draft, editing,
 * regeneration, approval, rejection, manual replies, sensitive escalation,
 * customer matching, duplicate protection, lead attribution, plan limits,
 * persistence and the internal-only reply wording.
 *
 * The reducer is pure, so every rule below is exercised directly with
 * `node --test` — no framework dependency is added to the project.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  DRAFT_STATUS_LABELS,
  SIMULATED_LABEL,
  replyRecordedNote,
  type WorkspaceState,
} from "../src/lib/domain/types";
import { ATTRIBUTION_KIND_LABELS } from "../src/lib/domain/attribution";
import { dayKeyFromIso } from "../src/lib/domain/format";
import { createSeedWorkspace } from "../src/lib/domain/seed";
import { createIdFactory } from "../src/lib/domain/ids";
import { reduceWorkspace, type WorkspaceAction } from "../src/lib/workspace/reducer";
import { scenarioById } from "../src/lib/workspace/scenarios";
import {
  customerHistory,
  findCustomerByIdentity,
  hasIdenticalReply,
  hasRecordedReply,
  latestDraftForConversation,
  leadForConversation,
  leadsForCustomer,
  messagesForConversation,
  replyStatusFor,
  resolveEnquiryTarget,
} from "../src/lib/workspace/selectors";
import { migrateWorkspace, parseWorkspace } from "../src/lib/workspace/storage";
import { planFor } from "../src/lib/billing/plans";
import { generateDeterministicReply } from "../src/lib/ai/replyEngine";
import { faqForIntent, matchService } from "../src/lib/ai/knowledge";

const id = createIdFactory("m92");

/**
 * Timestamps are built from the *local* calendar so the daily-usage
 * assertions hold in any timezone.
 */
function localIso(dayOffset: number, hour: number): string {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + dayOffset,
    hour,
    0,
    0,
    0
  ).toISOString();
}

const T1 = localIso(0, 9); // first enquiry
const T2 = localIso(0, 11); // later the same day
const T3 = localIso(0, 12); // after that
const T4 = localIso(1, 11); // the next local day

function apply(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  return reduceWorkspace(state, action, { id });
}

function draftFor(
  state: WorkspaceState,
  conversationId: string
): NonNullable<ReturnType<typeof latestDraftForConversation>> {
  const draft = latestDraftForConversation(state, conversationId);
  assert.ok(draft, "a draft must exist");
  return draft;
}

function outboundCount(state: WorkspaceState, conversationId: string): number {
  return state.messages.filter(
    (message) =>
      message.conversationId === conversationId && message.direction === "outbound"
  ).length;
}

/** Enquiry → AI draft, the way the store does it. */
function introduceEnquiry(
  state: WorkspaceState,
  scenarioId: string,
  conversationId: string,
  at: string = T1
): { state: WorkspaceState; conversationId: string } {
  const scenario = scenarioById(scenarioId);
  assert.ok(scenario, "scenario must exist");

  // A returning customer continues an open thread, so the conversation the
  // enquiry lands in is not always the id the caller asked for.
  const target = resolveEnquiryTarget(state, scenario.customer);
  const actualId = target.conversation?.id ?? conversationId;

  let next = apply(state, {
    type: "enquiry_received",
    scenario,
    conversationId,
    at,
  });

  const conversation = next.conversations.find((c) => c.id === actualId);
  assert.ok(conversation);

  const output = generateDeterministicReply({
    message: scenario.message,
    business: next.business,
    profile: next.profile,
    products: next.products,
    policies: next.policies,
    services: next.services,
    conversation,
  });

  next = apply(next, {
    type: "draft_generated",
    conversationId: actualId,
    output,
    at,
  });

  return { state: next, conversationId: actualId };
}

describe("M9.2 — grounded draft generation", () => {
  it("quotes the catalogue price and names the product as a source", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    assert.match(draft.body, /₹1,499/);
    assert.match(draft.body, /Summer Floral Dress/);
    assert.ok(draft.sources.some((s) => s.kind === "product" && s.id === "prod_floral"));
    assert.equal(draft.providerLabel, "BizConnect draft engine (template)");
    assert.equal(draft.modelLabel, "deterministic-template");
    assert.equal(draft.intent, "price");
  });

  it("answers a delivery question from the delivery policy and the FAQ", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_delivery", "conv_del");
    const draft = draftFor(state, "conv_del");

    assert.match(draft.body, /3–5 business days/);
    assert.match(draft.body, /Can I track my order\?/);
    assert.ok(draft.sources.some((s) => s.id === "pol_delivery"));
    assert.ok(draft.sources.some((s) => s.id === "pol_faq_track"));
  });

  it("quotes the returns policy and the returns FAQ", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_returns", "conv_ret");
    const draft = draftFor(state, "conv_ret");

    assert.match(draft.body, /within 7 days/);
    assert.ok(draft.sources.some((s) => s.id === "pol_returns"));
    assert.ok(draft.sources.some((s) => s.id === "pol_faq_return"));
  });

  it("never invents an offer that is not in the policy", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_discount", "conv_disc");
    const draft = draftFor(state, "conv_disc");

    assert.match(draft.body, /BLOOM10/);
    assert.match(draft.body, /10% off on orders above ₹1,299/);
    assert.ok(draft.sources.some((s) => s.id === "pol_discounts"));
    assert.ok(draft.sources.some((s) => s.id === "pol_faq_offer"));
  });

  it("grounds a bulk enquiry in the service the customer asked about", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_bulk", "conv_bulk");
    const draft = draftFor(state, "conv_bulk");

    assert.ok(draft.sources.some((s) => s.kind === "service" && s.id === "svc_bulk"));
    assert.match(draft.body, /number of units/);
  });

  it("matches services and FAQs by intent, not by loose words", () => {
    const state = createSeedWorkspace();
    assert.equal(matchService("We need 40 kurtis in bulk", state.services)?.id, "svc_bulk");
    assert.equal(matchService("Do you make custom pieces?", state.services)?.id, "svc_custom");
    assert.equal(matchService("What is the price of a kurti?", state.services), null);

    assert.equal(faqForIntent(state.policies, "payment")?.id, "pol_faq_cod");
    assert.equal(faqForIntent(state.policies, "discount")?.id, "pol_faq_offer");
    assert.equal(faqForIntent(state.policies, "returns")?.id, "pol_faq_return");
  });

  it("records the analysis and the knowledge retrieval in the activity", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");

    const analysis = state.activity.find(
      (a) => a.type === "ai_analyzed" && a.conversationId === "conv_price"
    );
    const retrieval = state.activity.find(
      (a) => a.type === "knowledge_retrieved" && a.conversationId === "conv_price"
    );
    assert.ok(analysis);
    assert.match(analysis.detail ?? "", /Price enquiry/);
    assert.ok(retrieval);
    assert.match(retrieval.detail ?? "", /Summer Floral Dress/);
  });
});

describe("M9.2 — editing, regeneration, approval and rejection", () => {
  it("marks an edited draft and keeps it pending", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const next = apply(state, {
      type: "draft_edited",
      draftId: draft.id,
      body: "  Hi Priya! The Summer Floral Dress is ₹1,499.  ",
      at: T2,
    });

    const edited = next.drafts.find((d) => d.id === draft.id);
    assert.equal(edited?.body, "Hi Priya! The Summer Floral Dress is ₹1,499.");
    assert.equal(edited?.edited, true);
    assert.equal(edited?.status, "pending_approval");
    assert.ok(next.activity.some((a) => a.type === "draft_edited"));
  });

  it("ignores an edit that changes nothing", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const next = apply(state, {
      type: "draft_edited",
      draftId: draft.id,
      body: draft.body,
      at: T2,
    });
    assert.equal(next, state);
  });

  it("reopens a rejected draft when the owner rewrites it", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const rejected = apply(state, { type: "draft_rejected", draftId: draft.id, at: T2 });
    assert.equal(rejected.drafts.find((d) => d.id === draft.id)?.status, "rejected");

    const edited = apply(rejected, {
      type: "draft_edited",
      draftId: draft.id,
      body: "Hi Priya, the dress is ₹1,499 — shall I keep it aside?",
      at: T3,
    });
    assert.equal(edited.drafts.find((d) => d.id === draft.id)?.status, "pending_approval");
  });

  it("supersedes the previous draft when a new one is generated", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const first = draftFor(state, "conv_price");

    const output = generateDeterministicReply({
      message: "Actually, what sizes do you have?",
      business: state.business,
      profile: state.profile,
      products: state.products,
      policies: state.policies,
      services: state.services,
      conversation: state.conversations.find((c) => c.id === "conv_price"),
    });

    const next = apply(state, {
      type: "draft_generated",
      conversationId: "conv_price",
      output,
      at: T2,
    });

    assert.equal(next.drafts.find((d) => d.id === first.id)?.status, "rejected");
    const latest = draftFor(next, "conv_price");
    assert.notEqual(latest.id, first.id);
    assert.ok(next.activity.some((a) => a.type === "draft_regenerated"));
  });

  it("counts each generated draft against the daily allowance", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    assert.equal(state.usage.aiDrafts, 1);

    const next = apply(state, {
      type: "draft_generated",
      conversationId: "conv_price",
      output: generateDeterministicReply({
        message: "What sizes do you have?",
        business: state.business,
        profile: state.profile,
        products: state.products,
        policies: state.policies,
        services: state.services,
        conversation: state.conversations.find((c) => c.id === "conv_price"),
      }),
      at: T2,
    });
    assert.equal(next.usage.aiDrafts, 2);
    assert.equal(next.usage.dayKey, dayKeyFromIso(T2));

    const tomorrow = apply(next, {
      type: "draft_generated",
      conversationId: "conv_price",
      output: generateDeterministicReply({
        message: "One more question about sizes",
        business: next.business,
        profile: next.profile,
        products: next.products,
        policies: next.policies,
        services: next.services,
        conversation: next.conversations.find((c) => c.id === "conv_price"),
      }),
      at: T4,
    });
    assert.equal(tomorrow.usage.dayKey, dayKeyFromIso(T4));
    assert.equal(tomorrow.usage.aiDrafts, 1);
  });

  it("records the approval, the reply and the lead in one step", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const next = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    assert.equal(next.drafts.find((d) => d.id === draft.id)?.status, "sent");
    assert.equal(next.approvals.length, 1);
    assert.equal(next.approvals[0].approvedBy, "Alex Retail");
    assert.equal(outboundCount(next, "conv_price"), 1);
    assert.equal(
      next.messages.find((m) => m.conversationId === "conv_price" && m.direction === "outbound")
        ?.simulated,
      false
    );

    const conversation = next.conversations.find((c) => c.id === "conv_price");
    assert.equal(conversation?.needsReply, false);
    assert.equal(conversation?.leadId, leadForConversation(next, "conv_price")?.id);

    const run = next.runs.find((r) => r.conversationId === "conv_price");
    assert.ok(run?.steps.some((s) => s.label === "Reply approved & recorded"));
  });

  it("rejects a draft without losing the enquiry", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const next = apply(state, { type: "draft_rejected", draftId: draft.id, at: T2 });

    assert.equal(next.drafts.find((d) => d.id === draft.id)?.status, "rejected");
    assert.equal(next.conversations.find((c) => c.id === "conv_price")?.needsReply, true);
    assert.equal(outboundCount(next, "conv_price"), 0);
    assert.ok(next.activity.some((a) => a.type === "draft_rejected"));
  });

  it("approves an escalated draft once the owner has confirmed it", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_damaged", "conv_dmg");
    const draft = draftFor(state, "conv_dmg");
    assert.equal(draft.status, "escalated");

    const next = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    assert.equal(next.drafts.find((d) => d.id === draft.id)?.status, "sent");
    assert.equal(next.conversations.find((c) => c.id === "conv_dmg")?.escalated, false);
    assert.equal(outboundCount(next, "conv_dmg"), 1);
  });
});

describe("M9.2 — manual replies", () => {
  it("records a manual reply inside BizConnect only", () => {
    const state = createSeedWorkspace();
    const next = apply(state, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body: "Hi Neha! Size M is available in the Party Wear Dress.",
      at: T1,
      leadLimit: 15,
    });

    const outbound = next.messages.find(
      (m) => m.conversationId === "conv_neha" && m.direction === "outbound"
    );
    assert.ok(outbound);
    assert.equal(outbound.simulated, false);

    const event = next.activity.find((a) => a.type === "manual_reply_sent");
    assert.ok(event);
    assert.equal(event.title, "Manual reply recorded (internal only)");
    assert.match(event.detail ?? "", /Recorded in BizConnect only/);
    assert.match(event.detail ?? "", /not sent to Instagram/);
  });

  it("records the manual reply in the run and marks the thread answered", () => {
    const state = createSeedWorkspace();
    const next = apply(state, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body: "Size M is available.",
      at: T1,
      leadLimit: 15,
    });

    assert.equal(next.conversations.find((c) => c.id === "conv_neha")?.needsReply, false);
    const run = next.runs.find((r) => r.conversationId === "conv_neha");
    assert.ok(run?.steps.some((s) => s.label === "Manual reply recorded"));
  });

  it("ignores an empty reply", () => {
    const state = createSeedWorkspace();
    const next = apply(state, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body: "   ",
      at: T1,
      leadLimit: 15,
    });
    assert.equal(next, state);
  });
});

describe("M9.2 — sensitive enquiries and escalation", () => {
  it("escalates a damaged-item complaint instead of answering it", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_damaged", "conv_dmg");
    const draft = draftFor(state, "conv_dmg");

    assert.equal(draft.status, "escalated");
    assert.equal(draft.requiresOwnerConfirmation, true);
    assert.match(draft.escalatedReason ?? "", /damaged/i);
    assert.match(draft.body, /passed this to Alex Retail/i);

    const conversation = state.conversations.find((c) => c.id === "conv_dmg");
    assert.equal(conversation?.escalated, true);
    assert.ok(conversation?.escalationReason);

    assert.ok(state.activity.some((a) => a.type === "draft_escalated"));
  });

  it("escalates a wholesale request and asks for what it needs", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_bulk", "conv_bulk");
    const draft = draftFor(state, "conv_bulk");

    assert.equal(draft.status, "escalated");
    assert.match(draft.body, /Bulk and wholesale pricing needs/);
    assert.match(draft.body, /number of units/);
  });

  it("keeps an escalated enquiry visible until the owner acts", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_damaged", "conv_dmg");
    const conversation = state.conversations.find((c) => c.id === "conv_dmg");
    assert.ok(conversation);
    assert.equal(replyStatusFor(state, conversation), "escalated");
    assert.equal(conversation.needsReply, true);
  });

  it("escalates on demand and records the reason", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const next = apply(state, {
      type: "draft_escalated",
      draftId: draft.id,
      reason: "Check the wedding stock first",
      at: T2,
    });

    const conversation = next.conversations.find((c) => c.id === "conv_price");
    assert.equal(conversation?.escalated, true);
    assert.equal(conversation?.escalationReason, "Check the wedding stock first");
    assert.equal(next.drafts.find((d) => d.id === draft.id)?.status, "escalated");
  });
});

describe("M9.2 — customer matching and duplicate prevention", () => {
  it("finds the customer already on file by handle and by contact", () => {
    const state = createSeedWorkspace();
    const known = state.conversations[0].customer;

    const byHandle = findCustomerByIdentity(state, { ...known, id: "cust_other" });
    assert.equal(byHandle?.id, known.id);

    const byContact = findCustomerByIdentity(state, {
      ...known,
      id: "cust_other",
      handle: "@someone.else",
    });
    assert.equal(byContact?.id, known.id);
  });

  it("continues the open thread instead of creating a second conversation", () => {
    const first = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const before = first.state.conversations.length;

    const second = introduceEnquiry(first.state, "scn_returning", "conv_price_2", T2);

    assert.equal(second.state.conversations.length, before);
    assert.equal(second.conversationId, "conv_price");

    const thread = second.state.conversations.find((c) => c.id === "conv_price");
    assert.ok(thread);
    // The customer record already on file wins over the incoming one.
    assert.equal(thread.customer.id, "cust_priya");

    const messages = messagesForConversation(second.state, "conv_price");
    assert.equal(messages.filter((m) => m.direction === "inbound").length, 2);
    assert.equal(thread.needsReply, true);
    assert.equal(thread.unread, 2);
  });

  it("records a matched enquiry in the activity and the run", () => {
    const first = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const second = introduceEnquiry(first.state, "scn_returning", "conv_price_2", T2);

    const event = second.state.activity.find((a) => a.type === "enquiry_matched");
    assert.ok(event);
    assert.equal(event?.conversationId, "conv_price");

    const run = second.state.runs.find((r) => r.conversationId === "conv_price");
    const step = run?.steps.find((s) => s.label === "Enquiry received");
    assert.ok(step);
    assert.match(step?.detail ?? "", /no duplicate conversation/i);
  });

  it("resolves the same thread for the returning customer", () => {
    const first = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const scenario = scenarioById("scn_returning");
    assert.ok(scenario);

    const target = resolveEnquiryTarget(first.state, scenario.customer);
    assert.equal(target.conversation?.id, "conv_price");
    assert.equal(target.customer.id, "cust_priya");
  });

  it("keeps one lead for a customer who writes twice", () => {
    const first = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(first.state, "conv_price");

    const approved = apply(first.state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });
    assert.equal(leadsForCustomer(approved, "cust_priya").length, 1);

    const second = introduceEnquiry(approved, "scn_returning", "conv_price_2", T3);
    const secondDraft = draftFor(second.state, "conv_price");

    const approvedAgain = apply(second.state, {
      type: "draft_approved",
      draftId: secondDraft.id,
      approvedBy: "Alex Retail",
      at: T4,
      leadLimit: 15,
    });

    assert.equal(leadsForCustomer(approvedAgain, "cust_priya").length, 1);
    assert.equal(
      approvedAgain.conversations.filter((c) => c.customer.id === "cust_priya").length,
      1
    );
  });
});

describe("M9.2 — duplicate actions are refused", () => {
  it("never approves the same draft twice", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const approved = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    const twice = apply(approved, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T3,
      leadLimit: 15,
    });

    assert.equal(twice.approvals.length, 1);
    assert.equal(outboundCount(twice, "conv_price"), 1);
  });

  it("never records a second reply for an enquiry that is already answered", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const approved = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    const regenerated = apply(approved, {
      type: "draft_generated",
      conversationId: "conv_price",
      output: generateDeterministicReply({
        message: "Any update on the dress?",
        business: approved.business,
        profile: approved.profile,
        products: approved.products,
        policies: approved.policies,
        services: approved.services,
        conversation: approved.conversations.find((c) => c.id === "conv_price"),
      }),
      at: T3,
    });

    const secondDraft = draftFor(regenerated, "conv_price");
    const blocked = apply(regenerated, {
      type: "draft_approved",
      draftId: secondDraft.id,
      approvedBy: "Alex Retail",
      at: T4,
      leadLimit: 15,
    });

    assert.equal(outboundCount(blocked, "conv_price"), 1);
    assert.equal(blocked.approvals.length, 1);
    // The new draft is left unapproved — nothing was recorded twice.
    assert.notEqual(blocked.drafts.find((d) => d.id === secondDraft.id)?.status, "sent");
    assert.equal(blocked.conversations.find((c) => c.id === "conv_price")?.needsReply, true);
  });

  it("never records the same manual reply twice", () => {
    const state = createSeedWorkspace();
    const body = "Hi Neha! Size M is available.";

    const first = apply(state, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body,
      at: T1,
      leadLimit: 15,
    });
    const second = apply(first, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body,
      at: T2,
      leadLimit: 15,
    });

    assert.equal(outboundCount(second, "conv_neha"), 1);
    assert.equal(hasIdenticalReply(second, "conv_neha", body), true);
  });

  it("refuses to act on a record that belongs to another business", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const foreign = {
      ...state,
      drafts: state.drafts.map((d) =>
        d.id === draft.id ? { ...d, businessId: "biz_other_business" } : d
      ),
    };

    const next = apply(foreign, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    assert.equal(next.approvals.length, 0);
    assert.equal(outboundCount(next, "conv_price"), 0);
  });

  it("refuses a manual reply on a conversation of another business", () => {
    const state = createSeedWorkspace();
    const foreign = {
      ...state,
      conversations: state.conversations.map((c) =>
        c.id === "conv_neha" ? { ...c, businessId: "biz_other_business" } : c
      ),
    };

    const next = apply(foreign, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body: "Hello",
      at: T1,
      leadLimit: 15,
    });

    assert.equal(outboundCount(next, "conv_neha"), 0);
  });
});

describe("M9.2 — leads carry the attribution", () => {
  it("creates a lead with the customer, product and value", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const next = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    const lead = leadForConversation(next, "conv_price");
    assert.ok(lead);
    assert.equal(lead.customerId, "cust_priya");
    assert.equal(lead.customerName, "Priya Sharma");
    assert.equal(lead.source, "instagram");
    assert.equal(lead.interestedProductId, "prod_floral");
    assert.equal(lead.potentialValueInr, 1499);
    assert.equal(lead.status, "CONTACTED");
    assert.equal(lead.owner, "Alex Retail");
  });

  it("keeps the touchpoint the enquiry came from on the lead", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const next = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    const lead = leadForConversation(next, "conv_price");
    assert.ok(lead?.attribution);
    assert.equal(lead.attribution.kind, "product");
    assert.equal(lead.attribution.refId, "prod_floral");
    assert.equal(lead.attribution.label, "Summer Floral Dress");
  });

  it("keeps a service enquiry on the service", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_bulk", "conv_bulk");
    const draft = draftFor(state, "conv_bulk");

    const next = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    const lead = leadForConversation(next, "conv_bulk");
    assert.ok(lead);
    assert.equal(lead.serviceId, "svc_bulk");
    assert.equal(lead.attribution?.kind, "service");
  });

  it("carries the campaign attribution through to the lead", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_discount", "conv_disc");
    const draft = draftFor(state, "conv_disc");

    const next = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    const lead = leadForConversation(next, "conv_disc");
    assert.equal(lead?.attribution?.kind, "campaign");
    assert.equal(lead?.attribution?.refId, "cmp_festive_drop");
  });

  it("updates the existing lead instead of creating a second one", () => {
    const state = createSeedWorkspace();
    const next = apply(state, {
      type: "manual_reply",
      conversationId: "conv_rohit",
      body: "Hi Rohit! Your order ships tomorrow.",
      at: T1,
      leadLimit: 15,
    });

    const lead = leadForConversation(next, "conv_rohit");
    assert.ok(lead);
    assert.equal(lead.id, "lead_rohit");
    assert.equal(next.leads.length, state.leads.length);
    assert.equal(lead.status, "CONTACTED");
  });
});

describe("M9.2 — plan limits", () => {
  it("keeps the canonical plan ladder", () => {
    assert.equal(planFor("free").limits.aiDraftsPerDay, 3);
    assert.equal(planFor("pro").limits.aiDraftsPerDay, 25);
    assert.equal(planFor("free").limits.activeLeads, 15);
  });

  it("records the reply but blocks the lead when the lead limit is reached", () => {
    const state = createSeedWorkspace();
    const next = apply(state, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body: "Hi Neha! Size M is available.",
      at: T1,
      leadLimit: 0,
    });

    assert.equal(next.leads.length, state.leads.length);
    const event = next.activity.find((a) => a.type === "quota_blocked");
    assert.ok(event);
    assert.match(event.detail ?? "", /recorded in BizConnect only/i);
    assert.doesNotMatch(event.detail ?? "", /reply was sent/i);
  });

  it("does not claim a delivery when the quota blocked the lead", () => {
    const state = createSeedWorkspace();
    const next = apply(state, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body: "Hi Neha! Size M is available.",
      at: T1,
      leadLimit: 0,
    });

    const outbound = next.messages.find(
      (m) => m.conversationId === "conv_neha" && m.direction === "outbound"
    );
    assert.equal(outbound?.simulated, false);
  });
});

describe("M9.2 — persistence", () => {
  it("keeps the attribution, services and campaigns through a save and load", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const restored = migrateWorkspace(JSON.parse(JSON.stringify(state)));

    assert.ok(restored);
    assert.equal(restored.services.length, state.services.length);
    assert.equal(restored.campaigns.length, state.campaigns.length);
    assert.equal(
      restored.conversations.find((c) => c.id === "conv_price")?.attribution?.refId,
      "prod_floral"
    );
    assert.equal(restored.drafts.length, state.drafts.length);
  });

  it("fills the new collections for a workspace stored before M9.2", () => {
    const state = createSeedWorkspace();
    const legacy = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    delete legacy.services;
    delete legacy.campaigns;

    const restored = migrateWorkspace(legacy);
    assert.ok(restored);
    assert.ok(restored.services.length > 0);
    assert.ok(restored.campaigns.length > 0);
  });

  it("refuses data written by a newer version", () => {
    const state = createSeedWorkspace();
    assert.equal(migrateWorkspace({ ...state, version: state.version + 1 }), null);
    assert.equal(parseWorkspace("not json"), null);
  });
});

describe("M9.2 — internal-only wording", () => {
  it("keeps the SIMULATED badge on the inbound channel only", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const next = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    const inbound = next.messages.filter((m) => m.direction === "inbound");
    assert.ok(inbound.length > 0);
    assert.ok(inbound.every((m) => m.simulated === true));
    assert.ok(inbound.every((m) => Boolean(m.platform)));

    const outbound = next.messages.filter((m) => m.direction === "outbound");
    assert.ok(outbound.length > 0);
    assert.ok(outbound.every((m) => m.simulated === false));

    const replyEvent = next.activity.find(
      (a) => a.type === "reply_sent" && a.conversationId === "conv_price"
    );
    assert.equal(replyEvent?.title, "Reply recorded (internal only)");
    assert.equal(replyEvent?.detail, replyRecordedNote("instagram"));

    const approvalEvent = next.activity.find(
      (a) => a.type === "draft_approved" && a.conversationId === "conv_price"
    );
    assert.match(approvalEvent?.detail ?? "", /Recorded in BizConnect only · not sent to Instagram\./);
  });

  it("never says a reply was sent", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = draftFor(state, "conv_price");

    const next = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: T2,
      leadLimit: 15,
    });

    const texts = next.activity.map((event) => `${event.title} ${event.detail ?? ""}`);
    assert.ok(!texts.some((text) => /reply sent/i.test(text)));
    assert.ok(!texts.some((text) => /successfully sent|message sent to/i.test(text)));
  });

  it("keeps the recorded label on the approved draft", () => {
    assert.equal(DRAFT_STATUS_LABELS.sent, "Recorded (internal only)");
    assert.equal(SIMULATED_LABEL, "SIMULATED");
    assert.equal(ATTRIBUTION_KIND_LABELS.community_post, "Community post");
  });

  it("counts the customer's history across the workspace", () => {
    const state = createSeedWorkspace();
    const customer = state.conversations[0].customer;
    const history = customerHistory(state, customer);
    assert.equal(history.conversations, 1);
    assert.equal(history.enquiries, 1);
    assert.equal(history.returning, false);

    const next = apply(state, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body: "Hi Neha! Size M is available.",
      at: T1,
      leadLimit: 15,
    });
    const after = customerHistory(next, customer);
    assert.equal(after.leads, 1);
    assert.equal(after.returning, true);
  });

  it("knows when a reply is already on file", () => {
    const state = createSeedWorkspace();
    assert.equal(hasRecordedReply(state, "conv_neha"), false);
    assert.equal(hasRecordedReply(state, "conv_rohit"), true);
  });
});
