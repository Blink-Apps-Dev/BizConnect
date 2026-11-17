/**
 * Milestone 9.3 — customer, lead and activity centre.
 *
 * Covers the lead pipeline (stages, search, notes), the canonical customer
 * profile, the activity centre (ordering, grouping, isolation), the
 * notifications derived from real workspace events (dedupe, read state,
 * persistence) and the storage migration that carries them.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  LEAD_STAGES,
  LEAD_STATUS_LABELS,
  type ActivityEvent,
  type WorkspaceState,
} from "../src/lib/domain/types";
import { createSeedWorkspace, WORKSPACE_VERSION } from "../src/lib/domain/seed";
import { createIdFactory } from "../src/lib/domain/ids";
import { reduceWorkspace, type WorkspaceAction } from "../src/lib/workspace/reducer";
import { scenarioById } from "../src/lib/workspace/scenarios";
import { generateDeterministicReply } from "../src/lib/ai/replyEngine";
import {
  ACTIVITY_GROUPS,
  activityGroupCounts,
  activityGroupOf,
  activityTargets,
  activeLeadCount,
  customerById,
  customerProfile,
  filterActivity,
  filterConversations,
  filterLeads,
  inboxCounts,
  knownCustomers,
  leadFilterCounts,
  leadStageProgress,
  leadSummary,
  resolveEnquiryTarget,
  scopedActivity,
  LEAD_FILTERS,
} from "../src/lib/workspace/selectors";
import {
  isNotifiableEvent,
  notifiableEvents,
  notificationEventIds,
  unreadNotificationCount,
  workspaceNotifications,
} from "../src/lib/workspace/notifications";
import { migrateWorkspace, parseWorkspace } from "../src/lib/workspace/storage";

const id = createIdFactory("m93");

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

function apply(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  return reduceWorkspace(state, action, { id });
}

/** Enquiry → grounded draft, the way the store performs it. */
function introduceEnquiry(
  state: WorkspaceState,
  scenarioId: string,
  conversationId: string,
  at: string
): { state: WorkspaceState; conversationId: string } {
  const scenario = scenarioById(scenarioId);
  assert.ok(scenario, "scenario must exist");

  let next = apply(state, { type: "enquiry_received", scenario, conversationId, at });
  const conversation = next.conversations.find((c) => c.id === conversationId);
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

  next = apply(next, { type: "draft_generated", conversationId, output, at });
  return { state: next, conversationId };
}

function withForeignLead(state: WorkspaceState): WorkspaceState {
  return {
    ...state,
    leads: [
      ...state.leads,
      {
        ...state.leads[0],
        id: "lead_other_biz",
        businessId: "biz_other_shop",
        conversationId: "conv_other_biz",
        customerId: "cust_other_biz",
        customerName: "Someone Else",
      },
    ],
  };
}

function withForeignEvent(state: WorkspaceState): WorkspaceState {
  const foreign: ActivityEvent = {
    id: "act_other_biz",
    businessId: "biz_other_shop",
    at: localIso(0, 13),
    type: "enquiry_received",
    title: "New enquiry received",
    detail: "Another business's event.",
    actor: "customer",
  };
  return { ...state, activity: [...state.activity, foreign] };
}

function withForeignConversation(state: WorkspaceState): WorkspaceState {
  const base = state.conversations[0];
  return {
    ...state,
    conversations: [
      ...state.conversations,
      {
        ...base,
        id: "conv_other_biz",
        businessId: "biz_other_shop",
        customer: {
          ...base.customer,
          id: "cust_other_biz",
          name: "Someone Else",
          handle: "@someone_else",
        },
      },
    ],
  };
}

function withForeignActiveLeads(state: WorkspaceState, count: number): WorkspaceState {
  const base = state.leads[0];
  const extra = Array.from({ length: count }, (_, i) => ({
    ...base,
    id: `lead_foreign_${i}`,
    businessId: "biz_other_shop",
    conversationId: "conv_other_biz",
    customerId: `cust_foreign_${i}`,
    customerName: `Foreign Contact ${i}`,
    status: "CONTACTED" as const,
  }));
  return { ...state, leads: [...state.leads, ...extra] };
}

describe("M9.3 — lead pipeline stages", () => {
  it("labels WON as the Converted stage and keeps the stored key", () => {
    assert.equal(LEAD_STATUS_LABELS.WON, "Converted");
    assert.deepEqual(LEAD_STAGES, ["NEW", "CONTACTED", "QUALIFIED", "WON", "LOST"]);
    assert.equal(leadStageProgress("NEW"), 0);
    assert.ok(leadStageProgress("WON") > leadStageProgress("CONTACTED"));
  });

  it("filters by stage, by active set and by free text", () => {
    const state = createSeedWorkspace();

    assert.equal(
      filterLeads(state, "WON", "")
        .map((lead) => lead.id)
        .join(","),
      "lead_aarti"
    );
    assert.equal(filterLeads(state, "LOST", "").length, 0);
    assert.equal(
      filterLeads(state, "active", "").length,
      state.leads.filter((l) => l.status !== "WON" && l.status !== "LOST").length
    );
    assert.equal(filterLeads(state, "all", "sneha").length, 1);
    // Notes are searchable too — the follow-up text is the useful handle.
    assert.equal(filterLeads(state, "all", "upi").length, 1);
  });

  it("counts every pipeline filter without double counting", () => {
    const state = createSeedWorkspace();
    const counts = leadFilterCounts(state);

    assert.equal(counts.all, state.leads.length);
    assert.equal(
      LEAD_STAGES.reduce((sum, stage) => sum + counts[stage], 0),
      counts.all
    );
    assert.equal(LEAD_FILTERS.length, 7);
  });

  it("moves a stage with the customer-facing label in the activity text", () => {
    const state = createSeedWorkspace();
    const at = localIso(0, 14);

    const next = apply(state, { type: "lead_status", leadId: "lead_rohit", status: "QUALIFIED", at });
    const lead = next.leads.find((l) => l.id === "lead_rohit");
    assert.equal(lead?.status, "QUALIFIED");

    const event = next.activity[next.activity.length - 1];
    assert.equal(event.type, "lead_status_changed");
    assert.equal(event.title, "Lead moved to Qualified");
    assert.match(event.detail ?? "", /Contacted → Qualified/);

    const won = apply(next, { type: "lead_status", leadId: "lead_rohit", status: "WON", at });
    assert.equal(
      won.activity[won.activity.length - 1].title,
      "Lead moved to Converted"
    );
  });

  it("refuses the same stage twice, a missing lead and a foreign lead", () => {
    const state = createSeedWorkspace();
    const at = localIso(0, 14);

    assert.equal(
      apply(state, { type: "lead_status", leadId: "lead_sneha", status: "QUALIFIED", at }),
      state
    );
    assert.equal(
      apply(state, { type: "lead_status", leadId: "lead_missing", status: "WON", at }),
      state
    );

    const foreign = withForeignLead(state);
    assert.equal(
      apply(foreign, { type: "lead_status", leadId: "lead_other_biz", status: "LOST", at }),
      foreign
    );
  });

  it("adds follow-up notes, refreshes the interaction stamp and refuses blanks", () => {
    const state = createSeedWorkspace();
    const at = localIso(0, 15);

    const next = apply(state, { type: "lead_note", leadId: "lead_sneha", body: "  Call after the drop  ", author: "Alex Retail", at });
    const lead = next.leads.find((l) => l.id === "lead_sneha");
    assert.equal(lead?.notes[lead.notes.length - 1].body, "Call after the drop");
    assert.equal(lead?.lastInteractionAt, at);

    const event = next.activity[next.activity.length - 1];
    assert.equal(event.type, "lead_note_added");
    assert.equal(event.title, "Follow-up note added");

    assert.equal(
      apply(next, { type: "lead_note", leadId: "lead_sneha", body: "   ", author: "Alex", at }),
      next
    );
    assert.equal(
      apply(next, { type: "lead_note", leadId: "lead_other", body: "x", author: "Alex", at }),
      next
    );
  });
});

describe("M9.3 — customer profiles", () => {
  it("aggregates threads, enquiries, replies, leads and touchpoints", () => {
    const state = createSeedWorkspace();
    const neha = customerById(state, "cust_neha");
    assert.ok(neha);

    const profile = customerProfile(state, neha);
    assert.equal(profile.conversations.length, 1);
    assert.equal(profile.history.enquiries, 1);
    assert.equal(profile.replies.length, 0);
    assert.equal(profile.leads.length, 0);
    assert.equal(profile.touches[0]?.attribution.kind, "community_post");
    assert.equal(profile.history.returning, false);

    const rohit = customerById(state, "cust_rohit");
    assert.ok(rohit);
    const rohitProfile = customerProfile(state, rohit);
    assert.equal(rohitProfile.replies.length, 1);
    assert.equal(rohitProfile.leads.length, 1);
    assert.equal(rohitProfile.history.returning, true);
  });

  it("resolves a customer by handle even when the id differs", () => {
    const state = createSeedWorkspace();
    const scenario = scenarioById("scn_sizes");
    assert.ok(scenario);

    // Same handle as the seeded Neha thread, different id: one profile only.
    const sameHandle = { ...scenario.customer, id: "cust_neha_alt", handle: "@neha.gupta" };
    const next = apply(state, {
      type: "enquiry_received",
      scenario: { ...scenario, customer: sameHandle },
      conversationId: "conv_neha_alt",
      at: localIso(0, 16),
    });

    const customers = knownCustomers(next);
    assert.equal(customers.filter((c) => c.handle === "@neha.gupta").length, 1);
    // The enquiry joined the open thread instead of forking a second one.
    assert.equal(
      next.conversations.filter((c) => c.customer.handle === "@neha.gupta").length,
      1
    );
  });

  it("lists each touchpoint once per customer", () => {
    const state = createSeedWorkspace();
    const first = state.conversations.find((c) => c.id === "conv_sneha");
    assert.ok(first);

    const duplicated: WorkspaceState = {
      ...state,
      conversations: [
        ...state.conversations,
        { ...first, id: "conv_sneha_2", createdAt: localIso(1, 9) },
      ],
    };
    const customer = customerById(duplicated, "cust_sneha");
    assert.ok(customer);

    const profile = customerProfile(duplicated, customer);
    assert.equal(profile.conversations.length, 2);
    assert.equal(profile.touches.length, 1);
  });

  it("returns nothing for an unknown customer id", () => {
    const state = createSeedWorkspace();
    assert.equal(customerById(state, "cust_nobody"), null);
  });
});

describe("M9.3 — activity centre", () => {
  it("keeps the timeline in the order things happened, newest first", () => {
    const state = createSeedWorkspace();
    const rows = scopedActivity(state);

    for (let i = 1; i < rows.length; i += 1) {
      assert.ok(rows[i - 1].at >= rows[i].at, "events must be newest first");
    }
  });

  it("groups events and counts them without dropping any", () => {
    const state = createSeedWorkspace();
    const counts = activityGroupCounts(state);
    assert.equal(counts.all, scopedActivity(state).length);

    const sum = ACTIVITY_GROUPS.filter((g) => g.id !== "all").reduce(
      (total, group) => total + counts[group.id],
      0
    );
    assert.equal(sum, counts.all);

    assert.equal(activityGroupOf("lead_status_changed"), "leads");
    assert.equal(activityGroupOf("reply_sent"), "replies");
    assert.equal(activityGroupOf("quota_blocked"), "limits");
    assert.equal(filterActivity(state, "leads", "").length, counts.leads);
    assert.ok(filterActivity(state, "all", "delivery").length > 0);
  });

  it("resolves each event to the record the owner can open", () => {
    const state = createSeedWorkspace();
    const note = scopedActivity(state).find((e) => e.type === "lead_note_added");
    assert.ok(note);

    const targets = activityTargets(state, note);
    assert.equal(targets.leadId, "lead_rohit");
    assert.equal(targets.conversationId, "conv_rohit");
    assert.equal(targets.customerId, "cust_rohit");
  });

  it("hides another business's events from the timeline", () => {
    const state = withForeignEvent(createSeedWorkspace());
    assert.equal(scopedActivity(state).length, state.activity.length - 1);
    assert.equal(
      filterActivity(state, "all", "").some((event) => event.id === "act_other_biz"),
      false
    );
  });
});

describe("M9.3 — notifications derived from events", () => {
  it("produces exactly one notification per notifiable event", () => {
    const state = createSeedWorkspace();
    const rows = workspaceNotifications(state);
    const expected = state.activity.filter((e) => e.businessId === state.business.id && isNotifiableEvent(e));

    assert.equal(rows.length, expected.length);
    assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
    assert.equal(notificationEventIds(state).length, expected.length);
  });

  it("never duplicates an event that appears twice in the log", () => {
    const state = createSeedWorkspace();
    const original = state.activity[0];
    const duplicated: WorkspaceState = { ...state, activity: [...state.activity, original] };

    assert.equal(notifiableEvents(duplicated).length, notifiableEvents(state).length);
    assert.equal(
      workspaceNotifications(duplicated).filter((row) => row.id === original.id).length,
      1
    );
  });

  it("skips working noise such as draft edits and resets", () => {
    const state = createSeedWorkspace();
    const withNoise: WorkspaceState = {
      ...state,
      activity: [
        ...state.activity,
        {
          id: "act_noise",
          businessId: state.business.id,
          at: localIso(0, 17),
          type: "draft_edited",
          title: "Draft edited",
          actor: "owner",
        },
      ],
    };

    assert.equal(isNotifiableEvent(withNoise.activity[withNoise.activity.length - 1]), false);
    assert.equal(
      workspaceNotifications(withNoise).some((row) => row.id === "act_noise"),
      false
    );
  });

  it("opens with the recent events unread and the older ones already read", () => {
    const state = createSeedWorkspace();
    const rows = workspaceNotifications(state);
    const unread = rows.filter((row) => row.unread);
    const read = rows.filter((row) => !row.unread);

    assert.ok(unread.length > 0, "the bell must not start empty");
    assert.ok(read.length > 0, "the backlog starts partly read");
    assert.equal(unreadNotificationCount(state), unread.length);

    // Every unread event is newer than every read one: the mark follows time.
    const newestRead = read.reduce((max, row) => (row.at > max ? row.at : max), "");
    for (const row of unread) assert.ok(row.at > newestRead);
  });

  it("marks one notification read and never writes the mark twice", () => {
    const state = createSeedWorkspace();
    const target = workspaceNotifications(state).find((row) => row.unread);
    assert.ok(target);

    const at = localIso(0, 18);
    const next = apply(state, { type: "notification_read", notificationId: target.id, at });
    assert.equal(unreadNotificationCount(next), unreadNotificationCount(state) - 1);
    assert.equal(next.notifications.filter((mark) => mark.id === target.id).length, 1);

    assert.equal(
      apply(next, { type: "notification_read", notificationId: target.id, at }),
      next
    );
  });

  it("ignores a read for an unknown id, a non-event or another business", () => {
    const state = createSeedWorkspace();
    const at = localIso(0, 18);

    assert.equal(
      apply(state, { type: "notification_read", notificationId: "act_nobody", at }),
      state
    );
    const noiseId = state.activity.find((e) => !isNotifiableEvent(e))?.id;
    if (noiseId) {
      assert.equal(
        apply(state, { type: "notification_read", notificationId: noiseId, at }),
        state
      );
    }

    const foreign = withForeignEvent(state);
    assert.equal(
      apply(foreign, { type: "notification_read", notificationId: "act_other_biz", at }),
      foreign
    );
    assert.equal(
      workspaceNotifications(foreign).some((row) => row.id === "act_other_biz"),
      false
    );
  });

  it("reads the whole set at once and stops when there is nothing left", () => {
    const state = createSeedWorkspace();
    const at = localIso(0, 19);

    const next = apply(state, { type: "notifications_read_all", at });
    assert.equal(unreadNotificationCount(next), 0);
    assert.ok(next.notifications.length >= notificationEventIds(state).length);

    assert.equal(apply(next, { type: "notifications_read_all", at }), next);
    // Reading everything must not touch the event log or the leads.
    assert.equal(next.activity.length, state.activity.length);
    assert.equal(next.leads.length, state.leads.length);
  });

  it("links a notification to the record it came from", () => {
    const state = createSeedWorkspace();
    const leadNote = workspaceNotifications(state).find((row) => row.type === "lead_note_added");
    assert.ok(leadNote);
    assert.equal(leadNote.leadId, "lead_rohit");
    assert.equal(leadNote.conversationId, "conv_rohit");
    assert.equal(leadNote.customerId, "cust_rohit");
  });

  it("follows the real flow: enquiry, approval and lead each raise one mark", () => {
    let state = createSeedWorkspace();
    const before = workspaceNotifications(state);
    const at = localIso(1, 9);

    const introduced = introduceEnquiry(state, "scn_price", "conv_crm", at);
    state = introduced.state;
    const draft = state.drafts[state.drafts.length - 1];
    state = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at,
      leadLimit: 15,
    });

    const after = workspaceNotifications(state);
    const fresh = after.filter((row) => !before.some((old) => old.id === row.id));
    const freshTypes = fresh.map((row) => row.type).sort();

    // One mark per real event: the enquiry, the approval, the recorded reply
    // and the lead it produced.
    assert.deepEqual(freshTypes, [
      "draft_approved",
      "enquiry_received",
      "lead_created",
      "reply_sent",
    ]);
    assert.equal(new Set(fresh.map((row) => row.id)).size, fresh.length);
    assert.ok(fresh.every((row) => row.unread), "new marks start unread");
    assert.equal(after.length - before.length, 4);
  });

  it("never claims a reply left BizConnect", () => {
    const state = createSeedWorkspace();
    for (const row of workspaceNotifications(state)) {
      const text = `${row.title} ${row.detail ?? ""}`;
      if (text.includes("sent to")) {
        assert.match(text, /not sent to/);
      }
      assert.doesNotMatch(text, /Message sent|Delivered|Sent on WhatsApp/);
    }
  });
});

describe("M9.3 — persistence and migration", () => {
  it("keeps read marks through a storage round trip", () => {
    const state = apply(createSeedWorkspace(), {
      type: "notifications_read_all",
      at: localIso(0, 20),
    });

    const restored = migrateWorkspace(JSON.parse(JSON.stringify(state)));
    assert.ok(restored);
    assert.deepEqual(
      restored.notifications.map((mark) => mark.id).sort(),
      state.notifications.map((mark) => mark.id).sort()
    );
    assert.equal(unreadNotificationCount(restored), 0);
    assert.equal(restored.version, WORKSPACE_VERSION);
  });

  it("adds the notification marks to a v1 payload without losing its events", () => {
    const v1 = JSON.parse(JSON.stringify(createSeedWorkspace()));
    delete v1.notifications;
    v1.version = 1;

    const migrated = migrateWorkspace(v1);
    assert.ok(migrated);
    assert.equal(migrated.activity.length, v1.activity.length);
    assert.equal(migrated.leads.length, v1.leads.length);
    assert.ok(Array.isArray(migrated.notifications));
    assert.equal(migrated.version, WORKSPACE_VERSION);

    // Marks that do not match this payload's events simply leave it unread.
    const marks = new Set(migrated.notifications.map((mark) => mark.id));
    for (const event of migrated.activity) {
      if (!marks.has(event.id)) assert.equal(unreadNotificationCount(migrated) > 0, true);
    }
  });

  it("refuses a newer version and malformed storage", () => {
    const future = JSON.parse(JSON.stringify(createSeedWorkspace()));
    future.version = WORKSPACE_VERSION + 1;
    assert.equal(migrateWorkspace(future), null);
    assert.equal(parseWorkspace("{not json"), null);
    assert.equal(parseWorkspace(null), null);
  });

  it("starts a fresh workspace with the read marks already seeded", () => {
    const state = createSeedWorkspace();
    assert.equal(state.version, WORKSPACE_VERSION);
    assert.ok(state.notifications.length > 0);
    assert.ok(
      state.notifications.every((mark) =>
        state.activity.some((event) => event.id === mark.id)
      )
    );
  });
});

describe("M9.3 — limits and isolation on the new surfaces", () => {
  it("reports a blocked lead as one notification, not several", () => {
    const state = createSeedWorkspace();
    const before = workspaceNotifications(state).length;

    const blocked = apply(state, {
      type: "quota_blocked",
      conversationId: null,
      detail: "Your Free plan holds up to 15 active leads.",
      at: localIso(0, 21),
    });

    const after = workspaceNotifications(blocked);
    assert.equal(after.length, before + 1);
    assert.equal(after[0].type, "quota_blocked");
    assert.equal(
      after.filter((row) => row.type === "quota_blocked").length,
      1
    );
  });

  it("never lists a foreign lead on the pipeline", () => {
    const state = withForeignLead(createSeedWorkspace());
    const ids = filterLeads(state, "all", "").map((lead) => lead.id);
    assert.equal(ids.includes("lead_other_biz"), false);
    assert.equal(leadFilterCounts(state).all, state.leads.length - 1);
  });

  it("counts only this business's open leads against the allowance", () => {
    const state = createSeedWorkspace();
    const ours = activeLeadCount(state);
    const inflated = withForeignActiveLeads(state, 10);

    assert.ok(ours > 0);
    assert.equal(inflated.leads.length, state.leads.length + 10);
    assert.equal(activeLeadCount(inflated), ours);
    assert.deepEqual(
      { total: leadSummary(inflated).total, pipeline: leadSummary(inflated).pipelineValue },
      { total: leadSummary(state).total, pipeline: leadSummary(state).pipelineValue }
    );
  });

  it("does not let another business's leads block this one", () => {
    let state = withForeignActiveLeads(createSeedWorkspace(), 12);
    const ours = activeLeadCount(state);
    const at = localIso(2, 10);

    const introduced = introduceEnquiry(state, "scn_price", "conv_iso_lead", at);
    state = introduced.state;
    const draft = state.drafts[state.drafts.length - 1];
    state = apply(state, {
      type: "draft_approved",
      draftId: draft.id,
      approvedBy: "Alex Retail",
      at,
      // Twelve foreign open leads would trip an unscoped guard at this limit.
      leadLimit: ours + 5,
    });

    const created = state.leads.find(
      (lead) => lead.conversationId === "conv_iso_lead" && lead.businessId === state.business.id
    );
    assert.ok(created, "the lead must be created for this business");
    assert.equal(
      state.activity.some((event) => event.title === "Lead limit reached"),
      false
    );
  });

  it("keeps another business's conversations and customers out of this workspace", () => {
    const seed = createSeedWorkspace();
    const state = withForeignConversation(seed);

    assert.equal(state.conversations.length, seed.conversations.length + 1);
    assert.equal(filterConversations(state, "all", "").length, seed.conversations.length);
    assert.equal(inboxCounts(state).all, seed.conversations.length);
    assert.equal(knownCustomers(state).length, knownCustomers(seed).length);

    const target = resolveEnquiryTarget(state, seed.conversations[0].customer);
    assert.equal(target.conversation?.businessId, seed.business.id);
    assert.notEqual(target.conversation?.id, "conv_other_biz");
  });
});
