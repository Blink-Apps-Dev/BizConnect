"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  History,
  Inbox,
  Link2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import { useWorkspace } from "@/lib/workspace/store";
import { useApp } from "@/app/context/AppContext";
import {
  DRAFT_STATUS_LABELS,
  INTENT_LABELS,
  LEAD_STATUS_LABELS,
  PLATFORM_LABELS,
  REPLY_STATUS_LABELS,
  SIMULATED_LABEL,
  replyRecordedNote,
  type Conversation,
  type Platform,
  type ReplyStatus,
} from "@/lib/domain/types";
import { ATTRIBUTION_KIND_LABELS } from "@/lib/domain/attribution";
import {
  INBOX_FILTERS,
  activityForEntity,
  customerHistory,
  filterConversations,
  hasRecordedReply,
  inboxCounts,
  lastMessageFor,
  lastReplyFor,
  latestDraftForConversation,
  leadForConversation,
  messagesForConversation,
  productFor,
  replyStatusFor,
  runForConversation,
  scopedConversations,
  serviceFor,
  type InboxFilter,
} from "@/lib/workspace/selectors";
import { ENQUIRY_SCENARIOS } from "@/lib/workspace/scenarios";
import { formatInr, formatRelative, truncate } from "@/lib/domain/format";
import { Avatar, Badge, Button, Card, Pill, TextArea } from "@/components/ui";
import { LiveEnquiriesSection } from "@/app/components/enquiries/LiveEnquiriesSection";
import { WorkspaceTabs } from "./WorkspaceTabs";

/* ------------------------------------------------------------------ */
/* Channel status                                                     */
/* ------------------------------------------------------------------ */

/**
 * Channel status wording.
 *
 * Every channel in this milestone is unconnected: Instagram, WhatsApp,
 * Facebook and the website chat are simulations, so the SIMULATED badge
 * stays exactly where it was — on the channel the enquiry came from.
 *
 * What is *not* simulated is where the owner's reply lives. Replies are
 * recorded inside BizConnect only and transmitted nowhere, so the reply
 * records carry the Milestone 8.1 wording instead of a SIMULATED badge.
 */
function channelStatus(platform: Platform): { label: string; detail: string } {
  return {
    label: `${PLATFORM_LABELS[platform]} · ${SIMULATED_LABEL}`,
    detail: `${PLATFORM_LABELS[platform]} is not connected to BizConnect. Nothing is fetched from it and no message is ever sent to it.`,
  };
}

const REPLY_STATUS_TONES: Record<ReplyStatus, "slate" | "indigo" | "emerald" | "rose"> = {
  awaiting_reply: "slate",
  needs_reply: "indigo",
  reply_recorded: "emerald",
  escalated: "rose",
  resolved: "slate",
};

/* ------------------------------------------------------------------ */
/* Small pieces                                                       */
/* ------------------------------------------------------------------ */

function ConversationRow({
  conversation,
  active,
  lastMessage,
  status,
  onSelect,
}: {
  conversation: Conversation;
  active: boolean;
  lastMessage?: string;
  status: ReplyStatus;
  onSelect: () => void;
}) {
  const channel = channelStatus(conversation.platform);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "true" : undefined}
      className={`w-full border-b border-border-subtle px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/45 ${
        active ? "bg-accent-soft" : "hover:bg-surface-raised"
      }`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <Avatar name={conversation.customer.name} src={conversation.customer.avatarUrl} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground-primary">
              {conversation.customer.name}
            </p>
            {conversation.unread > 0 && (
              <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                {conversation.unread}
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-foreground-muted">{conversation.customer.handle}</p>
          <p className="mt-1 truncate text-xs text-foreground-secondary">
            {lastMessage ? truncate(lastMessage, 70) : "No messages yet"}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Pill tone="amber" className="px-2 py-0.5 text-[10px]">
              {channel.label}
            </Pill>
            <Pill tone={REPLY_STATUS_TONES[status]} outline className="px-2 py-0.5 text-[10px]">
              {REPLY_STATUS_LABELS[status]}
            </Pill>
            {conversation.escalated && (
              <Pill tone="rose" className="px-2 py-0.5 text-[10px]">
                Owner approval
              </Pill>
            )}
            {conversation.leadId && (
              <Pill tone="emerald" className="px-2 py-0.5 text-[10px]">
                Lead
              </Pill>
            )}
            <span className="ml-auto shrink-0 text-[10px] text-foreground-faint">
              {formatRelative(conversation.lastMessageAt)}
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}

function MessageBubble({
  direction,
  author,
  body,
  at,
  platform,
}: {
  direction: "inbound" | "outbound" | "system";
  author: string;
  body: string;
  at: string;
  platform: Platform;
}) {
  if (direction === "system") {
    return (
      <p className="py-1 text-center text-[11px] text-foreground-muted">{body}</p>
    );
  }

  const inbound = direction === "inbound";

  return (
    <div className={`flex ${inbound ? "justify-start" : "justify-end"}`}>
      <div className={`max-w-[82%] min-w-0 ${inbound ? "" : "text-right"}`}>
        <div
          className={`whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
            inbound
              ? "border border-border bg-surface-raised text-foreground-primary"
              : "bg-accent text-white"
          }`}
        >
          {body}
        </div>
        <p className="mt-1 text-[10px] text-foreground-muted">
          {author} · {formatRelative(at)}
        </p>
        {inbound ? (
          <p className="text-[10px] font-medium text-warning-text">
            {PLATFORM_LABELS[platform]} · {SIMULATED_LABEL} — this enquiry was never fetched from{" "}
            {PLATFORM_LABELS[platform]}.
          </p>
        ) : (
          <p className="text-[10px] font-medium text-success-text">
            {replyRecordedNote(platform)}
          </p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Detail panels                                                      */
/* ------------------------------------------------------------------ */

function ConversationHeader({ conversation }: { conversation: Conversation }) {
  const { state, selectCustomer } = useWorkspace();
  const { setActiveView } = useApp();
  const channel = channelStatus(conversation.platform);
  const status = replyStatusFor(state, conversation);
  const history = customerHistory(state, conversation.customer);
  const attribution = conversation.attribution ?? null;
  const product = productFor(state, conversation.interestedProductId);
  const service = serviceFor(
    state,
    attribution?.kind === "service" ? attribution.refId : null
  );

  return (
    <Card className="p-4">
      <div className="flex min-w-0 items-start gap-3">
        <Avatar
          name={conversation.customer.name}
          src={conversation.customer.avatarUrl}
          size="md"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-base font-bold text-foreground-primary">
              {conversation.customer.name}
            </h2>
            <span className="min-w-0 truncate text-xs text-foreground-muted">{conversation.customer.handle}</span>
            {conversation.customer.city && (
              <span className="text-xs text-foreground-faint">{conversation.customer.city}</span>
            )}
            {history.returning && (
              <Pill tone="violet" className="px-2 py-0.5 text-[10px]">
                Returning customer
              </Pill>
            )}
            <button
              type="button"
              onClick={() => {
                selectCustomer(conversation.customer.id);
                setActiveView("customers");
              }}
              className="ml-auto shrink-0 rounded text-[11px] font-semibold text-accent-text transition-colors hover:text-accent hover:focus-visible:outline-none hover:focus-visible:ring-2 hover:focus-visible:ring-accent/40"
            >
              Customer profile
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Pill tone="amber" className="px-2 py-0.5 text-[10px]">{channel.label}</Pill>
            <Pill tone={REPLY_STATUS_TONES[status]} outline className="px-2 py-0.5 text-[10px]">
              {REPLY_STATUS_LABELS[status]}
            </Pill>
            {conversation.intent && (
              <Pill tone="indigo" outline className="px-2 py-0.5 text-[10px]">
                {INTENT_LABELS[conversation.intent]}
                {conversation.confidence
                  ? ` · ${Math.round(conversation.confidence * 100)}%`
                  : ""}
              </Pill>
            )}
            {conversation.escalated && (
              <Pill tone="rose" className="px-2 py-0.5 text-[10px]">
                Owner approval
              </Pill>
            )}
            <Pill tone="slate" outline className="px-2 py-0.5 text-[10px]">
              {conversation.status === "open" ? "Open" : "Resolved"}
            </Pill>
          </div>

          {conversation.escalated && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-danger-border bg-danger-soft px-3 py-2.5">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-danger-text" />
              <p className="min-w-0 text-xs leading-relaxed text-danger-text">
                <span className="font-semibold">
                  Sensitive enquiry — owner confirmation required.{" "}
                </span>
                {conversation.escalationReason ?? "This enquiry was escalated for review."}
              </p>
            </div>
          )}

          <div className="mt-3 grid min-w-0 gap-2 text-[11px] text-foreground-muted sm:grid-cols-2">
            <p className="flex min-w-0 items-start gap-1.5">
              <Link2 size={12} className="mt-0.5 shrink-0 text-foreground-faint" />
              <span className="min-w-0">
                <span className="font-semibold text-foreground-secondary">Came from: </span>
                {attribution
                  ? `${ATTRIBUTION_KIND_LABELS[attribution.kind]} · ${attribution.label}`
                  : ATTRIBUTION_KIND_LABELS.direct}
                {attribution?.campaign ? ` · ${attribution.campaign}` : ""}
                {product ? ` · ${product.name}` : ""}
                {service ? ` · ${service.name}` : ""}
              </span>
            </p>
            <p className="flex min-w-0 items-start gap-1.5">
              <History size={12} className="mt-0.5 shrink-0 text-foreground-faint" />
              <span className="min-w-0">
                <span className="font-semibold text-foreground-secondary">History: </span>
                {history.enquiries} enquir{history.enquiries === 1 ? "y" : "ies"} ·{" "}
                {history.conversations} thread{history.conversations === 1 ? "" : "s"} ·{" "}
                {history.leads} lead{history.leads === 1 ? "" : "s"}
                {history.firstSeenAt
                  ? ` · first seen ${formatRelative(history.firstSeenAt)}`
                  : ""}
              </span>
            </p>
          </div>

          <p className="mt-2 text-[11px] leading-relaxed text-foreground-muted">{channel.detail}</p>
          <p className="mt-1 text-[11px] font-medium text-success-text">
            {replyRecordedNote(conversation.platform)}
          </p>
        </div>
      </div>
    </Card>
  );
}

function DraftPanel({ conversationId }: { conversationId: string }) {
  const {
    state,
    generateDraft,
    editDraft,
    approveDraft,
    escalateDraft,
    rejectDraft,
    analysingConversationId,
  } = useWorkspace();
  const draft = latestDraftForConversation(state, conversationId);
  const conversation = state.conversations.find((c) => c.id === conversationId);
  const replyRecorded = conversation ? hasRecordedReply(state, conversationId) : false;
  const [body, setBody] = useState("");
  const [reason, setReason] = useState("");
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setBody(draft?.body ?? "");
    setDirty(false);
  }, [draft?.id, draft?.updatedAt]);

  if (!draft) {
    return (
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground-primary">No AI draft yet</p>
            <p className="mt-0.5 text-xs leading-relaxed text-foreground-muted">
              Generate a grounded draft from the business catalogue, services and policies. It
              stays a draft until you approve it.
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="shrink-0"
            onClick={() => void generateDraft(conversationId)}
            loading={analysingConversationId === conversationId}
            disabled={replyRecorded}
          >
            <Sparkles size={14} />
            Generate draft
          </Button>
        </div>
        {replyRecorded && (
          <p className="mt-2 text-[11px] leading-relaxed text-foreground-muted">
            A reply for this enquiry is already recorded. A new draft is generated once the
            customer writes again.
          </p>
        )}
      </Card>
    );
  }

  const recorded = draft.status === "sent";
  const editable = !recorded;

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-foreground-primary">AI reply draft</p>
            <Badge
              variant={
                recorded
                  ? "success"
                  : draft.status === "escalated"
                    ? "destructive"
                    : draft.status === "rejected"
                      ? "outline"
                      : "warning"
              }
            >
              {DRAFT_STATUS_LABELS[draft.status]}
            </Badge>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-foreground-muted">{draft.summary}</p>
          <p className="mt-1 text-[11px] text-foreground-faint">
            {draft.providerLabel} · {draft.modelLabel} ·{" "}
            {Math.round(draft.confidence * 100)}% confidence
            {draft.edited ? " · edited by the owner" : ""}
          </p>
        </div>
        <Button
          size="xs"
          variant="ghost"
          className="shrink-0"
          onClick={() => void generateDraft(conversationId)}
          loading={analysingConversationId === conversationId}
          disabled={replyRecorded}
          title={
            replyRecorded
              ? "A reply is already recorded for this enquiry"
              : "Regenerate the draft (the previous draft is closed)"
          }
        >
          <RefreshCw size={13} />
          Regenerate
        </Button>
      </div>

      {draft.escalatedReason && (
        <div className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-soft px-3 py-2.5">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-danger-text" />
          <p className="min-w-0 text-xs leading-relaxed text-danger-text">
            <span className="font-semibold">Owner confirmation required. </span>
            {draft.escalatedReason}
          </p>
        </div>
      )}

      {draft.sources.length > 0 && (
        <div className="rounded-xl border border-border bg-surface-sunken p-3">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-muted">
            Knowledge sources used for this draft
          </p>
          <div className="space-y-2">
            {draft.sources.map((source) => (
              <div key={`${source.kind}-${source.id}`} className="flex min-w-0 items-start gap-2">
                <Badge variant="outline" className="mt-0.5 shrink-0 text-[9px]">
                  {source.kind.toUpperCase()}
                </Badge>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-foreground-primary">{source.label}</p>
                  <p className="break-words text-[10px] leading-relaxed text-foreground-muted">{source.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <TextArea
        rows={5}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          setDirty(true);
        }}
        readOnly={!editable}
        aria-label="AI reply draft"
        className="text-[13px]"
      />

      {editable && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={replyRecorded}
              onClick={() => {
                if (dirty) editDraft(draft.id, body);
                approveDraft(draft.id);
              }}
              title={
                replyRecorded
                  ? "A reply is already recorded for this enquiry"
                  : "Record this reply inside BizConnect"
              }
            >
              <Check size={14} />
              Approve &amp; record
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (dirty) editDraft(draft.id, body);
                escalateDraft(draft.id, reason);
                setReason("");
              }}
            >
              <AlertTriangle size={14} />
              Escalate
            </Button>
            <Button size="sm" variant="ghost" onClick={() => rejectDraft(draft.id)}>
              <X size={14} />
              Reject
            </Button>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for escalation (optional)"
              aria-label="Reason for escalation"
              className="min-w-[180px] flex-1 rounded-xl border border-border bg-surface-sunken px-3 py-1.5 text-xs text-foreground-primary transition-colors placeholder:text-foreground-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            />
          </div>
          {replyRecorded && (
            <p className="text-[11px] leading-relaxed text-warning-text">
              A reply for this enquiry is already recorded. Wait for a new message before
              recording another one.
            </p>
          )}
        </>
      )}

      {recorded && (
        <p className="flex items-start gap-1.5 text-[11px] font-medium text-success-text">
          <ShieldCheck size={12} className="mt-0.5 shrink-0" />
          <span>
            {DRAFT_STATUS_LABELS.sent} —{" "}
            {replyRecordedNote(
              state.conversations.find((c) => c.id === draft.conversationId)?.platform ?? "instagram"
            )}
          </span>
        </p>
      )}

      {draft.status === "rejected" && (
        <p className="text-[11px] leading-relaxed text-foreground-muted">
          This draft was rejected and the enquiry is still open. Edit it or regenerate a new
          draft.
        </p>
      )}
    </Card>
  );
}

function ManualReplyPanel({ conversationId }: { conversationId: string }) {
  const { state, sendManualReply } = useWorkspace();
  const conversation = state.conversations.find((c) => c.id === conversationId);
  const lastReply = lastReplyFor(state, conversationId);
  const [reply, setReply] = useState("");

  if (!conversation) return null;

  const duplicate = Boolean(
    lastReply && reply.trim() && lastReply.body.trim() === reply.trim()
  );

  return (
    <Card className="p-4 space-y-2">
      <p className="text-sm font-semibold text-foreground-primary">Record a reply</p>
      <p className="text-[11px] leading-relaxed text-foreground-muted">
        Your reply is written to the BizConnect record only. It is not transmitted to{" "}
        {PLATFORM_LABELS[conversation.platform]}.
      </p>
      <TextArea
        rows={3}
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        placeholder="Write your reply…"
        aria-label="Manual reply"
        className="text-[13px]"
      />
      {duplicate && (
        <p className="text-[11px] leading-relaxed text-warning-text">
          This is the same reply that is already recorded — it will not be recorded twice.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={!reply.trim() || duplicate}
          onClick={() => {
            sendManualReply(conversationId, reply);
            setReply("");
          }}
        >
          <Send size={14} />
          Record reply
        </Button>
        <span className="min-w-0 text-[11px] text-success-text">
          Recorded in BizConnect only · not sent to {PLATFORM_LABELS[conversation.platform]}
        </span>
      </div>
    </Card>
  );
}

function LeadPanel({ conversationId }: { conversationId: string }) {
  const { state, setLeadStatus, addLeadNote, selectLead, selectCustomer } = useWorkspace();
  const { setActiveView } = useApp();
  const lead = leadForConversation(state, conversationId);
  const [note, setNote] = useState("");

  if (!lead) {
    return (
      <Card className="p-4">
        <p className="text-xs leading-relaxed text-foreground-muted">
          No lead yet. A lead is created when an approved reply or a manual reply is recorded.
        </p>
      </Card>
    );
  }

  const stages = ["NEW", "CONTACTED", "QUALIFIED", "WON", "LOST"] as const;
  const product = productFor(state, lead.interestedProductId);
  const service = serviceFor(state, lead.serviceId);
  const attribution = lead.attribution ?? null;

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-foreground-primary">Lead</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              selectLead(lead.id);
              setActiveView("leads");
            }}
            className="rounded text-[11px] font-semibold text-accent-text transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            Open in Leads
          </button>
          <Pill tone="emerald" className="px-2 py-0.5 text-[10px]">{LEAD_STATUS_LABELS[lead.status]}</Pill>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          selectCustomer(lead.customerId);
          setActiveView("customers");
        }}
        className="block rounded text-[11px] font-semibold text-accent-text transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        Customer profile
      </button>

      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
        {[
          { label: "Customer", value: lead.customerName },
          { label: "Channel", value: `${PLATFORM_LABELS[lead.source]} · ${SIMULATED_LABEL}` },
          { label: "Intent", value: INTENT_LABELS[lead.intent] },
          { label: "Potential", value: formatInr(lead.potentialValueInr) },
          { label: "Product", value: product?.name ?? "—" },
          { label: "Service", value: service?.name ?? "—" },
        ].map((item) => (
          <div key={item.label} className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken p-2.5">
            <p className="text-[10px] text-foreground-muted">{item.label}</p>
            <p className="mt-0.5 break-words font-medium text-foreground-primary">{item.value}</p>
          </div>
        ))}
      </div>

      <p className="flex min-w-0 items-start gap-1.5 text-[11px] leading-relaxed text-foreground-muted">
        <Link2 size={12} className="mt-0.5 shrink-0 text-foreground-faint" />
        <span>
          <span className="font-semibold text-foreground-secondary">Attribution: </span>
          {attribution
            ? `${ATTRIBUTION_KIND_LABELS[attribution.kind]} · ${attribution.label}`
            : ATTRIBUTION_KIND_LABELS.direct}
          {attribution?.campaign ? ` · ${attribution.campaign}` : ""}
        </span>
      </p>

      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label="Lead stage"
      >
        {stages.map((stage) => (
          <button
            key={stage}
            type="button"
            onClick={() => setLeadStatus(lead.id, stage)}
            aria-pressed={lead.status === stage}
            className={`rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
              lead.status === stage
                ? "border-accent bg-accent-soft text-accent-text"
                : "border-border text-foreground-muted hover:border-border-strong hover:bg-surface-raised hover:text-foreground-secondary"
            }`}
          >
            {LEAD_STATUS_LABELS[stage]}
          </button>
        ))}
      </div>

      {lead.notes.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-border-subtle bg-surface-sunken p-3">
          {lead.notes.map((entry) => (
            <p key={entry.id} className="text-[11px] leading-relaxed text-foreground-muted">
              <span className="font-semibold text-foreground-secondary">{entry.author}:</span>{" "}
              {entry.body}
            </p>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Add a follow-up note"
          aria-label="Follow-up note"
          className="min-w-0 flex-1 rounded-xl border border-border bg-surface-sunken px-3 py-1.5 text-xs text-foreground-primary transition-colors placeholder:text-foreground-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
        />
        <Button
          size="xs"
          variant="secondary"
          disabled={!note.trim()}
          onClick={() => {
            addLeadNote(lead.id, note);
            setNote("");
          }}
        >
          Add note
        </Button>
      </div>
    </Card>
  );
}

function ActivityPanel({ conversationId }: { conversationId: string }) {
  const { state } = useWorkspace();
  const { setActiveView } = useApp();
  const events = activityForEntity(state, { conversationId });
  const run = runForConversation(state, conversationId);

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-foreground-primary">Activity</p>
        <button
          type="button"
          onClick={() => setActiveView("activity")}
          className="rounded text-[11px] font-semibold text-accent-text transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          View all
        </button>
      </div>

      {run && (
        <div className="rounded-xl border border-border bg-surface-sunken p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-foreground-muted">
            Automation run · {run.status.replace("_", " ")}
          </p>
          <ol className="mt-2 space-y-1.5">
            {run.steps.map((step) => (
              <li key={step.id} className="flex min-w-0 items-start gap-2 text-xs">
                <ChevronRight size={13} className="mt-0.5 shrink-0 text-foreground-faint" />
                <span className="min-w-0 leading-relaxed text-foreground-muted">
                  <span className="font-medium text-foreground-primary">{step.label}</span>
                  {step.detail ? ` — ${step.detail}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {events.length === 0 ? (
        <p className="text-xs leading-relaxed text-foreground-muted">
          No activity has been logged for this conversation yet.
        </p>
      ) : (
        <ol className="space-y-2">
          {events.map((event) => (
            <li key={event.id} className="border-l-2 border-border pl-3">
              <p className="text-xs font-medium text-foreground-primary">{event.title}</p>
              {event.detail && (
                <p className="mt-0.5 text-[11px] leading-relaxed text-foreground-muted">{event.detail}</p>
              )}
              <p className="mt-0.5 text-[10px] text-foreground-faint">{formatRelative(event.at)}</p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Owner workflow                                                     */
/* ------------------------------------------------------------------ */

type WorkflowState = "done" | "waiting" | "needs-owner" | "empty";

const WORKFLOW_TONES: Record<WorkflowState, string> = {
  done: "border-success-border bg-success-soft text-success-text",
  waiting: "border-border bg-surface-sunken text-foreground-muted",
  "needs-owner": "border-warning-border bg-warning-soft text-warning-text",
  empty: "border-border bg-surface-sunken text-foreground-faint",
};

function OwnerWorkflowStrip({ conversation }: { conversation: Conversation }) {
  const { state } = useWorkspace();
  const messages = messagesForConversation(state, conversation.id);
  const draft = latestDraftForConversation(state, conversation.id);
  const lead = leadForConversation(state, conversation.id);
  const activity = activityForEntity(state, { conversationId: conversation.id });
  const replyRecorded = hasRecordedReply(state, conversation.id);
  const status = replyStatusFor(state, conversation);

  const steps: Array<{ label: string; note: string; state: WorkflowState }> = [
    {
      label: "Enquiry",
      note: messages.some((message) => message.direction === "inbound")
        ? "Received"
        : "No inbound message",
      state: messages.some((message) => message.direction === "inbound") ? "done" : "empty",
    },
    {
      label: "Review",
      note: conversation.status === "open" ? "Thread open" : "Thread resolved",
      state: "done",
    },
    {
      label: "Knowledge draft",
      note: draft ? DRAFT_STATUS_LABELS[draft.status] : "No draft",
      state: draft ? (draft.sources.length > 0 ? "done" : "waiting") : "empty",
    },
    {
      label: "Owner approval",
      note: replyRecorded
        ? "Reply recorded"
        : status === "escalated"
          ? "Owner decision needed"
          : draft
            ? "Awaiting decision"
            : "Draft needed",
      state: replyRecorded ? "done" : status === "escalated" ? "needs-owner" : "waiting",
    },
    {
      label: "Lead",
      note: lead ? LEAD_STATUS_LABELS[lead.status] : "Opens after a reply",
      state: lead ? "done" : "empty",
    },
    {
      label: "Activity",
      note: activity.length === 0 ? "No events" : `${activity.length} event${activity.length === 1 ? "" : "s"}`,
      state: activity.length === 0 ? "empty" : "done",
    },
  ];

  return (
    <section
      aria-label="Owner workflow progress"
      className="rounded-2xl border border-border bg-surface p-2 shadow-card"
    >
      <ol className="flex gap-1.5 overflow-x-auto pb-0.5">
        {steps.map((step, index) => (
          <li
            key={step.label}
            className={`flex min-w-[9rem] shrink-0 items-center gap-2 rounded-xl border px-2.5 py-2 ${WORKFLOW_TONES[step.state]}`}
          >
            <span className="text-[10px] font-bold tabular-nums opacity-70">{index + 1}</span>
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-semibold">{step.label}</span>
              <span className="block truncate text-[10px] opacity-80">{step.note}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* View                                                               */
/* ------------------------------------------------------------------ */

type InboxSource = "demo" | "live";

/**
 * The Inbox is one surface with two record stores. The demo workspace is this
 * browser's seeded CRM; the live source is what the API returns for a business
 * on the signed-in account. Keeping the choice visible is what stops a demo
 * thread from being mistaken for a stored enquiry.
 */
function InboxSourceSwitch({
  source,
  onPick,
}: {
  source: InboxSource;
  onPick: (source: InboxSource) => void;
}) {
  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface-sunken p-1"
      role="group"
      aria-label="Inbox source"
    >
      {(
        [
          { id: "demo", label: "Demo workspace" },
          { id: "live", label: "Live business" },
        ] as const
      ).map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={source === option.id}
          onClick={() => onPick(option.id)}
          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
            source === option.id
              ? "bg-accent text-white shadow-elevated"
              : "text-foreground-muted hover:bg-surface-raised hover:text-foreground-secondary"
          }`}
        >
          {option.label}
        </button>
      ))}
      <span className="ml-auto pr-1 text-[10px] text-foreground-muted">
        {source === "demo" ? "this browser" : "your account"}
      </span>
    </div>
  );
}

export function InboxView() {
  const {
    state,
    plan,
    aiDraftsRemaining,
    leadsRemaining,
    notice,
    dismissNotice,
    focusConversationId,
    selectConversation,
    introduceEnquiry,
    resetWorkspace,
  } = useWorkspace();

  const [source, setSource] = useState<InboxSource>("demo");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [query, setQuery] = useState("");
  const [scenarioId, setScenarioId] = useState(ENQUIRY_SCENARIOS[0].id);

  const counts = useMemo(() => inboxCounts(state), [state]);
  const conversations = useMemo(
    () => filterConversations(state, filter, query),
    [state, filter, query]
  );

  const selected =
    conversations.find((c) => c.id === focusConversationId) ?? conversations[0] ?? null;

  const messages = selected ? messagesForConversation(state, selected.id) : [];

  if (source === "live") {
    return (
      <div className="h-[calc(100dvh-3.5rem)] min-w-0 overflow-y-auto bg-surface lg:h-screen">
        <LiveEnquiriesSection onBack={() => setSource("demo")} />
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-w-0 overflow-hidden bg-surface lg:h-screen">
      {/* List pane */}
      <aside
        className={`w-full shrink-0 flex-col overflow-hidden border-r border-border bg-surface md:w-80 lg:w-96 ${
          focusConversationId ? "hidden md:flex" : "flex"
        }`}
        aria-label="Conversation list"
      >
        <div className="border-b border-border-subtle px-3 pb-3 pt-3 sm:px-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised">
              <Inbox size={16} className="text-accent-text" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-base font-bold tracking-tight text-foreground-primary">
                Business Inbox
              </h1>
              <p className="text-[10px] text-foreground-muted">Owner workspace</p>
            </div>
            <Badge variant="outline" className="shrink-0">
              {plan.name}
            </Badge>
          </div>

          <InboxSourceSwitch source={source} onPick={setSource} />

          <div className="mt-2">
            <WorkspaceTabs />
          </div>

          <p className="mt-2 text-[11px] leading-relaxed text-foreground-muted">
            An internal BizConnect record. Every reply is stored here only — no external platform
            is connected and nothing is ever sent.
          </p>

          <dl className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
            <div className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken px-2.5 py-2">
              <dt className="truncate text-[10px] text-foreground-muted">AI left</dt>
              <dd className="mt-0.5 font-bold text-foreground-primary">{aiDraftsRemaining}</dd>
            </div>
            <div className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken px-2.5 py-2">
              <dt className="truncate text-[10px] text-foreground-muted">Leads left</dt>
              <dd className="mt-0.5 font-bold text-foreground-primary">{leadsRemaining}</dd>
            </div>
            <div className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken px-2.5 py-2">
              <dt className="truncate text-[10px] text-foreground-muted">Threads</dt>
              <dd className="mt-0.5 font-bold text-foreground-primary">
                {scopedConversations(state).length}/{plan.limits.conversations}
              </dd>
            </div>
          </dl>

          <div className="relative mt-3">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-foreground-muted"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customers and messages"
              aria-label="Search customers and messages"
              className="w-full rounded-xl border border-border bg-surface-sunken py-2 pl-9 pr-3 text-xs text-foreground-primary transition-colors placeholder:text-foreground-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            />
          </div>

          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="Inbox filters">
            {INBOX_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                aria-pressed={filter === item.id}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                  filter === item.id
                    ? "bg-accent text-white"
                    : "bg-surface-sunken text-foreground-muted hover:bg-surface-raised hover:text-foreground-secondary"
                }`}
              >
                {item.label}
                <span className="ml-1 opacity-75">{counts[item.id]}</span>
              </button>
            ))}
          </div>

          <div className="mt-3 flex gap-2">
            <select
              value={scenarioId}
              onChange={(e) => setScenarioId(e.target.value)}
              aria-label="Demo enquiry scenario"
              className="min-w-0 flex-1 rounded-xl border border-border bg-surface-sunken px-2.5 py-2 text-[11px] text-foreground-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            >
              {ENQUIRY_SCENARIOS.map((scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {scenario.label}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="secondary"
              className="shrink-0"
              onClick={() => {
                void introduceEnquiry(scenarioId);
              }}
            >
              Introduce enquiry
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 && (
            <div className="px-4 py-12 text-center">
              <Search size={24} className="mx-auto mb-2 text-border-strong" aria-hidden="true" />
              <p className="text-xs font-semibold text-foreground-secondary">No conversations match this filter.</p>
              <p className="mt-1 text-[11px] leading-relaxed text-foreground-muted">
                Clear the search or choose another filter.
              </p>
            </div>
          )}
          {conversations.map((conversation) => (
            <ConversationRow
              key={conversation.id}
              conversation={conversation}
              active={selected?.id === conversation.id}
              lastMessage={lastMessageFor(state, conversation.id)?.body}
              status={replyStatusFor(state, conversation)}
              onSelect={() => selectConversation(conversation.id)}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border-subtle px-3 py-2 sm:px-4">
          <span className="truncate text-[10px] text-foreground-muted">
            Stored in this browser · {plan.name} plan
          </span>
          <button
            type="button"
            onClick={resetWorkspace}
            title="Restore the seeded demo workspace"
            className="shrink-0 rounded text-[10px] font-semibold text-foreground-muted transition-colors hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            Reset demo workspace
          </button>
        </div>
      </aside>

      {/* Detail pane */}
      <div
        className={`min-w-0 flex-1 flex-col overflow-y-auto bg-canvas/20 ${
          focusConversationId ? "flex" : "hidden md:flex"
        }`}
      >
        {notice && (
          <div className="mx-3 mt-3 flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft px-3 py-2.5 sm:mx-4">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warning-text" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-xs leading-relaxed text-warning-text">{notice}</p>
            <button
              type="button"
              onClick={dismissNotice}
              aria-label="Dismiss notice"
              className="shrink-0 rounded p-0.5 text-warning-text transition-colors hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning-text/50"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {!selected ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center">
            <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface-raised">
              <Inbox size={24} className="text-accent-text" aria-hidden="true" />
            </span>
            <p className="font-display text-base font-semibold text-foreground-primary">No conversation selected</p>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-foreground-muted">
              Pick a conversation on the left, or introduce a demo enquiry to see the full flow:
              enquiry → AI draft → your approval → a recorded reply and a lead.
            </p>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-4xl space-y-3 p-3 sm:p-4">
            <button
              type="button"
              onClick={() => selectConversation(null)}
              className="md:hidden rounded text-xs font-semibold text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              ← All conversations
            </button>

            <OwnerWorkflowStrip conversation={selected} />
            <ConversationHeader conversation={selected} />

            {/* Messages */}
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-foreground-primary">Conversation history</p>
                <span className="shrink-0 text-[11px] text-foreground-muted">
                  {messages.length} message{messages.length === 1 ? "" : "s"}
                </span>
              </div>
              {messages.length === 0 ? (
                <p className="text-xs leading-relaxed text-foreground-muted">
                  No messages in this conversation yet.
                </p>
              ) : (
                <div className="max-h-[34rem] space-y-3 overflow-y-auto pr-1">
                  {messages.map((message) => (
                    <MessageBubble
                      key={message.id}
                      direction={message.direction}
                      author={message.authorName}
                      body={message.body}
                      at={message.at}
                      platform={message.platform}
                    />
                  ))}
                </div>
              )}
            </Card>

            {/* Draft */}
            <DraftPanel conversationId={selected.id} />

            {/* Manual reply */}
            <ManualReplyPanel conversationId={selected.id} />

            <div className="grid gap-3 xl:grid-cols-2">
              <LeadPanel conversationId={selected.id} />
              <ActivityPanel conversationId={selected.id} />
            </div>

            <p className="flex min-w-0 items-start gap-1.5 pb-2 text-[11px] leading-relaxed text-foreground-muted">
              <UserRound size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>Owner: {state.profile.ownerName} · {state.business.name}</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
