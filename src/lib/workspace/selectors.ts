import type {
  AIReplyDraft,
  ActivityEvent,
  ActivityType,
  AutomationRun,
  BusinessService,
  Campaign,
  Conversation,
  Customer,
  EnquiryAttribution,
  Lead,
  LeadStatus,
  Message,
  Product,
  ReplyStatus,
  WorkspaceState,
} from "../domain/types";
import { normaliseContact, normaliseHandle } from "../domain/types";
import { LEAD_STAGES } from "../domain/types";

export type InboxFilter = "all" | "unread" | "needs_reply" | "leads" | "escalated";

export const INBOX_FILTERS: Array<{ id: InboxFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "needs_reply", label: "Needs reply" },
  { id: "leads", label: "Leads" },
  { id: "escalated", label: "Escalated" },
];

export function messagesForConversation(
  state: WorkspaceState,
  conversationId: string
): Message[] {
  return state.messages
    .filter((message) => message.conversationId === conversationId)
    .sort((a, b) => a.at.localeCompare(b.at));
}

export function lastMessageFor(
  state: WorkspaceState,
  conversationId: string
): Message | undefined {
  const messages = messagesForConversation(state, conversationId);
  return messages[messages.length - 1];
}

export function latestDraftForConversation(
  state: WorkspaceState,
  conversationId: string
): AIReplyDraft | undefined {
  const drafts = state.drafts
    .filter((draft) => draft.conversationId === conversationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return drafts[drafts.length - 1];
}

export function leadForConversation(
  state: WorkspaceState,
  conversationId: string
): Lead | undefined {
  const direct = state.leads.find((lead) => lead.conversationId === conversationId);
  if (direct) return direct;

  // A lead belongs to the customer, not to one thread: a returning customer
  // keeps the same lead even when they write in again.
  const conversation = state.conversations.find((c) => c.id === conversationId);
  if (!conversation) return undefined;
  return state.leads.find((lead) => lead.customerId === conversation.customer.id);
}

/* ------------------------------------------------------------------ */
/* Customer matching + duplicate prevention                            */
/* ------------------------------------------------------------------ */

/** Every customer the workspace already knows about, in first-seen order. */
export function knownCustomers(state: WorkspaceState): Customer[] {
  const seen = new Map<string, Customer>();
  for (const conversation of scopedConversations(state)) {
    const customer = conversation.customer;
    if (!seen.has(customer.id)) seen.set(customer.id, customer);
  }
  for (const lead of scopedLeads(state)) {
    const conversation = state.conversations.find((c) => c.id === lead.conversationId);
    const customer = conversation?.customer;
    if (customer && !seen.has(customer.id)) seen.set(customer.id, customer);
  }
  return [...seen.values()];
}

/**
 * Find the customer record already on file for an incoming enquiry.
 *
 * The workspace id wins, then the handle, then the masked contact — so the
 * same person is never stored twice under two identities.
 */
export function findCustomerByIdentity(
  state: WorkspaceState,
  candidate: Customer
): Customer | undefined {
  const known = knownCustomers(state);

  const byId = known.find((customer) => customer.id === candidate.id);
  if (byId) return byId;

  const handle = normaliseHandle(candidate.handle);
  if (handle) {
    const byHandle = known.find((customer) => normaliseHandle(customer.handle) === handle);
    if (byHandle) return byHandle;
  }

  const contact = normaliseContact(candidate.phoneMasked);
  if (contact) {
    const byContact = known.find(
      (customer) => normaliseContact(customer.phoneMasked) === contact
    );
    if (byContact) return byContact;
  }

  return undefined;
}

export interface EnquiryTarget {
  /** The canonical customer record (existing one, or the incoming one). */
  customer: Customer;
  /** The open conversation this enquiry belongs to, when there is one. */
  conversation: Conversation | null;
}

/**
 * Decide where an incoming enquiry belongs.
 *
 * A returning customer with an open conversation continues that thread
 * instead of forking a duplicate conversation (and a duplicate lead).
 */
export function resolveEnquiryTarget(
  state: WorkspaceState,
  candidate: Customer
): EnquiryTarget {
  const customer = findCustomerByIdentity(state, candidate) ?? candidate;
  const conversation =
    scopedConversations(state).find(
      (c) => c.customer.id === customer.id && c.status === "open"
    ) ?? null;
  return { customer, conversation };
}

export interface CustomerHistory {
  /** Enquiries received from this customer. */
  enquiries: number;
  /** Threads this customer has started. */
  conversations: number;
  /** Leads linked to this customer. */
  leads: number;
  /** True when the customer is known from an earlier interaction. */
  returning: boolean;
  firstSeenAt?: string;
  lastSeenAt?: string;
}

export function customerHistory(
  state: WorkspaceState,
  customer: Customer
): CustomerHistory {
  const conversations = state.conversations.filter(
    (c) => c.customer.id === customer.id
  );
  const leads = state.leads.filter((lead) => lead.customerId === customer.id);
  const enquiries = state.messages.filter(
    (message) =>
      message.direction === "inbound" &&
      conversations.some((c) => c.id === message.conversationId)
  );

  const times = conversations.map((c) => c.createdAt).sort();
  const lastSeen = conversations
    .map((c) => c.lastMessageAt)
    .sort()
    .slice(-1)[0];

  return {
    enquiries: enquiries.length,
    conversations: conversations.length,
    leads: leads.length,
    returning: conversations.length > 1 || leads.length > 0,
    firstSeenAt: times[0],
    lastSeenAt: lastSeen,
  };
}

/* ------------------------------------------------------------------ */
/* Reply status                                                       */
/* ------------------------------------------------------------------ */

export function lastReplyFor(
  state: WorkspaceState,
  conversationId: string
): Message | undefined {
  return state.messages
    .filter(
      (message) =>
        message.conversationId === conversationId && message.direction === "outbound"
    )
    .sort((a, b) => b.at.localeCompare(a.at))[0];
}

/**
 * True when a reply is already on file for this conversation and no newer
 * enquiry has arrived since. Used to stop a second reply being recorded for
 * the same message.
 */
export function hasRecordedReply(
  state: WorkspaceState,
  conversationId: string
): boolean {
  const messages = state.messages
    .filter((message) => message.conversationId === conversationId)
    .sort((a, b) => a.at.localeCompare(b.at));
  const last = messages[messages.length - 1];
  return last?.direction === "outbound";
}

/** True when the last message on the thread is an identical recorded reply. */
export function hasIdenticalReply(
  state: WorkspaceState,
  conversationId: string,
  body: string
): boolean {
  const last = lastReplyFor(state, conversationId);
  return last?.body.trim() === body.trim();
}

export function replyStatusFor(
  state: WorkspaceState,
  conversation: Conversation
): ReplyStatus {
  if (conversation.escalated) return "escalated";
  if (conversation.status === "resolved") return "resolved";
  if (hasRecordedReply(state, conversation.id)) return "reply_recorded";
  if (conversation.needsReply) return "needs_reply";
  return "awaiting_reply";
}

export function productFor(
  state: WorkspaceState,
  productId?: string | null
): Product | undefined {
  if (!productId) return undefined;
  return state.products.find((product) => product.id === productId);
}

export function serviceFor(
  state: WorkspaceState,
  serviceId?: string | null
): BusinessService | undefined {
  if (!serviceId) return undefined;
  return state.services.find((service) => service.id === serviceId);
}

export function campaignFor(
  state: WorkspaceState,
  campaignId?: string | null
): Campaign | undefined {
  if (!campaignId) return undefined;
  return state.campaigns.find((campaign) => campaign.id === campaignId);
}

/** Every thread this customer has started, newest first. */
export function conversationsForCustomer(
  state: WorkspaceState,
  customerId: string
): Conversation[] {
  return state.conversations
    .filter((conversation) => conversation.customer.id === customerId)
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
}

/** Every lead that belongs to this customer. */
export function leadsForCustomer(
  state: WorkspaceState,
  customerId: string
): Lead[] {
  return state.leads.filter((lead) => lead.customerId === customerId);
}

/** Every draft ever generated for a conversation, newest first. */
export function draftsForConversation(
  state: WorkspaceState,
  conversationId: string
): AIReplyDraft[] {
  return state.drafts
    .filter((draft) => draft.conversationId === conversationId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function runForConversation(
  state: WorkspaceState,
  conversationId: string
): AutomationRun | undefined {
  const runs = state.runs.filter((run) => run.conversationId === conversationId);
  return runs[runs.length - 1];
}

export function filterConversations(
  state: WorkspaceState,
  filter: InboxFilter,
  query: string
): Conversation[] {
  const q = query.trim().toLowerCase();

  return [...scopedConversations(state)]
    .filter((conversation) => {
      if (filter === "unread" && conversation.unread <= 0) return false;
      if (filter === "needs_reply" && !conversation.needsReply) return false;
      if (filter === "leads" && !conversation.leadId) return false;
      if (filter === "escalated" && !conversation.escalated) return false;
      if (!q) return true;

      const last = lastMessageFor(state, conversation.id)?.body ?? "";
      return (
        conversation.customer.name.toLowerCase().includes(q) ||
        conversation.customer.handle.toLowerCase().includes(q) ||
        last.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
}

export function inboxCounts(state: WorkspaceState): Record<InboxFilter, number> {
  const conversations = scopedConversations(state);
  return {
    all: conversations.length,
    unread: conversations.filter((c) => c.unread > 0).length,
    needs_reply: conversations.filter((c) => c.needsReply).length,
    leads: conversations.filter((c) => Boolean(c.leadId)).length,
    escalated: conversations.filter((c) => c.escalated).length,
  };
}

export function activeLeadCount(state: WorkspaceState): number {
  return scopedLeads(state).filter(
    (lead) => lead.status !== "WON" && lead.status !== "LOST"
  ).length;
}

export interface LeadSummary {
  total: number;
  open: number;
  qualified: number;
  won: number;
  lost: number;
  pipelineValue: number;
  conversionRate: number;
}

export function leadSummary(state: WorkspaceState): LeadSummary {
  const leads = scopedLeads(state);
  const total = leads.length;
  const won = leads.filter((lead) => lead.status === "WON").length;
  const lost = leads.filter((lead) => lead.status === "LOST").length;
  const qualified = leads.filter((lead) => lead.status === "QUALIFIED").length;
  const open = total - won - lost;
  const pipelineValue = leads
    .filter((lead) => lead.status !== "WON" && lead.status !== "LOST")
    .reduce((sum, lead) => sum + (lead.potentialValueInr ?? 0), 0);
  const conversionRate =
    won + lost === 0 ? 0 : Math.round((won / (won + lost)) * 100);

  return { total, open, qualified, won, lost, pipelineValue, conversionRate };
}

export function aiDraftsUsedToday(state: WorkspaceState, todayKey: string): number {
  return state.usage.dayKey === todayKey ? state.usage.aiDrafts : 0;
}

export function activityForEntity(
  state: WorkspaceState,
  entity: { conversationId?: string; leadId?: string }
): ActivityEvent[] {
  return state.activity
    .filter(
      (event) =>
        (entity.conversationId && event.conversationId === entity.conversationId) ||
        (entity.leadId && event.leadId === entity.leadId)
    )
    .sort((a, b) => b.at.localeCompare(a.at));
}

/* ------------------------------------------------------------------ */
/* Business isolation                                                  */
/* ------------------------------------------------------------------ */

/**
 * Every read path in M9.3 goes through these helpers so a record belonging to
 * another business can never be listed, counted or opened.
 */
export function scopedLeads(state: WorkspaceState): Lead[] {
  return state.leads.filter((lead) => lead.businessId === state.business.id);
}

export function scopedConversations(state: WorkspaceState): Conversation[] {
  return state.conversations.filter(
    (conversation) => conversation.businessId === state.business.id
  );
}

/** The business's own events, newest first — the timeline order. */
export function scopedActivity(state: WorkspaceState): ActivityEvent[] {
  return state.activity
    .filter((event) => event.businessId === state.business.id)
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function leadInScope(state: WorkspaceState, leadId: string): Lead | null {
  return scopedLeads(state).find((lead) => lead.id === leadId) ?? null;
}

export function conversationInScope(
  state: WorkspaceState,
  conversationId: string
): Conversation | null {
  return (
    scopedConversations(state).find(
      (conversation) => conversation.id === conversationId
    ) ?? null
  );
}

/* ------------------------------------------------------------------ */
/* Lead pipeline                                                       */
/* ------------------------------------------------------------------ */

export type LeadFilter = "all" | "active" | LeadStatus;

export const LEAD_FILTERS: Array<{ id: LeadFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  ...LEAD_STAGES.map((stage) => ({ id: stage as LeadFilter, label: stage })),
];

export function leadMatchesQuery(lead: Lead, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    lead.customerName.toLowerCase().includes(q) ||
    lead.contact.toLowerCase().includes(q) ||
    lead.intent.toLowerCase().includes(q) ||
    lead.owner.toLowerCase().includes(q) ||
    lead.notes.some((note) => note.body.toLowerCase().includes(q))
  );
}

export function filterLeads(
  state: WorkspaceState,
  filter: LeadFilter,
  query: string
): Lead[] {
  return scopedLeads(state)
    .filter((lead) => {
      if (filter === "all") return true;
      if (filter === "active") return lead.status !== "WON" && lead.status !== "LOST";
      return lead.status === filter;
    })
    .filter((lead) => leadMatchesQuery(lead, query))
    .sort((a, b) => b.lastInteractionAt.localeCompare(a.lastInteractionAt));
}

export function leadFilterCounts(
  state: WorkspaceState
): Record<LeadFilter, number> {
  const leads = scopedLeads(state);
  const counts = {
    all: leads.length,
    active: leads.filter((l) => l.status !== "WON" && l.status !== "LOST").length,
  } as Record<LeadFilter, number>;

  for (const stage of LEAD_STAGES) {
    counts[stage] = leads.filter((lead) => lead.status === stage).length;
  }
  return counts;
}

/** How far through the pipeline a lead has come, for the stage bar. */
export function leadStageProgress(status: LeadStatus): number {
  const index = LEAD_STAGES.indexOf(status);
  if (status === "LOST") return 0;
  return index < 0 ? 0 : (index / (LEAD_STAGES.length - 1)) * 100;
}

/* ------------------------------------------------------------------ */
/* Customer profiles                                                   */
/* ------------------------------------------------------------------ */

export interface AttributionTouch {
  attribution: EnquiryAttribution;
  conversationId: string;
  at: string;
}

export interface CustomerProfileResult {
  customer: Customer;
  history: CustomerHistory;
  conversations: Conversation[];
  leads: Lead[];
  /** Inbound messages across this customer's threads, oldest first. */
  enquiries: Message[];
  /** Replies recorded inside BizConnect for this customer. */
  replies: Message[];
  /** Distinct touchpoints the enquiries came from, newest first. */
  touches: AttributionTouch[];
}

/**
 * Everything one customer means to this business, from the records already in
 * the workspace — no second customer store is created.
 */
export function customerProfile(
  state: WorkspaceState,
  customer: Customer
): CustomerProfileResult {
  const conversations = scopedConversations(state)
    .filter((conversation) => conversation.customer.id === customer.id)
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));

  const ids = new Set(conversations.map((conversation) => conversation.id));
  const messages = state.messages.filter((message) => ids.has(message.conversationId));
  const leads = scopedLeads(state).filter((lead) => lead.customerId === customer.id);

  const touches: AttributionTouch[] = [];
  const seenTouch = new Set<string>();
  for (const conversation of conversations) {
    const attribution = conversation.attribution;
    if (!attribution) continue;
    const key = `${attribution.kind}:${attribution.refId ?? "direct"}`;
    if (seenTouch.has(key)) continue;
    seenTouch.add(key);
    touches.push({
      attribution,
      conversationId: conversation.id,
      at: conversation.createdAt,
    });
  }

  return {
    customer,
    history: customerHistory(state, customer),
    conversations,
    leads,
    enquiries: messages
      .filter((message) => message.direction === "inbound")
      .sort((a, b) => a.at.localeCompare(b.at)),
    replies: messages
      .filter((message) => message.direction === "outbound")
      .sort((a, b) => a.at.localeCompare(b.at)),
    touches,
  };
}

/** Resolve the canonical customer record for an id inside this business. */
export function customerById(
  state: WorkspaceState,
  customerId: string
): Customer | null {
  const conversation = scopedConversations(state).find(
    (c) => c.customer.id === customerId
  );
  if (conversation) return conversation.customer;
  const known = knownCustomers(state).find((c) => c.id === customerId);
  return known ?? null;
}

/* ------------------------------------------------------------------ */
/* Activity centre                                                     */
/* ------------------------------------------------------------------ */

export type ActivityGroup =
  | "all"
  | "enquiries"
  | "replies"
  | "approvals"
  | "leads"
  | "limits";

export const ACTIVITY_GROUPS: Array<{ id: ActivityGroup; label: string }> = [
  { id: "all", label: "All" },
  { id: "enquiries", label: "Enquiries" },
  { id: "replies", label: "Replies" },
  { id: "approvals", label: "Approvals" },
  { id: "leads", label: "Leads" },
  { id: "limits", label: "Limits" },
];

const GROUP_TYPES: Record<Exclude<ActivityGroup, "all">, ActivityType[]> = {
  enquiries: ["enquiry_received", "enquiry_matched"],
  replies: ["reply_sent", "manual_reply_sent", "draft_failed"],
  approvals: ["draft_approved", "draft_escalated", "draft_edited", "draft_generated"],
  leads: ["lead_created", "lead_updated", "lead_status_changed", "lead_note_added"],
  limits: ["quota_blocked"],
};

export function activityGroupOf(type: ActivityType): Exclude<ActivityGroup, "all"> | null {
  for (const [group, types] of Object.entries(GROUP_TYPES)) {
    if (types.includes(type)) return group as Exclude<ActivityGroup, "all">;
  }
  return null;
}

export function filterActivity(
  state: WorkspaceState,
  group: ActivityGroup,
  query: string
): ActivityEvent[] {
  const q = query.trim().toLowerCase();

  return scopedActivity(state)
    .filter((event) => {
      if (group === "all") return true;
      return activityGroupOf(event.type) === group;
    })
    .filter((event) => {
      if (!q) return true;
      return (
        event.title.toLowerCase().includes(q) ||
        (event.detail ?? "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function activityGroupCounts(
  state: WorkspaceState
): Record<ActivityGroup, number> {
  const events = scopedActivity(state);
  const counts = { all: events.length } as Record<ActivityGroup, number>;
  for (const group of ACTIVITY_GROUPS) {
    if (group.id === "all") continue;
    counts[group.id] = events.filter((event) => activityGroupOf(event.type) === group.id)
      .length;
  }
  return counts;
}

/** Where an activity event can take the owner, in link-priority order. */
export interface ActivityTargets {
  conversationId: string | null;
  leadId: string | null;
  customerId: string | null;
}

export function activityTargets(
  state: WorkspaceState,
  event: ActivityEvent
): ActivityTargets {
  const lead = event.leadId ? leadInScope(state, event.leadId) : null;
  const conversation =
    event.conversationId && conversationInScope(state, event.conversationId)
      ? conversationInScope(state, event.conversationId as string)
      : lead
        ? conversationInScope(state, lead.conversationId)
        : null;

  return {
    conversationId: conversation?.id ?? null,
    leadId: lead?.id ?? null,
    customerId: conversation?.customer.id ?? lead?.customerId ?? null,
  };
}
