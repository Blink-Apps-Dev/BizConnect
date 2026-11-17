/**
 * BizConnect — Milestone 1 domain model.
 *
 * Every entity carries a `businessId`. Today there is exactly one business
 * (Bloom Boutique), but every table/collection is already tenant-scoped so a
 * real backend can introduce `business_id` without a data migration.
 *
 * All timestamps are ISO-8601 strings so the whole workspace is JSON-safe and
 * can move from localStorage to an API without serialisation changes.
 */

import type {
  BusinessService,
  Campaign,
  EnquiryAttribution,
} from "./attribution";

export type ISODate = string;

export type { BusinessService, Campaign, EnquiryAttribution };

/* ------------------------------------------------------------------ */
/* Channels                                                            */
/* ------------------------------------------------------------------ */

export type Platform = "instagram" | "whatsapp" | "facebook" | "web";

export const PLATFORM_LABELS: Record<Platform, string> = {
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  facebook: "Facebook",
  web: "Website chat",
};

/**
 * Every inbound channel in this milestone is a simulation, never a real API.
 *
 * The badge describes the *channel* a message came from (Instagram,
 * WhatsApp, Facebook, website chat are not connected), so it stays on inbound
 * enquiries and conversations. It must never be attached to the owner's own
 * reply: that reply is recorded inside BizConnect, not simulated.
 */
export const SIMULATED_LABEL = "SIMULATED" as const;

/**
 * Replies are recorded inside BizConnect only.
 *
 * No platform API is connected, so an approved or hand-written reply is
 * stored in the workspace (the Community record) and transmitted nowhere.
 * Reply wording must therefore say "recorded", never "sent", and must not
 * claim an external delivery that never happened.
 */
export const RECORDED_IN_BIZCONNECT = "Recorded in BizConnect only" as const;

/**
 * The one sentence that describes what happened to a reply, used by the
 * Inbox, the Activity feed, approval messages and notifications so they can
 * never drift apart.
 */
export function replyRecordedNote(platform: Platform): string {
  return `${RECORDED_IN_BIZCONNECT} · not sent to ${PLATFORM_LABELS[platform]}.`;
}

/* ------------------------------------------------------------------ */
/* Business + knowledge base                                           */
/* ------------------------------------------------------------------ */

export interface Business {
  id: string;
  name: string;
  handle: string;
  category: string;
  city: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface StoreHours {
  open: string;
  close: string;
}

export interface BusinessProfile {
  id: string;
  businessId: string;
  ownerName: string;
  ownerRole: string;
  storeType: string;
  tagline: string;
  phoneMasked: string;
  email: string;
  city: string;
  region: string;
  currency: "INR";
  hours: StoreHours;
  days: string;
  updatedAt: ISODate;
}

export type ProductStock = "in_stock" | "low_stock" | "out_of_stock";

export interface Product {
  id: string;
  businessId: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  priceInr: number;
  sizes: string[];
  fitNote: string;
  stock: ProductStock;
  imageUrl?: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export type PolicyKind =
  | "delivery"
  | "returns"
  | "exchanges"
  | "payment"
  | "hours"
  | "discounts"
  | "support"
  | "faq";

export interface BusinessPolicy {
  id: string;
  businessId: string;
  kind: PolicyKind;
  title: string;
  summary: string;
  details: string[];
  updatedAt: ISODate;
}

/* ------------------------------------------------------------------ */
/* Inbox                                                               */
/* ------------------------------------------------------------------ */

export interface Customer {
  id: string;
  name: string;
  handle: string;
  city?: string;
  /** Never store a real phone number in the demo — masked demo value only. */
  phoneMasked?: string;
  avatarUrl?: string | null;
}

export type EnquiryIntent =
  | "price"
  | "sizes"
  | "delivery"
  | "returns"
  | "discount"
  | "stock"
  | "payment"
  | "hours"
  | "support"
  | "unknown";

/**
 * Customer identity.
 *
 * There is no shared customer database: a customer is recognised by the
 * identity we already hold for them — the workspace id, their handle and the
 * masked contact. Matching reuses the record already on file instead of
 * creating a second identity for the same person.
 */
export function normaliseHandle(handle?: string | null): string {
  return (handle ?? "").trim().toLowerCase().replace(/^@/, "");
}

export function normaliseContact(contact?: string | null): string {
  return (contact ?? "").trim().toLowerCase().replace(/\s+/g, "");
}

export const INTENT_LABELS: Record<EnquiryIntent, string> = {
  price: "Price enquiry",
  sizes: "Size / fit question",
  delivery: "Delivery question",
  returns: "Return or exchange",
  discount: "Discount request",
  stock: "Stock availability",
  payment: "Payment method",
  hours: "Store hours",
  support: "General support",
  unknown: "Needs owner review",
};

export type ConversationStatus = "open" | "resolved";

export interface Conversation {
  id: string;
  businessId: string;
  customer: Customer;
  platform: Platform;
  /** The inbox must never imply a real platform message was received. */
  label: typeof SIMULATED_LABEL;
  status: ConversationStatus;
  needsReply: boolean;
  escalated: boolean;
  escalationReason?: string | null;
  unread: number;
  intent?: EnquiryIntent;
  confidence?: number;
  interestedProductId?: string | null;
  /** Community post, comment, campaign, product or service this came from. */
  attribution?: EnquiryAttribution | null;
  leadId?: string | null;
  lastMessageAt: ISODate;
  createdAt: ISODate;
}

export type MessageDirection = "inbound" | "outbound" | "system";

/**
 * How a conversation stands with the owner.
 *
 * `reply_recorded` means the reply is stored in BizConnect only — it was
 * never delivered to the channel. The status never claims a delivery.
 */
export type ReplyStatus =
  | "awaiting_reply"
  | "needs_reply"
  | "reply_recorded"
  | "escalated"
  | "resolved";

export const REPLY_STATUS_LABELS: Record<ReplyStatus, string> = {
  awaiting_reply: "Awaiting reply",
  needs_reply: "Needs reply",
  reply_recorded: "Reply recorded",
  escalated: "Escalated",
  resolved: "Resolved",
};

export interface Message {
  id: string;
  businessId: string;
  conversationId: string;
  direction: MessageDirection;
  authorName: string;
  body: string;
  platform: Platform;
  at: ISODate;
  /**
   * True only when the message came from (or was addressed to) a channel
   * that is not connected. Inbound enquiries are always simulated; an
   * outbound reply is recorded inside BizConnect and transmitted nowhere, so
   * it is never flagged as a simulated send.
   */
  simulated: boolean;
}

/* ------------------------------------------------------------------ */
/* AI drafts + approval                                                */
/* ------------------------------------------------------------------ */

export type KnowledgeSourceKind = "product" | "policy" | "profile" | "service";

export interface KnowledgeSource {
  kind: KnowledgeSourceKind;
  id: string;
  label: string;
  detail: string;
}

export type DraftStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "sent"
  | "escalated"
  | "rejected"
  | "failed";

export const DRAFT_STATUS_LABELS: Record<DraftStatus, string> = {
  draft: "Draft",
  pending_approval: "Pending approval",
  approved: "Approved",
  sent: "Recorded (internal only)",
  escalated: "Escalated",
  rejected: "Rejected",
  failed: "Failed",
};

export interface AIReplyDraft {
  id: string;
  businessId: string;
  conversationId: string;
  body: string;
  intent: EnquiryIntent;
  confidence: number;
  summary: string;
  sources: KnowledgeSource[];
  status: DraftStatus;
  providerId: string;
  providerLabel: string;
  /** e.g. "deterministic-template" — never label templates as an LLM. */
  modelLabel: string;
  edited: boolean;
  requiresOwnerConfirmation: boolean;
  escalatedReason?: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Approval {
  id: string;
  businessId: string;
  draftId: string;
  conversationId: string;
  approvedBy: string;
  approvedAt: ISODate;
  note?: string;
}

/* ------------------------------------------------------------------ */
/* Leads                                                               */
/* ------------------------------------------------------------------ */

export type LeadStatus = "NEW" | "CONTACTED" | "QUALIFIED" | "WON" | "LOST";

export const LEAD_STAGES: LeadStatus[] = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "WON",
  "LOST",
];

/**
 * `WON` stays as the stored key so data written before M9.3 still reads;
 * the pipeline presents the stage as "Converted".
 */
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  QUALIFIED: "Qualified",
  WON: "Converted",
  LOST: "Lost",
};

export interface LeadNote {
  id: string;
  body: string;
  author: string;
  at: ISODate;
}

export interface Lead {
  id: string;
  businessId: string;
  conversationId: string;
  customerId: string;
  customerName: string;
  /** Masked demo contact — never a real phone number or email. */
  contact: string;
  source: Platform;
  interestedProductId?: string | null;
  /** Service the customer asked about, when the enquiry was about one. */
  serviceId?: string | null;
  /** Where the customer came from — preserved from the conversation. */
  attribution?: EnquiryAttribution | null;
  intent: EnquiryIntent;
  potentialValueInr?: number | null;
  status: LeadStatus;
  owner: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  lastInteractionAt: ISODate;
  notes: LeadNote[];
}

/* ------------------------------------------------------------------ */
/* Activity + automation                                               */
/* ------------------------------------------------------------------ */

export type ActivityType =
  | "enquiry_received"
  | "enquiry_matched"
  | "ai_analyzed"
  | "knowledge_retrieved"
  | "draft_generated"
  | "draft_regenerated"
  | "draft_edited"
  | "draft_approved"
  | "reply_sent"
  | "manual_reply_sent"
  | "draft_escalated"
  | "draft_rejected"
  | "draft_failed"
  | "lead_created"
  | "lead_updated"
  | "lead_status_changed"
  | "lead_note_added"
  | "quota_blocked"
  | "profile_updated"
  | "workspace_reset";

export type ActivityActor = "system" | "ai" | "owner" | "customer";

export interface ActivityEvent {
  id: string;
  businessId: string;
  at: ISODate;
  type: ActivityType;
  title: string;
  detail?: string;
  actor: ActivityActor;
  conversationId?: string;
  draftId?: string;
  leadId?: string;
  productId?: string;
}

export type AutomationStepStatus = "done" | "pending" | "failed";

export interface AutomationStep {
  id: string;
  label: string;
  detail?: string;
  at: ISODate;
  status: AutomationStepStatus;
}

export type AutomationRunStatus =
  | "awaiting_approval"
  | "completed"
  | "needs_human";

export interface AutomationRun {
  id: string;
  businessId: string;
  conversationId: string;
  status: AutomationRunStatus;
  startedAt: ISODate;
  finishedAt?: ISODate;
  steps: AutomationStep[];
}

/* ------------------------------------------------------------------ */
/* Demo scenarios                                                      */
/* ------------------------------------------------------------------ */

export interface EnquiryScenario {
  id: string;
  label: string;
  description: string;
  customer: Customer;
  platform: Platform;
  message: string;
  minutesAgo: number;
  expectedIntent: EnquiryIntent;
  /** Touchpoint the enquiry came from — Community, campaign, product, service. */
  attribution?: EnquiryAttribution | null;
}

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

/**
 * Read state for one notification.
 *
 * A notification is *derived* from an `ActivityEvent` — its id is the event id
 * — so this store only holds the read marks. There is no notification table to
 * duplicate: an event can only ever produce one notification.
 */
export interface NotificationRead {
  /** Same id as the ActivityEvent this notification came from. */
  id: string;
  readAt: ISODate;
}

/* ------------------------------------------------------------------ */
/* Workspace                                                           */
/* ------------------------------------------------------------------ */

export interface WorkspaceUsage {
  /** Local calendar day, e.g. "2026-11-13". */
  dayKey: string;
  aiDrafts: number;
}

export interface WorkspaceState {
  version: number;
  business: Business;
  profile: BusinessProfile;
  products: Product[];
  policies: BusinessPolicy[];
  services: BusinessService[];
  campaigns: Campaign[];
  conversations: Conversation[];
  messages: Message[];
  drafts: AIReplyDraft[];
  approvals: Approval[];
  leads: Lead[];
  activity: ActivityEvent[];
  /** Read marks for the notifications derived from `activity`. */
  notifications: NotificationRead[];
  runs: AutomationRun[];
  usage: WorkspaceUsage;
}
