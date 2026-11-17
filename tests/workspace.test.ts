/**
 * Focused tests for the Business Inbox workspace domain.
 *
 * The reducer was designed to be pure and unit-testable with `node --test`,
 * so these tests run on the Node test runner — no test framework dependency
 * is added to the project.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  DRAFT_STATUS_LABELS,
  SIMULATED_LABEL,
  replyRecordedNote,
} from "../src/lib/domain/types";
import { createSeedWorkspace } from "../src/lib/domain/seed";
import { createIdFactory } from "../src/lib/domain/ids";
import { reduceWorkspace, type WorkspaceAction } from "../src/lib/workspace/reducer";
import { ENQUIRY_SCENARIOS } from "../src/lib/workspace/scenarios";
import {
  filterConversations,
  inboxCounts,
  lastMessageFor,
  latestDraftForConversation,
  leadForConversation,
  messagesForConversation,
  runForConversation,
  activityForEntity,
} from "../src/lib/workspace/selectors";
import { migrateWorkspace, parseWorkspace } from "../src/lib/workspace/storage";
import { planFor, migrateTier } from "../src/lib/billing/plans";
import { generateDeterministicReply } from "../src/lib/ai/replyEngine";

const id = createIdFactory("test");
const AT = "2026-11-15T10:00:00.000Z";

function apply(
  state: ReturnType<typeof createSeedWorkspace>,
  action: WorkspaceAction
): ReturnType<typeof createSeedWorkspace> {
  return reduceWorkspace(state, action, { id });
}

function introduceEnquiry(
  state: ReturnType<typeof createSeedWorkspace>,
  scenarioId: string,
  conversationId: string
) {
  const scenario = ENQUIRY_SCENARIOS.find((s) => s.id === scenarioId);
  assert.ok(scenario, "scenario must exist");
  let next = apply(state, {
    type: "enquiry_received",
    scenario,
    conversationId,
    at: AT,
  });

  const conversation = next.conversations.find((c) => c.id === conversationId);
  assert.ok(conversation);

  const output = generateDeterministicReply({
    message: scenario.message,
    business: next.business,
    profile: next.profile,
    products: next.products,
    policies: next.policies,
    conversation,
  });

  next = apply(next, {
    type: "draft_generated",
    conversationId,
    output,
    at: AT,
  });

  return { state: next, output };
}

describe("inbox wording (Milestone 8.1)", () => {
  it("keeps the SIMULATED badge on the unconnected inbound channel", () => {
    const state = createSeedWorkspace();
    const conversation = state.conversations[0];
    assert.equal(conversation.label, SIMULATED_LABEL);
    assert.equal(SIMULATED_LABEL, "SIMULATED");
  });

  it("describes a reply as recorded in BizConnect only, never sent", () => {
    assert.equal(
      replyRecordedNote("instagram"),
      "Recorded in BizConnect only · not sent to Instagram."
    );
    assert.match(replyRecordedNote("whatsapp"), /not sent to WhatsApp/);
  });

  it("labels the approved draft status as an internal record", () => {
    assert.equal(DRAFT_STATUS_LABELS.sent, "Recorded (internal only)");
  });
});

describe("reducer: enquiry and AI draft", () => {
  it("records an inbound enquiry on a simulated channel", () => {
    const state = createSeedWorkspace();
    const next = apply(state, {
      type: "enquiry_received",
      scenario: ENQUIRY_SCENARIOS[0],
      conversationId: "conv_new",
      at: AT,
    });

    const conversation = next.conversations.find((c) => c.id === "conv_new");
    assert.ok(conversation);
    assert.equal(conversation.label, SIMULATED_LABEL);
    assert.equal(conversation.needsReply, true);
    assert.equal(conversation.unread, 1);

    const inbound = next.messages.filter(
      (m) => m.conversationId === "conv_new" && m.direction === "inbound"
    );
    assert.equal(inbound.length, 1);
    assert.equal(inbound[0].simulated, true);

    const event = next.activity.find(
      (a) => a.type === "enquiry_received" && a.conversationId === "conv_new"
    );
    assert.ok(event?.detail?.includes(SIMULATED_LABEL));
  });

  it("generates a grounded draft that waits for the owner", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = latestDraftForConversation(state, "conv_price");
    assert.ok(draft);
    assert.equal(draft.status, "pending_approval");
    assert.equal(draft.requiresOwnerConfirmation, false);
    assert.ok(draft.sources.length > 0);
    assert.ok(draft.body.length > 0);
  });

  it("escalates a sensitive enquiry instead of answering it", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_damaged", "conv_damaged");
    const draft = latestDraftForConversation(state, "conv_damaged");
    assert.ok(draft);
    assert.equal(draft.status, "escalated");
    assert.equal(draft.requiresOwnerConfirmation, true);
    assert.ok(draft.escalatedReason);
  });
});

describe("reducer: approval records internally", () => {
  it("records the approved reply in BizConnect and never marks it simulated", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = latestDraftForConversation(state, "conv_price");
    assert.ok(draft);

    const next = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: AT,
      leadLimit: 15,
    });

    const outbound = next.messages.filter(
      (m) => m.conversationId === "conv_price" && m.direction === "outbound"
    );
    assert.equal(outbound.length, 1);
    assert.equal(outbound[0].simulated, false);

    const replyEvent = next.activity.find(
      (a) => a.type === "reply_sent" && a.conversationId === "conv_price"
    );
    assert.ok(replyEvent);
    assert.equal(replyEvent.title, "Reply recorded (internal only)");
    assert.match(replyEvent.detail ?? "", /Recorded in BizConnect only/);

    const approvalEvent = next.activity.find(
      (a) => a.type === "draft_approved" && a.conversationId === "conv_price"
    );
    assert.match(approvalEvent?.detail ?? "", /not sent to Instagram/);

    const run = runForConversation(next, "conv_price");
    assert.ok(run);
    const step = run.steps.find((s) => s.label.includes("approved"));
    assert.ok(step);
    assert.equal(step.label, "Reply approved & recorded");

    const approved = next.drafts.find((d) => d.id === draft.id);
    assert.equal(approved?.status, "sent");
    assert.equal(next.approvals.length, 1);
  });

  it("creates an attributed lead on approval", () => {
    const { state } = introduceEnquiry(createSeedWorkspace(), "scn_price", "conv_price");
    const draft = latestDraftForConversation(state, "conv_price");
    assert.ok(draft);

    const next = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at: AT,
      leadLimit: 15,
    });

    const lead = leadForConversation(next, "conv_price");
    assert.ok(lead);
    assert.equal(lead.source, "instagram");
    assert.equal(lead.status, "CONTACTED");
    assert.ok((lead.potentialValueInr ?? 0) > 0);

    const conversation = next.conversations.find((c) => c.id === "conv_price");
    assert.equal(conversation?.needsReply, false);
    assert.equal(conversation?.leadId, lead.id);
  });

  it("records a manual reply internally with the corrected wording", () => {
    const state = createSeedWorkspace();
    const next = apply(state, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body: "Manual answer",
      at: AT,
      leadLimit: 15,
    });

    const event = next.activity.find((a) => a.type === "manual_reply_sent");
    assert.ok(event);
    assert.equal(event.title, "Manual reply recorded (internal only)");
    assert.match(event.detail ?? "", /Recorded in BizConnect only/);
    assert.match(event.detail ?? "", /written by the owner/i);

    const outbound = next.messages.find(
      (m) => m.conversationId === "conv_neha" && m.direction === "outbound" && m.body === "Manual answer"
    );
    assert.ok(outbound);
    assert.equal(outbound.simulated, false);
  });

  it("never claims a reply was sent when the lead limit blocks a lead", () => {
    const state = createSeedWorkspace();
    const next = apply(state, {
      type: "manual_reply",
      conversationId: "conv_neha",
      body: "Manual answer",
      at: AT,
      leadLimit: 0,
    });

    const event = next.activity.find((a) => a.type === "quota_blocked");
    assert.ok(event);
    assert.match(event.detail ?? "", /recorded in BizConnect only/i);
    assert.doesNotMatch(event.detail ?? "", /reply was sent/i);
  });
});

describe("selectors", () => {
  it("filters by inbox filter and free-text query", () => {
    const state = createSeedWorkspace();

    const all = filterConversations(state, "all", "");
    assert.equal(all.length, state.conversations.length);

    const escalated = filterConversations(state, "escalated", "");
    assert.ok(escalated.every((c) => c.escalated));

    const searched = filterConversations(state, "all", "neha");
    assert.ok(searched.length > 0);
    assert.ok(searched.every((c) => c.customer.name.toLowerCase().includes("neha")));
  });

  it("counts the inbox for every filter", () => {
    const state = createSeedWorkspace();
    const counts = inboxCounts(state);
    assert.equal(counts.all, state.conversations.length);
    assert.equal(counts.escalated, state.conversations.filter((c) => c.escalated).length);
    assert.equal(counts.leads, state.conversations.filter((c) => Boolean(c.leadId)).length);
  });

  it("orders messages oldest first and finds the last one", () => {
    const state = createSeedWorkspace();
    const messages = messagesForConversation(state, "conv_rohit");
    assert.equal(messages.length, 2);
    assert.ok(messages[0].at <= messages[1].at);
    assert.equal(lastMessageFor(state, "conv_rohit")?.id, messages[1].id);
  });

  it("returns the activity of a single conversation", () => {
    const state = createSeedWorkspace();
    const events = activityForEntity(state, { conversationId: "conv_aarti" });
    assert.ok(events.length > 0);
    assert.ok(events.every((e) => e.conversationId === "conv_aarti"));
  });
});

describe("storage and migrations", () => {
  it("round-trips a stored workspace through migration", () => {
    const state = createSeedWorkspace();
    const restored = migrateWorkspace(JSON.parse(JSON.stringify(state)));
    assert.ok(restored);
    assert.equal(restored.conversations.length, state.conversations.length);
    assert.equal(restored.leads.length, state.leads.length);
    assert.equal(restored.version, state.version);
  });

  it("refuses data written by a newer version instead of corrupting it", () => {
    const state = createSeedWorkspace();
    const future = { ...state, version: state.version + 1 };
    assert.equal(migrateWorkspace(future), null);
  });

  it("survives malformed storage", () => {
    assert.equal(parseWorkspace("not json"), null);
    assert.equal(parseWorkspace(null), null);
  });
});

describe("plan limits", () => {
  it("keeps one canonical ladder and forwards the legacy tier", () => {
    assert.equal(migrateTier("plus"), "pro");
    assert.equal(migrateTier("premium"), "premium");
    assert.equal(migrateTier("free"), "free");
    assert.equal(migrateTier("unknown"), "free");
    assert.equal(planFor("free").limits.aiDraftsPerDay, 3);
  });
});
