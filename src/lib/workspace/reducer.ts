import type {
  ActivityActor,
  ActivityEvent,
  ActivityType,
  AIReplyDraft,
  Approval,
  AutomationRun,
  AutomationRunStatus,
  Business,
  BusinessPolicy,
  BusinessProfile,
  BusinessService,
  Conversation,
  EnquiryScenario,
  Lead,
  LeadStatus,
  Message,
  Product,
  WorkspaceState,
} from "../domain/types";
import {
  LEAD_STATUS_LABELS,
  PLATFORM_LABELS,
  replyRecordedNote,
  SIMULATED_LABEL,
} from "../domain/types";
import { ATTRIBUTION_KIND_LABELS } from "../domain/attribution";
import { dayKeyFromIso, truncate } from "../domain/format";
import { BUSINESS_ID } from "../domain/seed";
import {
  isNotifiableEvent,
  notificationEventIds,
} from "../workspace/notifications";
import {
  hasIdenticalReply,
  hasRecordedReply,
  resolveEnquiryTarget,
} from "../workspace/selectors";
import type { ReplyEngineOutput } from "../ai/replyEngine";

/**
 * Pure workspace reducer.
 *
 * Ids are injected (`deps.id`), timestamps arrive in the action payload and
 * nothing touches the DOM or storage here — which makes every transition
 * directly unit-testable with `node --test`.
 */

export interface ReducerDeps {
  id: () => string;
}

export type WorkspaceAction =
  | { type: "enquiry_received"; scenario: EnquiryScenario; conversationId: string; at: string }
  | { type: "draft_generated"; conversationId: string; output: ReplyEngineOutput; at: string }
  | { type: "draft_edited"; draftId: string; body: string; at: string }
  | { type: "draft_approved"; draftId: string; approvedBy: string; at: string; leadLimit: number }
  | { type: "draft_escalated"; draftId: string; reason: string; at: string }
  | { type: "draft_rejected"; draftId: string; at: string }
  | { type: "draft_failed"; conversationId: string; reason: string; at: string }
  | { type: "manual_reply"; conversationId: string; body: string; at: string; leadLimit: number }
  | { type: "lead_status"; leadId: string; status: LeadStatus; at: string }
  | { type: "lead_note"; leadId: string; body: string; author: string; at: string }
  | { type: "conversation_opened"; conversationId: string }
  | { type: "notification_read"; notificationId: string; at: string }
  | { type: "notifications_read_all"; at: string }
  | { type: "quota_blocked"; conversationId?: string | null; detail: string; at: string }
  | { type: "ai_usage_recorded"; at: string }
  | { type: "profile_synced"; patch: Partial<BusinessProfile>; at: string }
  | { type: "product_saved"; product: Product; at: string }
  | { type: "product_deleted"; productId: string; at: string }
  | { type: "service_saved"; service: BusinessService; at: string }
  | { type: "service_deleted"; serviceId: string; at: string }
  | { type: "policy_saved"; policy: BusinessPolicy; at: string }
  | { type: "policy_deleted"; policyId: string; at: string }
  | {
      type: "business_profile_saved";
      business: Business;
      profile: BusinessProfile;
      at: string;
    }
  | { type: "workspace_reset"; state: WorkspaceState };

/* ------------------------------------------------------------------ */
/* Small builders                                                      */
/* ------------------------------------------------------------------ */

interface EventExtras {
  detail?: string;
  conversationId?: string;
  draftId?: string;
  leadId?: string;
  productId?: string;
}

function makeEvent(
  deps: ReducerDeps,
  state: WorkspaceState,
  at: string,
  type: ActivityType,
  title: string,
  actor: ActivityActor,
  extras: EventExtras = {}
): ActivityEvent {
  return {
    id: deps.id(),
    businessId: state.business.id,
    at,
    type,
    title,
    actor,
    ...extras,
  };
}

function appendRunStep(
  runs: AutomationRun[],
  conversationId: string,
  at: string,
  deps: ReducerDeps,
  step: { label: string; detail?: string },
  status: AutomationRunStatus,
  finished = false
): AutomationRun[] {
  const index = [...runs]
    .map((run, i) => ({ run, i }))
    .filter((entry) => entry.run.conversationId === conversationId)
    .map((entry) => entry.i)
    .pop();

  if (index === undefined) {
    const run: AutomationRun = {
      id: deps.id(),
      businessId: runs[0]?.businessId ?? BUSINESS_ID,
      conversationId,
      status,
      startedAt: at,
      finishedAt: finished ? at : undefined,
      steps: [{ id: deps.id(), label: step.label, detail: step.detail, at, status: "done" }],
    };
    return [...runs, run];
  }

  const existing = runs[index];
  const updated: AutomationRun = {
    ...existing,
    status,
    // Reopening a run clears the finish time: the conversation is live again.
    finishedAt: finished ? at : undefined,
    steps: [
      ...existing.steps,
      { id: deps.id(), label: step.label, detail: step.detail, at, status: "done" },
    ],
  };

  return runs.map((run, i) => (i === index ? updated : run));
}

/* ------------------------------------------------------------------ */
/* Lead upsert                                                         */
/* ------------------------------------------------------------------ */

interface LeadUpsertResult {
  leads: Lead[];
  leadId: string | null;
  events: ActivityEvent[];
}

function upsertLead(
  state: WorkspaceState,
  deps: ReducerDeps,
  conversation: Conversation,
  at: string,
  leadLimit: number,
  details: {
    intent: Conversation["intent"];
    productId: string | null;
    value: number | null;
    serviceId?: string | null;
    attribution?: Conversation["attribution"];
  }
): LeadUpsertResult {
  // A lead belongs to the customer, not to one thread: a returning customer
  // keeps the same lead even when they write in again, so a second enquiry
  // never produces a second lead.
  const existing =
    state.leads.find((lead) => lead.conversationId === conversation.id) ??
    state.leads.find((lead) => lead.customerId === conversation.customer.id);
  const owner = state.profile.ownerName;

  if (existing) {
    const nextStatus: LeadStatus =
      existing.status === "NEW" ? "CONTACTED" : existing.status;
    const updated: Lead = {
      ...existing,
      conversationId: conversation.id,
      status: nextStatus,
      intent: details.intent ?? existing.intent,
      interestedProductId: details.productId ?? existing.interestedProductId,
      serviceId: details.serviceId ?? existing.serviceId ?? null,
      attribution: details.attribution ?? existing.attribution ?? null,
      potentialValueInr: details.value ?? existing.potentialValueInr,
      lastInteractionAt: at,
      updatedAt: at,
    };
    return {
      leads: state.leads.map((lead) => (lead.id === existing.id ? updated : lead)),
      leadId: existing.id,
      events: [
        makeEvent(deps, state, at, "lead_updated", "Lead updated", "system", {
          conversationId: conversation.id,
          leadId: existing.id,
          detail: `Stage ${nextStatus} · last interaction refreshed.`,
          productId: details.productId ?? undefined,
        }),
      ],
    };
  }

  // Only the active business's open leads consume its allowance.
  const active = state.leads.filter(
    (lead) =>
      lead.businessId === state.business.id &&
      lead.status !== "WON" &&
      lead.status !== "LOST"
  ).length;

  if (active >= leadLimit) {
    return {
      leads: state.leads,
      leadId: null,
      events: [
        makeEvent(
          deps,
          state,
          at,
          "quota_blocked",
          "Lead limit reached",
          "system",
          {
            conversationId: conversation.id,
            detail: `Your plan allows ${leadLimit} active leads. The reply was recorded in BizConnect only, but no lead was created.`,
          }
        ),
      ],
    };
  }

  const lead: Lead = {
    id: deps.id(),
    businessId: state.business.id,
    conversationId: conversation.id,
    customerId: conversation.customer.id,
    customerName: conversation.customer.name,
    contact: conversation.customer.phoneMasked ?? conversation.customer.handle,
    source: conversation.platform,
    interestedProductId: details.productId,
    serviceId: details.serviceId ?? null,
    attribution: details.attribution ?? conversation.attribution ?? null,
    intent: details.intent ?? "support",
    potentialValueInr: details.value,
    status: "CONTACTED",
    owner,
    createdAt: at,
    updatedAt: at,
    lastInteractionAt: at,
    notes: [],
  };

  return {
    leads: [...state.leads, lead],
    leadId: lead.id,
    events: [
      makeEvent(deps, state, at, "lead_created", "Lead created", "system", {
        conversationId: conversation.id,
        leadId: lead.id,
        productId: details.productId ?? undefined,
        detail: `${conversation.customer.name} · stage CONTACTED${
          details.value ? ` · ₹${details.value.toLocaleString("en-IN")} potential` : ""
        }.`,
      }),
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Reducer                                                             */
/* ------------------------------------------------------------------ */

export function reduceWorkspace(
  state: WorkspaceState,
  action: WorkspaceAction,
  deps: ReducerDeps
): WorkspaceState {
  switch (action.type) {
    /* -------------------------------------------------------------- */
    case "enquiry_received": {
      const { scenario, at } = action;

      // The same person may reach the business from a different channel with
      // a different internal id. The customer record already on file wins, and
      // an open thread for that customer is continued instead of duplicated.
      const target = resolveEnquiryTarget(state, scenario.customer);
      const customer = target.customer;
      const openThread = target.conversation;
      const conversationId = openThread?.id ?? action.conversationId;
      const attribution = scenario.attribution ?? openThread?.attribution ?? null;

      const message: Message = {
        id: deps.id(),
        businessId: state.business.id,
        conversationId,
        direction: "inbound",
        authorName: customer.name,
        body: scenario.message,
        platform: scenario.platform,
        at,
        simulated: true,
      };

      const attributionNote = attribution
        ? ` · ${ATTRIBUTION_KIND_LABELS[attribution.kind]}: ${attribution.label}`
        : "";

      const event = makeEvent(
        deps,
        state,
        at,
        openThread ? "enquiry_matched" : "enquiry_received",
        openThread ? "Enquiry matched to an existing thread" : "New enquiry received",
        "customer",
        {
          conversationId,
          detail: `${PLATFORM_LABELS[scenario.platform]} · SIMULATED · “${truncate(
            scenario.message,
            70
          )}”${attributionNote}`,
        }
      );

      if (openThread) {
        const conversations = state.conversations.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                customer,
                needsReply: true,
                unread: c.unread + 1,
                escalated: false,
                escalationReason: null,
                attribution: attribution ?? c.attribution ?? null,
                lastMessageAt: at,
              }
            : c
        );

        const runs = appendRunStep(
          state.runs,
          conversationId,
          at,
          deps,
          {
            label: "Enquiry received",
            detail: `Matched ${customer.name} to the existing thread — no duplicate conversation.`,
          },
          "awaiting_approval"
        );

        return {
          ...state,
          conversations,
          messages: [...state.messages, message],
          activity: [...state.activity, event],
          runs,
        };
      }

      const conversation: Conversation = {
        id: conversationId,
        businessId: state.business.id,
        customer,
        platform: scenario.platform,
        label: SIMULATED_LABEL,
        status: "open",
        needsReply: true,
        escalated: false,
        escalationReason: null,
        unread: 1,
        intent: undefined,
        confidence: undefined,
        interestedProductId: null,
        attribution,
        leadId: null,
        lastMessageAt: at,
        createdAt: at,
      };

      const run: AutomationRun = {
        id: deps.id(),
        businessId: state.business.id,
        conversationId,
        status: "awaiting_approval",
        startedAt: at,
        steps: [{ id: deps.id(), label: "Enquiry captured", at, status: "done" }],
      };

      return {
        ...state,
        conversations: [conversation, ...state.conversations],
        messages: [...state.messages, message],
        activity: [...state.activity, event],
        runs: [...state.runs, run],
      };
    }

    /* -------------------------------------------------------------- */
    case "draft_generated": {
      const conversation = state.conversations.find(
        (c) => c.id === action.conversationId
      );
      if (!conversation) return state;

      const output = action.output;
      const superseded = state.drafts.filter(
        (draft) =>
          draft.conversationId === action.conversationId &&
          (draft.status === "pending_approval" ||
            draft.status === "draft" ||
            draft.status === "escalated")
      );

      const drafts = state.drafts.map((draft) =>
        superseded.some((old) => old.id === draft.id)
          ? { ...draft, status: "rejected" as const, updatedAt: action.at }
          : draft
      );

      const draft: AIReplyDraft = {
        id: deps.id(),
        businessId: state.business.id,
        conversationId: action.conversationId,
        body: output.body,
        intent: output.intent,
        confidence: output.confidence,
        summary: output.summary,
        sources: output.sources,
        status: output.requiresOwnerConfirmation ? "escalated" : "pending_approval",
        providerId: output.providerId,
        providerLabel: output.providerLabel,
        modelLabel: output.modelLabel,
        edited: false,
        requiresOwnerConfirmation: output.requiresOwnerConfirmation,
        escalatedReason: output.escalatedReason,
        createdAt: action.at,
        updatedAt: action.at,
      };

      const events: ActivityEvent[] = [];

      if (superseded.length > 0) {
        events.push(
          makeEvent(deps, state, action.at, "draft_regenerated", "Draft regenerated", "ai", {
            conversationId: action.conversationId,
            detail: "Previous draft was superseded and closed.",
          })
        );
      }

      events.push(
        makeEvent(deps, state, action.at, "ai_analyzed", "AI analysed the message", "ai", {
          conversationId: action.conversationId,
          draftId: draft.id,
          detail: `${output.intentLabel} · ${Math.round(output.confidence * 100)}% confidence.`,
          productId: output.interestedProductId ?? undefined,
        })
      );

      events.push(
        makeEvent(
          deps,
          state,
          action.at,
          "knowledge_retrieved",
          "Business knowledge retrieved",
          "system",
          {
            conversationId: action.conversationId,
            draftId: draft.id,
            detail:
              output.sources.length > 0
                ? output.sources.map((source) => source.label).join(" · ")
                : "No matching knowledge source.",
          }
        )
      );

      events.push(
        makeEvent(deps, state, action.at, "draft_generated", "Reply draft generated", "ai", {
          conversationId: action.conversationId,
          draftId: draft.id,
          detail: `${output.providerLabel} · awaiting the owner's approval.`,
        })
      );

      if (output.requiresOwnerConfirmation) {
        events.push(
          makeEvent(deps, state, action.at, "draft_escalated", "Draft escalated to owner", "ai", {
            conversationId: action.conversationId,
            draftId: draft.id,
            detail: output.escalatedReason ?? "Owner confirmation required.",
          })
        );
      }

      const dayKey = dayKeyFromIso(action.at);
      const usage =
        state.usage.dayKey === dayKey
          ? { ...state.usage, aiDrafts: state.usage.aiDrafts + 1 }
          : { dayKey, aiDrafts: 1 };

      const conversations = state.conversations.map((c) =>
        c.id === action.conversationId
          ? {
              ...c,
              intent: output.intent,
              confidence: output.confidence,
              interestedProductId: output.interestedProductId,
              escalated: output.requiresOwnerConfirmation,
              escalationReason: output.escalatedReason,
              needsReply: true,
              // Keep the latest known value on the conversation for the board.
              leadId: c.leadId ?? null,
            }
          : c
      );

      // The value is derived from the catalogue in the lead step; nothing is
      // written onto the conversation beyond the product reference.

      let runs = appendRunStep(
        state.runs,
        action.conversationId,
        action.at,
        deps,
        { label: `Intent classified · ${output.intent}`, detail: output.intentLabel },
        output.requiresOwnerConfirmation ? "needs_human" : "awaiting_approval"
      );
      runs = appendRunStep(
        runs,
        action.conversationId,
        action.at,
        deps,
        {
          label: "Knowledge retrieved",
          detail: `${output.sources.length} source${output.sources.length === 1 ? "" : "s"}`,
        },
        output.requiresOwnerConfirmation ? "needs_human" : "awaiting_approval"
      );
      runs = appendRunStep(
        runs,
        action.conversationId,
        action.at,
        deps,
        { label: "Draft generated", detail: `${Math.round(output.confidence * 100)}% confidence` },
        output.requiresOwnerConfirmation ? "needs_human" : "awaiting_approval"
      );
      if (output.requiresOwnerConfirmation) {
        runs = appendRunStep(
          runs,
          action.conversationId,
          action.at,
          deps,
          { label: "Escalated to owner", detail: output.escalatedReason ?? "Needs review" },
          "needs_human",
          true
        );
      }

      return {
        ...state,
        conversations,
        drafts: [...drafts, draft],
        activity: [...state.activity, ...events],
        runs,
        usage,
      };
    }

    /* -------------------------------------------------------------- */
    case "draft_edited": {
      const draft = state.drafts.find((d) => d.id === action.draftId);
      if (!draft || draft.status === "sent") return state;
      if (draft.businessId !== state.business.id) return state;
      const body = action.body.trim();
      if (!body || body === draft.body) return state;

      const updated: AIReplyDraft = {
        ...draft,
        body,
        edited: true,
        updatedAt: action.at,
        status: draft.status === "rejected" ? "pending_approval" : draft.status,
      };

      return {
        ...state,
        drafts: state.drafts.map((d) => (d.id === draft.id ? updated : d)),
        activity: [
          ...state.activity,
          makeEvent(deps, state, action.at, "draft_edited", "Reply edited by owner", "owner", {
            conversationId: draft.conversationId,
            draftId: draft.id,
            detail: "The draft was rewritten before approval.",
          }),
        ],
      };
    }

    /* -------------------------------------------------------------- */
    case "draft_approved": {
      const draft = state.drafts.find((d) => d.id === action.draftId);
      if (!draft) return state;
      // A record that belongs to another business is never acted on here.
      if (draft.businessId !== state.business.id) return state;
      // The same draft is never approved twice, whatever the UI does.
      if (state.approvals.some((approval) => approval.draftId === draft.id)) {
        return state;
      }
      if (
        draft.status !== "pending_approval" &&
        draft.status !== "escalated" &&
        draft.status !== "draft"
      ) {
        return state;
      }

      const conversation = state.conversations.find(
        (c) => c.id === draft.conversationId
      );
      if (!conversation) return state;
      if (conversation.businessId !== state.business.id) return state;

      // A reply for this enquiry is already on file and no newer message has
      // arrived since — recording a second one would double-reply.
      if (hasRecordedReply(state, conversation.id)) return state;

      const product = state.products.find(
        (p) => p.id === conversation.interestedProductId
      );

      const approval: Approval = {
        id: deps.id(),
        businessId: state.business.id,
        draftId: draft.id,
        conversationId: draft.conversationId,
        approvedBy: action.approvedBy,
        approvedAt: action.at,
      };

      const outbound: Message = {
        id: deps.id(),
        businessId: state.business.id,
        conversationId: conversation.id,
        direction: "outbound",
        authorName: state.business.name,
        body: draft.body,
        platform: conversation.platform,
        at: action.at,
        // The approved reply is recorded inside BizConnect and transmitted
        // nowhere, so it is not a simulated platform send.
        simulated: false,
      };

      const leadResult = upsertLead(state, deps, conversation, action.at, action.leadLimit, {
        intent: draft.intent,
        productId: conversation.interestedProductId ?? null,
        value: product ? product.priceInr : null,
        serviceId:
          conversation.attribution?.kind === "service"
            ? conversation.attribution.refId
            : null,
        attribution: conversation.attribution ?? null,
      });

      const conversations = state.conversations.map((c) => {
        if (c.id === conversation.id) {
          return {
            ...c,
            needsReply: false,
            unread: 0,
            escalated: false,
            escalationReason: null,
            leadId: leadResult.leadId ?? c.leadId ?? null,
            lastMessageAt: action.at,
          };
        }
        // Every thread of the same customer points at the one lead.
        if (c.customer.id === conversation.customer.id && leadResult.leadId) {
          return { ...c, leadId: leadResult.leadId };
        }
        return c;
      });

      const runs = appendRunStep(
        state.runs,
        conversation.id,
        action.at,
        deps,
        {
          label: "Reply approved & recorded",
          detail: `Approved by ${action.approvedBy} · recorded in BizConnect only`,
        },
        "completed",
        true
      );

      const events: ActivityEvent[] = [
        makeEvent(deps, state, action.at, "draft_approved", "Reply approved", "owner", {
          conversationId: conversation.id,
          draftId: draft.id,
          detail: `Approved by ${action.approvedBy}. ${replyRecordedNote(conversation.platform)}`,
        }),
        makeEvent(deps, state, action.at, "reply_sent", "Reply recorded (internal only)", "owner", {
          conversationId: conversation.id,
          draftId: draft.id,
          detail: replyRecordedNote(conversation.platform),
        }),
        ...leadResult.events,
      ];

      return {
        ...state,
        conversations,
        messages: [...state.messages, outbound],
        drafts: state.drafts.map((d) =>
          d.id === draft.id ? { ...d, status: "sent", updatedAt: action.at } : d
        ),
        approvals: [...state.approvals, approval],
        leads: leadResult.leads,
        activity: [...state.activity, ...events],
        runs,
      };
    }

    /* -------------------------------------------------------------- */
    case "draft_escalated": {
      const draft = state.drafts.find((d) => d.id === action.draftId);
      if (!draft) return state;
      if (draft.businessId !== state.business.id) return state;
      if (draft.status === "sent") return state;

      const updated: AIReplyDraft = {
        ...draft,
        status: "escalated",
        requiresOwnerConfirmation: true,
        escalatedReason: action.reason,
        updatedAt: action.at,
      };

      const conversations = state.conversations.map((c) =>
        c.id === draft.conversationId
          ? { ...c, escalated: true, escalationReason: action.reason, needsReply: true }
          : c
      );

      return {
        ...state,
        drafts: state.drafts.map((d) => (d.id === draft.id ? updated : d)),
        conversations,
        activity: [
          ...state.activity,
          makeEvent(deps, state, action.at, "draft_escalated", "Enquiry escalated to owner", "owner", {
            conversationId: draft.conversationId,
            draftId: draft.id,
            detail: action.reason,
          }),
        ],
        runs: appendRunStep(
          state.runs,
          draft.conversationId,
          action.at,
          deps,
          { label: "Escalated to owner", detail: action.reason },
          "needs_human",
          true
        ),
      };
    }

    /* -------------------------------------------------------------- */
    case "draft_rejected": {
      const draft = state.drafts.find((d) => d.id === action.draftId);
      if (!draft) return state;
      if (draft.businessId !== state.business.id) return state;
      if (draft.status === "sent") return state;

      return {
        ...state,
        drafts: state.drafts.map((d) =>
          d.id === draft.id ? { ...d, status: "rejected", updatedAt: action.at } : d
        ),
        conversations: state.conversations.map((c) =>
          c.id === draft.conversationId ? { ...c, needsReply: true } : c
        ),
        activity: [
          ...state.activity,
          makeEvent(deps, state, action.at, "draft_rejected", "Draft rejected", "owner", {
            conversationId: draft.conversationId,
            draftId: draft.id,
            detail: "The draft was discarded; the enquiry is still open.",
          }),
        ],
      };
    }

    /* -------------------------------------------------------------- */
    case "draft_failed": {
      return {
        ...state,
        activity: [
          ...state.activity,
          makeEvent(deps, state, action.at, "draft_failed", "Draft generation failed", "system", {
            conversationId: action.conversationId,
            detail: action.reason,
          }),
        ],
      };
    }

    /* -------------------------------------------------------------- */
    case "manual_reply": {
      const conversation = state.conversations.find(
        (c) => c.id === action.conversationId
      );
      if (!conversation) return state;
      if (conversation.businessId !== state.business.id) return state;

      const body = action.body.trim();
      if (!body) return state;

      // The same text is never recorded twice — an accidental second click
      // must not create a duplicate reply in the customer history.
      if (hasIdenticalReply(state, conversation.id, body)) return state;

      const outbound: Message = {
        id: deps.id(),
        businessId: state.business.id,
        conversationId: conversation.id,
        direction: "outbound",
        authorName: state.business.name,
        body,
        platform: conversation.platform,
        at: action.at,
        // Recorded inside BizConnect and transmitted nowhere.
        simulated: false,
      };

      const product = state.products.find(
        (p) => p.id === conversation.interestedProductId
      );

      const leadResult = upsertLead(state, deps, conversation, action.at, action.leadLimit, {
        intent: conversation.intent,
        productId: conversation.interestedProductId ?? null,
        value: product ? product.priceInr : null,
        serviceId:
          conversation.attribution?.kind === "service"
            ? conversation.attribution.refId
            : null,
        attribution: conversation.attribution ?? null,
      });

      const conversations = state.conversations.map((c) => {
        if (c.id === conversation.id) {
          return {
            ...c,
            needsReply: false,
            unread: 0,
            escalated: false,
            escalationReason: null,
            leadId: leadResult.leadId ?? c.leadId ?? null,
            lastMessageAt: action.at,
          };
        }
        if (c.customer.id === conversation.customer.id && leadResult.leadId) {
          return { ...c, leadId: leadResult.leadId };
        }
        return c;
      });

      return {
        ...state,
        messages: [...state.messages, outbound],
        conversations,
        leads: leadResult.leads,
        activity: [
          ...state.activity,
          makeEvent(
            deps,
            state,
            action.at,
            "manual_reply_sent",
            "Manual reply recorded (internal only)",
            "owner",
            {
              conversationId: conversation.id,
              detail: `${replyRecordedNote(conversation.platform)} Written by the owner.`,
            }
          ),
          ...leadResult.events,
        ],
        runs: appendRunStep(
          state.runs,
          conversation.id,
          action.at,
          deps,
          {
            label: "Manual reply recorded",
            detail: `Recorded in BizConnect only · not sent to ${PLATFORM_LABELS[conversation.platform]}`,
          },
          "completed",
          true
        ),
      };
    }

    /* -------------------------------------------------------------- */
    case "lead_status": {
      const lead = state.leads.find((l) => l.id === action.leadId);
      if (!lead) return state;
      if (lead.businessId !== state.business.id) return state;
      if (lead.status === action.status) return state;

      const updated: Lead = {
        ...lead,
        status: action.status,
        updatedAt: action.at,
        lastInteractionAt: action.at,
      };

      return {
        ...state,
        leads: state.leads.map((l) => (l.id === lead.id ? updated : l)),
        activity: [
          ...state.activity,
          makeEvent(
            deps,
            state,
            action.at,
            "lead_status_changed",
            `Lead moved to ${LEAD_STATUS_LABELS[action.status]}`,
            "owner",
            {
              leadId: lead.id,
              conversationId: lead.conversationId,
              detail: `${lead.customerName} · ${LEAD_STATUS_LABELS[lead.status]} → ${LEAD_STATUS_LABELS[action.status]}.`,
            }
          ),
        ],
      };
    }

    /* -------------------------------------------------------------- */
    case "lead_note": {
      const lead = state.leads.find((l) => l.id === action.leadId);
      const body = action.body.trim();
      if (!lead || !body) return state;
      if (lead.businessId !== state.business.id) return state;

      const updated: Lead = {
        ...lead,
        notes: [
          ...lead.notes,
          { id: deps.id(), body, author: action.author, at: action.at },
        ],
        lastInteractionAt: action.at,
        updatedAt: action.at,
      };

      return {
        ...state,
        leads: state.leads.map((l) => (l.id === lead.id ? updated : l)),
        activity: [
          ...state.activity,
          makeEvent(deps, state, action.at, "lead_note_added", "Follow-up note added", "owner", {
            leadId: lead.id,
            detail: `${lead.customerName} · ${truncate(body, 80)}`,
          }),
        ],
      };
    }

    /* -------------------------------------------------------------- */
    case "conversation_opened": {
      const conversation = state.conversations.find(
        (c) => c.id === action.conversationId
      );
      if (!conversation || conversation.unread === 0) return state;

      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === conversation.id ? { ...c, unread: 0 } : c
        ),
      };
    }

    /* -------------------------------------------------------------- */
    /* Notifications: read marks against activity event ids.          */
    /* -------------------------------------------------------------- */
    case "notification_read": {
      const event = state.activity.find(
        (candidate) =>
          candidate.id === action.notificationId &&
          candidate.businessId === state.business.id
      );
      if (!event || !isNotifiableEvent(event)) return state;
      // Already read: the mark is never written twice.
      if (state.notifications.some((mark) => mark.id === event.id)) return state;

      return {
        ...state,
        notifications: [...state.notifications, { id: event.id, readAt: action.at }],
      };
    }

    /* -------------------------------------------------------------- */
    case "notifications_read_all": {
      const known = new Set(state.notifications.map((mark) => mark.id));
      const missing = notificationEventIds(state).filter((id) => !known.has(id));
      if (missing.length === 0) return state;

      return {
        ...state,
        notifications: [
          ...state.notifications,
          ...missing.map((id) => ({ id, readAt: action.at })),
        ],
      };
    }

    /* -------------------------------------------------------------- */
    case "quota_blocked": {
      return {
        ...state,
        activity: [
          ...state.activity,
          makeEvent(deps, state, action.at, "quota_blocked", "Plan limit reached", "system", {
            conversationId: action.conversationId ?? undefined,
            detail: action.detail,
          }),
        ],
      };
    }

    /* -------------------------------------------------------------- */
    /* One shared daily AI request counter for Inbox drafts and AI Hub. */
    /* -------------------------------------------------------------- */
    case "ai_usage_recorded": {
      const dayKey = dayKeyFromIso(action.at);
      const usage =
        state.usage.dayKey === dayKey
          ? { ...state.usage, aiDrafts: state.usage.aiDrafts + 1 }
          : { dayKey, aiDrafts: 1 };
      return { ...state, usage };
    }

    /* -------------------------------------------------------------- */
    /* Knowledge Centre CRUD. Every branch refuses a record that belongs */
    /* to another business, and mutations keep the stored id/tenant.    */
    /* -------------------------------------------------------------- */
    case "product_saved": {
      const product = action.product;
      if (!product.id || product.businessId !== state.business.id) return state;
      const existing = state.products.find((row) => row.id === product.id);
      if (existing && existing.businessId !== state.business.id) return state;

      const saved: Product = {
        ...product,
        businessId: state.business.id,
        createdAt: existing?.createdAt ?? product.createdAt,
        updatedAt: action.at,
      };
      return {
        ...state,
        products: existing
          ? state.products.map((row) => (row.id === saved.id ? saved : row))
          : [...state.products, saved],
      };
    }

    case "product_deleted": {
      const product = state.products.find((row) => row.id === action.productId);
      if (!product || product.businessId !== state.business.id) return state;
      return {
        ...state,
        products: state.products.filter((row) => row.id !== product.id),
      };
    }

    case "service_saved": {
      const service = action.service;
      if (!service.id || service.businessId !== state.business.id) return state;
      const existing = state.services.find((row) => row.id === service.id);
      if (existing && existing.businessId !== state.business.id) return state;

      const saved: BusinessService = {
        ...service,
        businessId: state.business.id,
      };
      return {
        ...state,
        services: existing
          ? state.services.map((row) => (row.id === saved.id ? saved : row))
          : [...state.services, saved],
      };
    }

    case "service_deleted": {
      const service = state.services.find((row) => row.id === action.serviceId);
      if (!service || service.businessId !== state.business.id) return state;
      return {
        ...state,
        services: state.services.filter((row) => row.id !== service.id),
      };
    }

    case "policy_saved": {
      const policy = action.policy;
      if (!policy.id || policy.businessId !== state.business.id) return state;
      const existing = state.policies.find((row) => row.id === policy.id);
      if (existing && existing.businessId !== state.business.id) return state;

      const saved: BusinessPolicy = {
        ...policy,
        businessId: state.business.id,
        updatedAt: action.at,
      };
      return {
        ...state,
        policies: existing
          ? state.policies.map((row) => (row.id === saved.id ? saved : row))
          : [...state.policies, saved],
      };
    }

    case "policy_deleted": {
      const policy = state.policies.find((row) => row.id === action.policyId);
      if (!policy || policy.businessId !== state.business.id) return state;
      return {
        ...state,
        policies: state.policies.filter((row) => row.id !== policy.id),
      };
    }

    case "business_profile_saved": {
      if (action.business.id !== state.business.id) return state;
      if (action.profile.businessId !== state.business.id) return state;

      return {
        ...state,
        business: { ...action.business, id: state.business.id, updatedAt: action.at },
        profile: {
          ...action.profile,
          id: state.profile.id,
          businessId: state.business.id,
          // These three stay owned by the Community shell/Profile screen so a
          // knowledge edit can never fight the onboarding sync.
          ownerName: state.profile.ownerName,
          ownerRole: state.profile.ownerRole,
          hours: state.profile.hours,
          updatedAt: action.at,
        },
      };
    }

    /* -------------------------------------------------------------- */
    case "profile_synced": {
      const next: BusinessProfile = {
        ...state.profile,
        ...action.patch,
        hours: { ...state.profile.hours, ...(action.patch.hours ?? {}) },
        updatedAt: action.at,
      };

      const unchanged =
        next.ownerName === state.profile.ownerName &&
        next.ownerRole === state.profile.ownerRole &&
        next.storeType === state.profile.storeType &&
        next.hours.open === state.profile.hours.open &&
        next.hours.close === state.profile.hours.close;

      if (unchanged) return state;

      return { ...state, profile: next };
    }

    /* -------------------------------------------------------------- */
    case "workspace_reset":
      return action.state;

    default:
      return state;
  }
}
