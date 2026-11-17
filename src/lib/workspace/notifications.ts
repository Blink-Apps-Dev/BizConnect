import type {
  ActivityActor,
  ActivityEvent,
  ActivityType,
  WorkspaceState,
} from "../domain/types";

/**
 * Notifications derived from the workspace event log.
 *
 * There is no notification store to keep in sync: every notification is one
 * `ActivityEvent`, so its id doubles as the notification id. That makes a
 * duplicate notification for the same event impossible, and read state is just
 * a mark against that id (see `WorkspaceState.notifications`). A notification
 * never claims delivery anywhere — it reports what happened inside BizConnect.
 */

export type NotificationTone =
  | "indigo"
  | "emerald"
  | "amber"
  | "rose"
  | "violet"
  | "slate";

export interface WorkspaceNotification {
  /** Same id as the activity event this was derived from. */
  id: string;
  at: string;
  type: ActivityType;
  title: string;
  detail?: string;
  actor: ActivityActor;
  tone: NotificationTone;
  unread: boolean;
  conversationId: string | null;
  leadId: string | null;
  customerId: string | null;
}

/**
 * Owner-relevant events only. Draft edits, generation and knowledge lookups
 * are working noise inside a single enquiry — the enquiry event already tells
 * the owner a draft is waiting.
 */
export const NOTIFIABLE_ACTIVITY_TYPES: ReadonlySet<ActivityType> = new Set<ActivityType>([
  "enquiry_received",
  "enquiry_matched",
  "reply_sent",
  "manual_reply_sent",
  "draft_approved",
  "draft_escalated",
  "draft_failed",
  "lead_created",
  "lead_status_changed",
  "lead_note_added",
  "quota_blocked",
]);

export const NOTIFICATION_TONES: Partial<Record<ActivityType, NotificationTone>> = {
  enquiry_received: "indigo",
  enquiry_matched: "violet",
  reply_sent: "emerald",
  manual_reply_sent: "emerald",
  draft_approved: "emerald",
  draft_escalated: "rose",
  draft_failed: "rose",
  lead_created: "indigo",
  lead_status_changed: "amber",
  lead_note_added: "slate",
  quota_blocked: "amber",
};

export function isNotifiableEvent(event: ActivityEvent): boolean {
  return NOTIFIABLE_ACTIVITY_TYPES.has(event.type);
}

/** Events of the active business that deserve a notification, newest first. */
export function notifiableEvents(state: WorkspaceState): ActivityEvent[] {
  const seen = new Set<string>();
  const rows: ActivityEvent[] = [];

  for (const event of state.activity) {
    // Business isolation: another business's event can never raise a mark here.
    if (event.businessId !== state.business.id) continue;
    if (!isNotifiableEvent(event)) continue;
    // Defensive dedupe: the same id is never surfaced twice.
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    rows.push(event);
  }

  return rows.sort((a, b) => b.at.localeCompare(a.at));
}

export function notificationEventIds(state: WorkspaceState): string[] {
  return notifiableEvents(state).map((event) => event.id);
}

function customerForEvent(
  state: WorkspaceState,
  event: ActivityEvent
): string | null {
  if (event.conversationId) {
    const conversation = state.conversations.find(
      (c) => c.id === event.conversationId
    );
    if (conversation) return conversation.customer.id;
  }
  if (event.leadId) {
    const lead = state.leads.find((l) => l.id === event.leadId);
    if (lead) return lead.customerId;
  }
  return null;
}

export function buildNotification(
  state: WorkspaceState,
  event: ActivityEvent,
  readIds: ReadonlySet<string>
): WorkspaceNotification {
  const lead = event.leadId
    ? state.leads.find((l) => l.id === event.leadId)
    : undefined;
  const conversationId = event.conversationId ?? lead?.conversationId ?? null;

  return {
    id: event.id,
    at: event.at,
    type: event.type,
    title: event.title,
    detail: event.detail,
    actor: event.actor,
    tone: NOTIFICATION_TONES[event.type] ?? "slate",
    unread: !readIds.has(event.id),
    conversationId,
    leadId: event.leadId ?? lead?.id ?? null,
    customerId: customerForEvent(state, event),
  };
}

/** The notification list, newest first, with read state applied. */
export function workspaceNotifications(
  state: WorkspaceState,
  limit = 30
): WorkspaceNotification[] {
  const readIds = new Set(
    state.notifications.filter((mark) => Boolean(mark.readAt)).map((mark) => mark.id)
  );
  return notifiableEvents(state)
    .slice(0, Math.max(0, limit))
    .map((event) => buildNotification(state, event, readIds));
}

export function unreadNotificationCount(state: WorkspaceState): number {
  const readIds = new Set(state.notifications.map((mark) => mark.id));
  return notifiableEvents(state).filter((event) => !readIds.has(event.id)).length;
}
