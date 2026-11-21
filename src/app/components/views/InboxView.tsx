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
      className={`w-full text-left px-4 py-3 border-b border-slate-100 transition-colors ${
        active ? "bg-[#EEF2FF]/60" : "hover:bg-slate-50"
      }`}
    >
      <div className="flex items-start gap-3">
        <Avatar name={conversation.customer.name} src={conversation.customer.avatarUrl} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-[#0F172A] truncate">
              {conversation.customer.name}
            </p>
            {conversation.unread > 0 && (
              <span className="ml-auto px-1.5 py-0.5 rounded-full bg-[#4F46E5] text-white text-[10px] font-bold">
                {conversation.unread}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 truncate">{conversation.customer.handle}</p>
          <p className="text-xs text-slate-600 truncate mt-1">
            {lastMessage ? truncate(lastMessage, 70) : "No messages yet"}
          </p>
          <div className="flex items-center gap-1.5 flex-wrap mt-2">
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
              {channel.label}
            </span>
            <Pill tone={REPLY_STATUS_TONES[status]} outline className="text-[10px]">
              {REPLY_STATUS_LABELS[status]}
            </Pill>
            {conversation.escalated && (
              <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                Owner approval
              </span>
            )}
            {conversation.leadId && (
              <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                Lead
              </span>
            )}
            <span className="ml-auto text-[10px] text-slate-400">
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
      <div className="text-center text-[11px] text-slate-400 py-1">{body}</div>
    );
  }

  const inbound = direction === "inbound";

  return (
    <div className={`flex ${inbound ? "justify-start" : "justify-end"}`}>
      <div className={`max-w-[80%] ${inbound ? "" : "text-right"}`}>
        <div
          className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line ${
            inbound
              ? "bg-white border border-slate-200 text-[#0F172A]"
              : "bg-[#4F46E5] text-white"
          }`}
        >
          {body}
        </div>
        <p className="mt-1 text-[10px] text-slate-400">
          {author} · {formatRelative(at)}
        </p>
        {inbound ? (
          <p className="text-[10px] font-medium text-amber-700">
            {PLATFORM_LABELS[platform]} · {SIMULATED_LABEL} — this enquiry was never fetched from{" "}
            {PLATFORM_LABELS[platform]}.
          </p>
        ) : (
          <p className="text-[10px] font-medium text-emerald-700">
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
      <div className="flex items-start gap-3">
        <Avatar
          name={conversation.customer.name}
          src={conversation.customer.avatarUrl}
          size="md"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-[#0F172A]">{conversation.customer.name}</h2>
            <span className="text-xs text-slate-500">{conversation.customer.handle}</span>
            {conversation.customer.city && (
              <span className="text-xs text-slate-400">{conversation.customer.city}</span>
            )}
            {history.returning && (
              <Pill tone="violet" outline>
                Returning customer
              </Pill>
            )}
            <button
              type="button"
              onClick={() => {
                selectCustomer(conversation.customer.id);
                setActiveView("customers");
              }}
              className="ml-auto text-[11px] font-semibold text-[#4F46E5] hover:underline"
            >
              Customer profile
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
              {channel.label}
            </span>
            <Pill tone={REPLY_STATUS_TONES[status]} outline>
              {REPLY_STATUS_LABELS[status]}
            </Pill>
            {conversation.intent && (
              <Pill tone="indigo" outline>
                {INTENT_LABELS[conversation.intent]}
                {conversation.confidence
                  ? ` · ${Math.round(conversation.confidence * 100)}%`
                  : ""}
              </Pill>
            )}
            {conversation.escalated && (
              <Pill tone="rose" outline>
                Owner approval
              </Pill>
            )}
            <Pill tone="slate" outline>
              {conversation.status === "open" ? "Open" : "Resolved"}
            </Pill>
          </div>

          {conversation.escalated && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
              <AlertTriangle size={14} className="mt-0.5 text-rose-600 shrink-0" />
              <p className="text-xs text-rose-800">
                <span className="font-semibold">
                  Sensitive enquiry — owner confirmation required.{" "}
                </span>
                {conversation.escalationReason ?? "This enquiry was escalated for review."}
              </p>
            </div>
          )}

          <div className="mt-3 grid gap-2 text-[11px] text-slate-500 sm:grid-cols-2">
            <p className="flex items-start gap-1.5">
              <Link2 size={12} className="mt-0.5 text-slate-400 shrink-0" />
              <span>
                <span className="font-semibold text-slate-700">Came from: </span>
                {attribution
                  ? `${ATTRIBUTION_KIND_LABELS[attribution.kind]} · ${attribution.label}`
                  : ATTRIBUTION_KIND_LABELS.direct}
                {attribution?.campaign ? ` · ${attribution.campaign}` : ""}
                {product ? ` · ${product.name}` : ""}
                {service ? ` · ${service.name}` : ""}
              </span>
            </p>
            <p className="flex items-start gap-1.5">
              <History size={12} className="mt-0.5 text-slate-400 shrink-0" />
              <span>
                <span className="font-semibold text-slate-700">History: </span>
                {history.enquiries} enquir{history.enquiries === 1 ? "y" : "ies"} ·{" "}
                {history.conversations} thread{history.conversations === 1 ? "" : "s"} ·{" "}
                {history.leads} lead{history.leads === 1 ? "" : "s"}
                {history.firstSeenAt
                  ? ` · first seen ${formatRelative(history.firstSeenAt)}`
                  : ""}
              </span>
            </p>
          </div>

          <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">{channel.detail}</p>
          <p className="text-[11px] text-emerald-700 font-medium mt-1">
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
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#0F172A]">No AI draft yet</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Generate a grounded draft from the business catalogue, services and policies. It
              stays a draft until you approve it.
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void generateDraft(conversationId)}
            loading={analysingConversationId === conversationId}
            disabled={replyRecorded}
          >
            <Sparkles size={14} />
            Generate draft
          </Button>
        </div>
        {replyRecorded && (
          <p className="text-[11px] text-slate-400 mt-2">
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
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-[#0F172A]">AI reply draft</p>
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
          <p className="text-xs text-slate-500 mt-1">{draft.summary}</p>
          <p className="text-[11px] text-slate-400 mt-1">
            {draft.providerLabel} · {draft.modelLabel} ·{" "}
            {Math.round(draft.confidence * 100)}% confidence
            {draft.edited ? " · edited by the owner" : ""}
          </p>
        </div>
        <Button
          size="xs"
          variant="ghost"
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
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
          <AlertTriangle size={14} className="mt-0.5 text-rose-600 shrink-0" />
          <p className="text-xs text-rose-800">
            <span className="font-semibold">Owner confirmation required. </span>
            {draft.escalatedReason}
          </p>
        </div>
      )}

      {draft.sources.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Knowledge sources used for this draft
          </p>
          <div className="space-y-2">
            {draft.sources.map((source) => (
              <div key={`${source.kind}-${source.id}`} className="flex items-start gap-2">
                <Badge variant="outline" className="text-[9px] shrink-0 mt-0.5">
                  {source.kind.toUpperCase()}
                </Badge>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#0F172A]">{source.label}</p>
                  <p className="text-[10px] text-slate-500 break-words">{source.detail}</p>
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
              className="flex-1 min-w-[180px] rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25"
            />
          </div>
          {replyRecorded && (
            <p className="text-[11px] text-amber-700">
              A reply for this enquiry is already recorded. Wait for a new message before
              recording another one.
            </p>
          )}
        </>
      )}

      {recorded && (
        <p className="text-[11px] text-emerald-700 font-medium">
          <ShieldCheck size={12} className="inline mr-1" />
          {DRAFT_STATUS_LABELS.sent} —{" "}
          {replyRecordedNote(
            state.conversations.find((c) => c.id === draft.conversationId)?.platform ?? "instagram"
          )}
        </p>
      )}

      {draft.status === "rejected" && (
        <p className="text-[11px] text-slate-500">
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
      <p className="text-sm font-semibold text-[#0F172A]">Record a reply</p>
      <p className="text-[11px] text-slate-500">
        Your reply is written to the BizConnect record only. It is not transmitted to{" "}
        {PLATFORM_LABELS[conversation.platform]}.
      </p>
      <TextArea
        rows={3}
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        placeholder="Write your reply…"
        className="text-[13px]"
      />
      {duplicate && (
        <p className="text-[11px] text-amber-700">
          This is the same reply that is already recorded — it will not be recorded twice.
        </p>
      )}
      <div className="flex items-center gap-2 flex-wrap">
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
        <span className="text-[11px] text-emerald-700">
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
        <p className="text-xs text-slate-500">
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
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-[#0F172A]">Lead</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              selectLead(lead.id);
              setActiveView("leads");
            }}
            className="text-[11px] font-semibold text-[#4F46E5] hover:underline"
          >
            Open in Leads
          </button>
          <Pill tone="emerald">{LEAD_STATUS_LABELS[lead.status]}</Pill>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          selectCustomer(lead.customerId);
          setActiveView("customers");
        }}
        className="text-[11px] font-semibold text-[#4F46E5] hover:underline"
      >
        Customer profile
      </button>
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <p className="text-slate-400">Customer</p>
          <p className="text-[#0F172A] font-medium">{lead.customerName}</p>
        </div>
        <div>
          <p className="text-slate-400">Channel</p>
          <p className="text-[#0F172A] font-medium">
            {PLATFORM_LABELS[lead.source]} · {SIMULATED_LABEL}
          </p>
        </div>
        <div>
          <p className="text-slate-400">Intent</p>
          <p className="text-[#0F172A] font-medium">{INTENT_LABELS[lead.intent]}</p>
        </div>
        <div>
          <p className="text-slate-400">Potential</p>
          <p className="text-[#0F172A] font-medium">{formatInr(lead.potentialValueInr)}</p>
        </div>
        <div>
          <p className="text-slate-400">Product</p>
          <p className="text-[#0F172A] font-medium">{product?.name ?? "—"}</p>
        </div>
        <div>
          <p className="text-slate-400">Service</p>
          <p className="text-[#0F172A] font-medium">{service?.name ?? "—"}</p>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
        <Link2 size={12} className="mt-0.5 text-slate-400 shrink-0" />
        <span>
          <span className="font-semibold text-slate-700">Attribution: </span>
          {attribution
            ? `${ATTRIBUTION_KIND_LABELS[attribution.kind]} · ${attribution.label}`
            : ATTRIBUTION_KIND_LABELS.direct}
          {attribution?.campaign ? ` · ${attribution.campaign}` : ""}
        </span>
      </p>

      <div className="flex flex-wrap gap-1.5">
        {stages.map((stage) => (
          <button
            key={stage}
            type="button"
            onClick={() => setLeadStatus(lead.id, stage)}
            aria-pressed={lead.status === stage}
            className={`rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
              lead.status === stage
                ? "border-[#4F46E5] bg-[#EEF2FF] text-[#4338CA]"
                : "border-slate-200 text-slate-500 hover:bg-slate-50"
            }`}
          >
            {LEAD_STATUS_LABELS[stage]}
          </button>
        ))}
      </div>

      {lead.notes.length > 0 && (
        <div className="space-y-1.5">
          {lead.notes.map((entry) => (
            <p key={entry.id} className="text-[11px] text-slate-500">
              <span className="font-semibold text-slate-700">{entry.author}:</span> {entry.body}
            </p>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Add a follow-up note"
          className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25"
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
  const events = activityForEntity(state, { conversationId });
  const run = runForConversation(state, conversationId);

  return (
    <Card className="p-4 space-y-3">
      <p className="text-sm font-semibold text-[#0F172A]">Activity</p>

      {run && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Automation run · {run.status.replace("_", " ")}
          </p>
          <ol className="mt-2 space-y-1.5">
            {run.steps.map((step) => (
              <li key={step.id} className="flex items-start gap-2 text-xs text-slate-600">
                <ChevronRight size={13} className="mt-0.5 text-slate-400 shrink-0" />
                <span>
                  <span className="font-medium text-[#0F172A]">{step.label}</span>
                  {step.detail ? ` — ${step.detail}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <ol className="space-y-2">
        {events.map((event) => (
          <li key={event.id} className="border-l-2 border-slate-100 pl-3">
            <p className="text-xs font-medium text-[#0F172A]">{event.title}</p>
            {event.detail && <p className="text-[11px] text-slate-500">{event.detail}</p>}
            <p className="text-[10px] text-slate-400">{formatRelative(event.at)}</p>
          </li>
        ))}
      </ol>
    </Card>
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
      className="mt-3 flex items-center gap-1.5"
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
          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            source === option.id
              ? "bg-[#0F172A] text-white"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
          }`}
        >
          {option.label}
        </button>
      ))}
      <span className="text-[10px] text-slate-400">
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
      <div className="h-[calc(100dvh-3.5rem)] lg:h-screen overflow-y-auto bg-slate-50/40">
        <LiveEnquiriesSection onBack={() => setSource("demo")} />
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] lg:h-screen overflow-hidden">
      {/* List pane */}
      <div
        className={`w-full md:w-80 lg:w-96 shrink-0 border-r border-slate-200 bg-white flex-col overflow-hidden ${
          focusConversationId ? "hidden md:flex" : "flex"
        }`}
      >
        <div className="px-4 pt-4 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Inbox size={18} className="text-[#4F46E5]" />
            <h1 className="text-base font-bold text-[#0F172A]">Business Inbox</h1>
            <Badge variant="outline" className="ml-auto">
              {plan.name}
            </Badge>
          </div>

          <InboxSourceSwitch source={source} onPick={setSource} />

          <div className="mt-2">
            <WorkspaceTabs />
          </div>

          <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
            An internal BizConnect record. Every reply is stored here only — no external platform
            is connected and nothing is ever sent.
          </p>

          <div className="mt-3 flex items-center gap-3 text-[11px] text-slate-500">
            <span>
              AI requests left <span className="font-semibold text-[#0F172A]">{aiDraftsRemaining}</span>
            </span>
            <span>
              Leads left <span className="font-semibold text-[#0F172A]">{leadsRemaining}</span>
            </span>
            <span>
              Threads{" "}
              <span className="font-semibold text-[#0F172A]">
                {scopedConversations(state).length}/{plan.limits.conversations}
              </span>
            </span>
          </div>

          <div className="mt-3 relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customers and messages"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25"
            />
          </div>

          <div className="mt-2 flex gap-1 flex-wrap">
            {INBOX_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                  filter === item.id
                    ? "bg-[#4F46E5] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {item.label}
                <span className="ml-1 opacity-70">{counts[item.id]}</span>
              </button>
            ))}
          </div>

          <div className="mt-3 flex gap-2">
            <select
              value={scenarioId}
              onChange={(e) => setScenarioId(e.target.value)}
              className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25"
            >
              {ENQUIRY_SCENARIOS.map((scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {scenario.label}
                </option>
              ))}
            </select>
            <Button
              size="xs"
              variant="secondary"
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
            <p className="text-xs text-slate-400 text-center py-10 px-4">
              No conversations match this filter.
            </p>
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

        <div className="px-4 py-2 border-t border-slate-100 flex items-center justify-between">
          <span className="text-[10px] text-slate-400">
            Stored in this browser · {plan.name} plan
          </span>
          <button
            type="button"
            onClick={resetWorkspace}
            title="Restore the seeded demo workspace"
            className="text-[10px] font-semibold text-slate-400 hover:text-[#0F172A]"
          >
            Reset demo workspace
          </button>
        </div>
      </div>

      {/* Detail pane */}
      <div
        className={`flex-1 flex-col overflow-y-auto bg-slate-50/40 ${
          focusConversationId ? "flex" : "hidden md:flex"
        }`}
      >
        {notice && (
          <div className="mx-4 mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
            <AlertTriangle size={14} className="mt-0.5 text-amber-600 shrink-0" />
            <p className="text-xs text-amber-800 flex-1">{notice}</p>
            <button type="button" onClick={dismissNotice}>
              <X size={14} className="text-amber-700" />
            </button>
          </div>
        )}

        {!selected ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-20">
            <Inbox size={30} className="text-slate-300 mb-3" />
            <p className="text-sm font-semibold text-[#0F172A]">No conversation selected</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              Pick a conversation on the left, or introduce a demo enquiry to see the full flow:
              enquiry → AI draft → your approval → a recorded reply and a lead.
            </p>
          </div>
        ) : (
          <div className="p-4 space-y-3 max-w-3xl w-full mx-auto">
            <button
              type="button"
              onClick={() => selectConversation(null)}
              className="md:hidden text-xs font-semibold text-[#4F46E5]"
            >
              ← All conversations
            </button>

            <ConversationHeader conversation={selected} />

            {/* Messages */}
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#0F172A]">Conversation history</p>
                <span className="text-[11px] text-slate-400">
                  {messages.length} message{messages.length === 1 ? "" : "s"}
                </span>
              </div>
              {messages.length === 0 && (
                <p className="text-xs text-slate-400">No messages in this conversation yet.</p>
              )}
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
            </Card>

            {/* Draft */}
            <DraftPanel conversationId={selected.id} />

            {/* Manual reply */}
            <ManualReplyPanel conversationId={selected.id} />

            {/* Lead */}
            <LeadPanel conversationId={selected.id} />

            {/* Activity */}
            <ActivityPanel conversationId={selected.id} />

            <p className="text-[11px] text-slate-400 flex items-center gap-1.5 pb-4">
              <UserRound size={12} />
              Owner: {state.profile.ownerName} · {state.business.name}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
