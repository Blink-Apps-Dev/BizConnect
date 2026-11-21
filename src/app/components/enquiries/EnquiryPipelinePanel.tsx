"use client";

/**
 * M10.4 — the persistent enquiry pipeline inside the Business Inbox.
 *
 * Everything on this screen is read from `/api/businesses/{id}/enquiries` and
 * written back through the API: no localStorage, no seeded thread, and nothing
 * optimistic — a row changes only after the server has confirmed it, and the
 * panel reloads so the lead and activity the database created in the same call
 * appear too.
 *
 * The reply assistant is the rule-based one in `src/lib/enquiries/drafting.ts`,
 * which quotes only this business's catalogue rows and says so when it has
 * nothing grounded to say. Recording a reply stores it in BizConnect; no message
 * leaves this product.
 */

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Inbox,
  MessageSquare,
  RefreshCw,
  Sparkles,
  UserRound,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import { formatMinorUnits } from "@/lib/catalog/validation";
import {
  allowedTransitions,
  pipelineStatuses,
  type EnquiryThread,
} from "@/lib/enquiries/service";
import {
  buildEnquiryDraft,
  DRAFT_ENGINE_LABEL,
  draftExplanation,
  draftIsUseful,
} from "@/lib/enquiries/drafting";
import { REPLY_MAX_LENGTH, type PipelineStatus } from "@/lib/enquiries/validation";
import {
  INPUT_CLASS,
  readErrorMessage,
  readFieldErrors,
} from "@/app/components/businesses/shared";

type StatusCounts = Record<PipelineStatus, number>;

type PanelState =
  | { status: "loading" }
  | { status: "ready"; threads: EnquiryThread[]; counts: StatusCounts; total: number }
  | { status: "unavailable"; message: string };

type Filter = "all" | PipelineStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "new", label: "New" },
  { id: "in_progress", label: "In progress" },
  { id: "converted", label: "Converted" },
  { id: "closed", label: "Closed" },
];

const STATUS_LABELS: Record<PipelineStatus, string> = {
  new: "New",
  in_progress: "In progress",
  converted: "Converted",
  closed: "Closed",
};

const STATUS_BADGE: Record<PipelineStatus, "default" | "success" | "warning" | "outline"> = {
  new: "warning",
  in_progress: "default",
  converted: "success",
  closed: "outline",
};

const ACTIVITY_LABELS: Record<string, string> = {
  enquiry_received: "Enquiry received",
  reply_recorded: "Reply recorded",
  enquiry_status_changed: "Enquiry status",
  lead_created: "Lead created",
  lead_status_changed: "Lead status",
};

/** Mirrors `is_business_staff`: the role that may reply and move a stage. */
export function canWorkEnquiries(role: string): boolean {
  return role === "owner" || role === "admin" || role === "agent";
}

function lastCustomerMessage(thread: EnquiryThread): string {
  for (let index = thread.messages.length - 1; index >= 0; index -= 1) {
    const message = thread.messages[index];
    if (message && message.authorKind === "customer") return message.body;
  }
  return thread.enquiry.subject;
}

function clockTime(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function dayLabel(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/* ------------------------------------------------------------------ */
/* One thread in the list                                               */
/* ------------------------------------------------------------------ */

function ThreadRow({
  thread,
  active,
  onSelect,
}: {
  thread: EnquiryThread;
  active: boolean;
  onSelect: () => void;
}) {
  const { enquiry } = thread;
  const preview = thread.messages[thread.messages.length - 1]?.body ?? enquiry.subject;
  const needsReply = enquiry.status === "new";

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={cn(
        "w-full rounded-xl border px-3.5 py-3 text-left transition-colors",
        active
          ? "border-[#4F46E5] bg-[#EEF2FF]"
          : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-[#0F172A] truncate min-w-0">
          {enquiry.customer?.displayName || enquiry.customer?.contactEmail || "A customer"}
        </p>
        <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
          {dayLabel(enquiry.createdAt)} {clockTime(enquiry.createdAt)}
        </span>
      </div>
      <p className="text-xs text-slate-600 mt-1 line-clamp-2">{enquiry.subject}</p>
      <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">{preview}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge variant={STATUS_BADGE[enquiry.status]}>
          {STATUS_LABELS[enquiry.status]}
        </Badge>
        {needsReply && <Badge variant="destructive">Needs reply</Badge>}
        {thread.lead && <Badge variant="outline">Lead</Badge>}
        {enquiry.item && (
          <span className="text-[11px] text-slate-400 truncate ml-auto">{enquiry.item.name}</span>
        )}
      </div>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Reply composer with the grounded draft                               */
/* ------------------------------------------------------------------ */

function ReplyComposer({
  thread,
  businessName,
  canWork,
  onRecorded,
}: {
  thread: EnquiryThread;
  businessName: string;
  canWork: boolean;
  onRecorded: (message: string) => void;
}) {
  const bodyId = useId();
  const [body, setBody] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [offer, setOffer] = useState(0);

  const draft = useMemo(
    () =>
      buildEnquiryDraft({
        subject: thread.enquiry.subject,
        message: lastCustomerMessage(thread),
        item: thread.enquiry.item,
        customerName: thread.enquiry.customer?.displayName,
        businessName,
        status: thread.enquiry.status,
      }),
    [thread, businessName],
  );

  const open = thread.enquiry.status === "new" || thread.enquiry.status === "in_progress";

  if (!canWork) {
    return (
      <p className="text-xs text-slate-500">
        Your role can read this business&apos;s enquiries but not reply. An owner, admin
        or agent can record a reply.
      </p>
    );
  }

  if (!open) {
    return (
      <p className="text-xs text-slate-500">
        This enquiry is {STATUS_LABELS[thread.enquiry.status].toLowerCase()}, so there is
        nothing to reply to. Reopen it from the status control if the customer writes back.
      </p>
    );
  }

  function useDraft() {
    setBody(draft.body);
    setOffer((current) => current + 1);
    setErrors({});
    setFeedback(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const trimmed = body.trim();
    if (trimmed.length === 0) {
      setErrors({ body: "Write a reply before recording it." });
      return;
    }
    if (trimmed.length > REPLY_MAX_LENGTH) {
      setErrors({ body: `Use ${REPLY_MAX_LENGTH} characters or fewer.` });
      return;
    }
    const lastBusiness = [...thread.messages]
      .reverse()
      .find((message) => message.authorKind === "business");
    if (lastBusiness && lastBusiness.body.trim().toLowerCase() === trimmed.toLowerCase()) {
      setErrors({ body: "That reply is already recorded in this thread." });
      return;
    }

    setErrors({});
    setFeedback(null);
    setSaving(true);

    try {
      const response = await fetch(`/api/enquiries/${thread.enquiry.id}/reply`, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ body: trimmed }),
      });
      const payload: unknown = await response.json().catch(() => null);

      if (response.ok) {
        const recorded = (payload as { message?: { body?: unknown } } | null)?.message;
        setBody("");
        setOffer((current) => current + 1);
        onRecorded(
          typeof recorded?.body === "string"
            ? recorded.body
            : "Reply recorded in this thread.",
        );
        return;
      }

      const fieldErrors = readFieldErrors(payload);
      const next: Record<string, string> = {};
      for (const error of fieldErrors) next[error.field] = error.message;
      setErrors(next);
      setFeedback(
        readErrorMessage(payload, "Your reply could not be recorded. Please try again."),
      );
    } catch {
      setFeedback("Could not reach the server. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate>
      <div className="rounded-xl border border-dashed border-[#C7D2FE] bg-[#EEF2FF]/60 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles size={13} className="text-[#4F46E5]" />
          <p className="text-[11px] font-semibold text-[#4F46E5]">{DRAFT_ENGINE_LABEL}</p>
          <Badge variant="outline">{draft.intentLabel}</Badge>
          <span className="text-[11px] text-slate-500 tabular-nums ml-auto">
            {Math.round(draft.confidence * 100)}% match
          </span>
        </div>
        <p className="text-[11px] text-slate-600 mt-1.5">
          {draftExplanation(draft)}
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {draft.sourceLabels.map((label) => (
            <li key={label} className="text-[10px] text-slate-500">
              {label}
            </li>
          ))}
        </ul>
        {draftIsUseful(draft, thread.enquiry.status) && (
          <Button
            type="button"
            variant="secondary"
            size="xs"
            className="mt-2"
            disabled={saving}
            onClick={useDraft}
          >
            Use this draft
          </Button>
        )}
      </div>

      <div>
        <label htmlFor={bodyId} className="text-xs font-semibold text-[#334155]">
          Reply
        </label>
        <textarea
          id={bodyId}
          name="body"
          value={body}
          // A new draft is a new starting point, so the editor resets with it.
          key={offer}
          onChange={(event) => {
            setBody(event.target.value);
            setErrors((current) => ({ ...current, body: "" }));
          }}
          rows={4}
          maxLength={REPLY_MAX_LENGTH}
          placeholder="Write the reply the customer will see in this thread."
          aria-invalid={errors.body ? true : undefined}
          disabled={saving}
          className={cn(
            INPUT_CLASS,
            "mt-1 resize-none",
            errors.body ? "border-[#EF4444]" : "border-[#E2E8F0]",
          )}
        />
        <div className="mt-1 flex items-start justify-between gap-3">
          <p
            className={cn("text-[11px]", errors.body ? "text-[#EF4444]" : "text-slate-500")}
            role={errors.body ? "alert" : undefined}
          >
            {errors.body ?? "Recorded in this thread only — BizConnect sends nothing anywhere."}
          </p>
          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
            {body.trim().length}/{REPLY_MAX_LENGTH}
          </span>
        </div>
      </div>

      <div aria-live="polite">
        {feedback && (
          <p className="text-xs rounded-lg px-3 py-2 bg-[#FEF2F2] text-[#B91C1C]" role="alert">
            {feedback}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" loading={saving}>
          Record reply
        </Button>
        <p className="text-[11px] text-slate-500">
          A first reply moves the enquiry to In progress and opens a lead at New.
        </p>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Status controls                                                     */
/* ------------------------------------------------------------------ */

function StatusControl({
  kind,
  status,
  disabled,
  onChanged,
}: {
  kind: "enquiry" | "lead";
  status: PipelineStatus;
  disabled: boolean;
  onChanged: (status: PipelineStatus) => Promise<string | null>;
}) {
  const selectId = useId();
  const options = useMemo(() => allowedTransitions(status), [status]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleChange(next: PipelineStatus) {
    setBusy(true);
    const failure = await onChanged(next);
    setMessage(failure);
    setBusy(false);
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="text-xs font-semibold text-[#334155]">
        {kind === "enquiry" ? "Enquiry status" : "Lead status"}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={STATUS_BADGE[status]}>{STATUS_LABELS[status]}</Badge>
        <select
          id={selectId}
          value=""
          disabled={disabled || busy || options.length === 0}
          onChange={(event) => {
            const next = event.target.value as PipelineStatus;
            if (next) void handleChange(next);
          }}
          className={cn(INPUT_CLASS, "w-auto appearance-none border-[#E2E8F0] py-1.5 text-xs")}
        >
          <option value="">
            {options.length === 0 ? "No further change" : "Change to…"}
          </option>
          {options.map((option) => (
            <option key={option} value={option}>
              {STATUS_LABELS[option]}
            </option>
          ))}
        </select>
      </div>
      {message && (
        <p className="text-[11px] text-[#B91C1C]" role="alert">
          {message}
        </p>
      )}
      {kind === "enquiry" && (
        <p className="text-[11px] text-slate-500">
          {status === "converted"
            ? "Converted is final for this enquiry."
            : "Converting also converts the lead, in one database call."}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Detail                                                              */
/* ------------------------------------------------------------------ */

function ThreadDetail({
  thread,
  businessName,
  canWork,
  onBack,
  onChanged,
}: {
  thread: EnquiryThread;
  businessName: string;
  canWork: boolean;
  onBack: () => void;
  onChanged: (notice: string) => void;
}) {
  const { enquiry, lead } = thread;

  async function changeEnquiryStatus(next: PipelineStatus): Promise<string | null> {
    try {
      const response = await fetch(`/api/enquiries/${enquiry.id}/status`, {
        method: "PATCH",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (response.ok) {
        onChanged(`Enquiry moved to ${STATUS_LABELS[next]}.`);
        return null;
      }
      return readErrorMessage(payload, "That status change could not be saved.");
    } catch {
      return "Could not reach the server. Check your connection and try again.";
    }
  }

  async function changeLeadStatus(next: PipelineStatus): Promise<string | null> {
    if (!lead) return "This enquiry has no lead yet.";
    try {
      const response = await fetch(`/api/leads/${lead.id}/status`, {
        method: "PATCH",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (response.ok) {
        onChanged(`Lead moved to ${STATUS_LABELS[next]}.`);
        return null;
      }
      return readErrorMessage(payload, "That lead change could not be saved.");
    } catch {
      return "Could not reach the server. Check your connection and try again.";
    }
  }

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="xs" onClick={onBack} className="md:hidden">
        <ArrowLeft size={13} className="mr-1" />
        All enquiries
      </Button>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif]">
              {enquiry.subject}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {enquiry.customer?.displayName || "A customer"}
              {enquiry.customer?.contactEmail ? ` · ${enquiry.customer.contactEmail}` : ""}
              {enquiry.customer?.contactPhone ? ` · ${enquiry.customer.contactPhone}` : ""}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Received {dayLabel(enquiry.createdAt)} {clockTime(enquiry.createdAt)} · from{" "}
              {enquiry.source.replace(/_/g, " ")}
            </p>
          </div>
          <Badge variant={STATUS_BADGE[enquiry.status]}>{STATUS_LABELS[enquiry.status]}</Badge>
        </div>

        {enquiry.item ? (
          <div className="mt-4 rounded-xl border border-[#E2E8F0] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Asked about
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-[#0F172A]">{enquiry.item.name}</p>
              <Badge variant="outline">
                {enquiry.item.itemType === "service" ? "Service" : "Product"}
              </Badge>
              <span className="text-xs text-slate-600 tabular-nums ml-auto">
                {formatMinorUnits(enquiry.item.priceMinorUnits, enquiry.item.currency)}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {enquiry.item.archivedAt
                ? "Archived item — kept for history."
                : enquiry.item.isAvailable
                  ? "Listed as available."
                  : "Marked unavailable."}
              {enquiry.item.description ? ` ${enquiry.item.description}` : ""}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-500">
            No catalogue item is attached to this enquiry.
          </p>
        )}
      </Card>

      <Card className="p-5">
        <div className="flex items-center gap-2">
          <MessageSquare size={14} className="text-[#4F46E5]" />
          <h3 className="text-sm font-bold text-[#0F172A]">Conversation</h3>
          <span className="text-[11px] text-slate-400 ml-auto">
            {thread.messages.length} message{thread.messages.length === 1 ? "" : "s"}
          </span>
        </div>

        <ol className="mt-3 space-y-2.5">
          {thread.messages.map((message) => (
            <li
              key={message.id}
              className={cn(
                "rounded-xl border px-3 py-2.5",
                message.authorKind === "business"
                  ? "border-[#C7D2FE] bg-[#EEF2FF]"
                  : "border-[#E2E8F0] bg-white",
              )}
            >
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-600">
                  {message.authorKind === "business" ? businessName || "This business" : "Customer"}
                </span>
                <span className="text-[10px] text-slate-400 tabular-nums ml-auto">
                  {dayLabel(message.createdAt)} {clockTime(message.createdAt)}
                </span>
              </div>
              <p className="text-xs text-[#0F172A] mt-1 whitespace-pre-wrap break-words">
                {message.body}
              </p>
              {message.authorKind === "business" && message.recordedInternally && (
                <p className="text-[10px] text-slate-500 mt-1.5">
                  Recorded in BizConnect only · not sent to any platform.
                </p>
              )}
            </li>
          ))}
        </ol>

        <div className="mt-4 border-t border-slate-100 pt-4">
          <ReplyComposer
            thread={thread}
            businessName={businessName}
            canWork={canWork}
            onRecorded={(notice) => {
              onChanged(notice);
            }}
          />
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h3 className="text-sm font-bold text-[#0F172A]">Pipeline</h3>
          <div className="mt-3 space-y-4">
            <StatusControl
              kind="enquiry"
              status={enquiry.status}
              disabled={!canWork}
              onChanged={changeEnquiryStatus}
            />
            {lead ? (
              <div className="rounded-xl border border-[#E2E8F0] p-3">
                <div className="flex items-center gap-2">
                  <UserRound size={13} className="text-slate-400" />
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Lead
                  </p>
                  {lead.valueMinorUnits > 0 && (
                    <span className="text-xs text-slate-600 tabular-nums ml-auto">
                      {formatMinorUnits(lead.valueMinorUnits, lead.currency)}
                    </span>
                  )}
                </div>
                <div className="mt-2">
                  <StatusControl
                    kind="lead"
                    status={lead.status}
                    disabled={!canWork}
                    onChanged={changeLeadStatus}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No lead yet. One is opened the first time this enquiry gets a reply.
              </p>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="text-sm font-bold text-[#0F172A]">Activity</h3>
          {thread.activity.length === 0 ? (
            <p className="text-xs text-slate-500 mt-2">Nothing recorded yet.</p>
          ) : (
            <ol className="mt-3 space-y-2">
              {thread.activity.map((entry) => (
                <li key={entry.id} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#4F46E5] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0F172A]">
                      {ACTIVITY_LABELS[entry.kind] ?? entry.kind}
                    </p>
                    {entry.detail && (
                      <p className="text-[11px] text-slate-500 break-words">{entry.detail}</p>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 tabular-nums ml-auto shrink-0">
                    {dayLabel(entry.createdAt)} {clockTime(entry.createdAt)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Lead pipeline                                                       */
/* ------------------------------------------------------------------ */

function LeadPipelineStrip({
  threads,
  onSelect,
}: {
  threads: EnquiryThread[];
  onSelect: (enquiryId: string) => void;
}) {
  const leads = threads.flatMap((thread) =>
    thread.lead ? [{ thread, lead: thread.lead }] : [],
  );
  if (leads.length === 0) return null;

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        Lead pipeline
      </p>
      <div className="mt-2 grid grid-cols-2 lg:grid-cols-4 gap-2">
        {pipelineStatuses().map((stage) => {
          const inStage = leads.filter((entry) => entry.lead.status === stage);
          return (
            <div key={stage} className="rounded-xl border border-[#E2E8F0] p-2.5">
              <div className="flex items-center gap-1.5">
                <Badge variant={STATUS_BADGE[stage]}>{STATUS_LABELS[stage]}</Badge>
                <span className="text-[11px] text-slate-400 tabular-nums ml-auto">
                  {inStage.length}
                </span>
              </div>
              <ul className="mt-2 space-y-1.5">
                {inStage.slice(0, 3).map(({ thread, lead }) => (
                  <li key={lead.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(thread.enquiry.id)}
                      className="w-full text-left"
                      aria-label={`Open the enquiry from ${
                        thread.enquiry.customer?.displayName || thread.enquiry.subject
                      }`}
                    >
                      <p className="text-[11px] font-semibold text-[#0F172A] truncate">
                        {thread.enquiry.customer?.displayName || thread.enquiry.subject}
                      </p>
                      <p className="text-[10px] text-slate-500 tabular-nums">
                        {lead.valueMinorUnits > 0
                          ? formatMinorUnits(lead.valueMinorUnits, lead.currency)
                          : "No value"}
                      </p>
                    </button>
                  </li>
                ))}
                {inStage.length > 3 && (
                  <li className="text-[10px] text-slate-400">+{inStage.length - 3} more</li>
                )}
                {inStage.length === 0 && (
                  <li className="text-[10px] text-slate-400">Nothing here yet</li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-slate-500 mt-2">
        A lead opens when the first reply is recorded and takes its value from the item the
        customer asked about. It is only Converted when you say so.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

export function EnquiryPipelinePanel({
  businessId,
  businessName,
  role,
}: {
  businessId: string;
  businessName: string;
  role: string;
}) {
  const [state, setState] = useState<PanelState>({ status: "loading" });
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canWork = canWorkEnquiries(role);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const response = await fetch(`/api/businesses/${businessId}/enquiries`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        setState({
          status: "unavailable",
          message: readErrorMessage(payload, "This business's enquiries could not be loaded."),
        });
        return;
      }

      const record = payload as
        | { threads?: unknown; counts?: unknown; total?: unknown }
        | null;
      const threads = Array.isArray(record?.threads)
        ? (record.threads as EnquiryThread[]).filter(
            (thread) =>
              thread !== null &&
              typeof thread.enquiry === "object" &&
              thread.enquiry !== null &&
              typeof thread.enquiry.id === "string",
          )
        : [];
      const counts = (record?.counts ?? {}) as Partial<StatusCounts>;

      setState({
        status: "ready",
        threads,
        counts: {
          new: typeof counts.new === "number" ? counts.new : 0,
          in_progress: typeof counts.in_progress === "number" ? counts.in_progress : 0,
          converted: typeof counts.converted === "number" ? counts.converted : 0,
          closed: typeof counts.closed === "number" ? counts.closed : 0,
        },
        total: typeof record?.total === "number" ? record.total : threads.length,
      });
    } catch {
      setState({
        status: "unavailable",
        message: "Could not reach the server. Check your connection and try again.",
      });
    }
  }, [businessId]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    if (state.status !== "ready") return [];
    return filter === "all"
      ? state.threads
      : state.threads.filter((thread) => thread.enquiry.status === filter);
  }, [state, filter]);

  const selected = useMemo(() => {
    if (state.status !== "ready" || !selectedId) return null;
    return state.threads.find((thread) => thread.enquiry.id === selectedId) ?? null;
  }, [state, selectedId]);

  if (state.status === "loading") {
    return (
      <Card className="p-6" aria-busy="true">
        <h2 className="text-base font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif]">
          Enquiries
        </h2>
        <p className="text-sm text-slate-500 mt-1">Loading this business&apos;s enquiries…</p>
        <div className="mt-4 space-y-3" aria-hidden="true">
          <div className="h-20 w-full rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-20 w-full rounded-xl bg-slate-100 animate-pulse" />
        </div>
      </Card>
    );
  }

  if (state.status === "unavailable") {
    return (
      <Card className="p-6">
        <h2 className="text-base font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif]">
          Enquiries
        </h2>
        <p className="text-sm text-slate-600 mt-1.5" role="alert">
          {state.message}
        </p>
        <div className="mt-4">
          <Button variant="secondary" onClick={() => void load()}>
            <RefreshCw size={13} className="mr-1.5" />
            Try again
          </Button>
        </div>
      </Card>
    );
  }

  if (selected) {
    return (
      <ThreadDetail
        thread={selected}
        businessName={businessName}
        canWork={canWork}
        onBack={() => {
          setSelectedId(null);
          void load();
        }}
        onChanged={(message) => {
          setNotice(message);
          // The server also writes the lead and the activity rows, so the panel
          // reloads rather than guessing what changed.
          void load();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif]">
              Enquiries
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {state.total} enquiry{state.total === 1 ? "" : "s"} stored for {businessName}.
              Reply, status and activity come from the database, not from this browser.
            </p>
          </div>
          <Button variant="secondary" size="xs" onClick={() => void load()}>
            <RefreshCw size={13} className="mr-1.5" />
            Reload
          </Button>
        </div>

        {notice && (
          <p
            className="mt-3 text-xs rounded-lg px-3 py-2 bg-[#ECFDF5] text-[#047857]"
            role="status"
          >
            {notice}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter enquiries">
          {FILTERS.map((option) => {
            const count =
              option.id === "all"
                ? state.total
                : state.counts[option.id as PipelineStatus];
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={filter === option.id}
                onClick={() => setFilter(option.id)}
                className={cn(
                  "rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                  filter === option.id
                    ? "border-[#4F46E5] bg-[#EEF2FF] text-[#4F46E5]"
                    : "border-[#E2E8F0] bg-white text-slate-600 hover:border-[#CBD5E1]",
                )}
              >
                {option.label}
                <span className="ml-1.5 tabular-nums text-slate-400">{count}</span>
              </button>
            );
          })}
        </div>
        <LeadPipelineStrip threads={state.threads} onSelect={setSelectedId} />
      </Card>

      {visible.length === 0 ? (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] flex items-center justify-center shrink-0">
              <Inbox size={18} className="text-[#4F46E5]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0F172A]">
                {state.total === 0 ? "No enquiries yet" : "Nothing in this stage"}
              </h3>
              <p className="text-sm text-slate-600 mt-1">
                {state.total === 0
                  ? "When a customer sends an enquiry it appears here with its thread, its lead and its activity."
                  : `Only ${FILTERS.find((item) => item.id === filter)?.label.toLowerCase()} enquiries appear when this filter is on. Clear it to see the rest.`}
              </p>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] gap-3">
          <ul className="space-y-2 md:max-h-[34rem] md:overflow-y-auto md:pr-1">
            {visible.map((thread) => (
              <li key={thread.enquiry.id}>
                <ThreadRow
                  thread={thread}
                  active={selectedId === thread.enquiry.id}
                  onSelect={() => {
                    setSelectedId(thread.enquiry.id);
                    setNotice(null);
                  }}
                />
              </li>
            ))}
          </ul>
          <Card className="p-5 hidden md:flex items-center justify-center">
            <p className="text-sm text-slate-500">Choose an enquiry to read its thread.</p>
          </Card>
        </div>
      )}
    </div>
  );
}
