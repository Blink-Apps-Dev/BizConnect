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

import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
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
  type EnquiryMessage,
  type EnquiryRecord,
  type EnquiryLead,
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
  | {
      status: "ready";
      threads: EnquiryThread[];
      counts: StatusCounts;
      total: number;
      page: number;
      pageSize: number;
      hasMore: boolean;
      filter: Filter;
    }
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

const UNREADABLE_WRITE_RESPONSE =
  "The server confirmed the request but returned an unreadable response. Reload this enquiry before retrying.";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Validate the fields needed to acknowledge a write, not merely a 2xx status. */
function readRecordedReply(payload: unknown, enquiryId: string): EnquiryMessage | null {
  const message = asRecord(asRecord(payload)?.message);
  if (
    !message ||
    typeof message.id !== "string" ||
    message.id.length === 0 ||
    message.enquiryId !== enquiryId ||
    message.authorKind !== "business" ||
    typeof message.body !== "string" ||
    message.body.trim().length === 0
  ) {
    return null;
  }
  return message as unknown as EnquiryMessage;
}

function readUpdatedEnquiry(
  payload: unknown,
  enquiryId: string,
  status: PipelineStatus,
): EnquiryRecord | null {
  const enquiry = asRecord(asRecord(payload)?.enquiry);
  return enquiry?.id === enquiryId && enquiry.status === status
    ? (enquiry as unknown as EnquiryRecord)
    : null;
}

function readUpdatedLead(
  payload: unknown,
  leadId: string,
  status: PipelineStatus,
): EnquiryLead | null {
  const lead = asRecord(asRecord(payload)?.lead);
  return lead?.id === leadId && lead.status === status
    ? (lead as unknown as EnquiryLead)
    : null;
}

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
          ? "border-accent bg-accent-soft"
          : "border-border bg-surface hover:border-border-strong",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-foreground-primary truncate min-w-0">
          {enquiry.customer?.displayName || enquiry.customer?.contactEmail || "A customer"}
        </p>
        <span className="text-[11px] text-foreground-muted shrink-0 tabular-nums">
          {dayLabel(enquiry.createdAt)} {clockTime(enquiry.createdAt)}
        </span>
      </div>
      <p className="text-xs text-foreground-secondary mt-1 line-clamp-2">{enquiry.subject}</p>
      <p className="text-[11px] text-foreground-muted mt-1 line-clamp-1">{preview}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge variant={STATUS_BADGE[enquiry.status]}>
          {STATUS_LABELS[enquiry.status]}
        </Badge>
        {needsReply && <Badge variant="destructive">Needs reply</Badge>}
        {thread.lead && <Badge variant="outline">Lead</Badge>}
        {enquiry.item && (
          <span className="text-[11px] text-foreground-muted truncate ml-auto">{enquiry.item.name}</span>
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
  onReload,
  reloadVersion,
}: {
  thread: EnquiryThread;
  businessName: string;
  canWork: boolean;
  onRecorded: (message: string) => void;
  onReload: () => void;
  reloadVersion: number;
}) {
  const bodyId = useId();
  const [body, setBody] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [offer, setOffer] = useState(0);
  const [needsReload, setNeedsReload] = useState(false);

  useEffect(() => {
    setNeedsReload(false);
  }, [reloadVersion]);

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
      <p className="text-xs text-foreground-muted">
        Your role can read this business&apos;s enquiries but not reply. An owner, admin
        or agent can record a reply.
      </p>
    );
  }

  if (!open) {
    return (
      <p className="text-xs text-foreground-muted">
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
    if (saving || needsReload) return;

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
        const recorded = readRecordedReply(payload, thread.enquiry.id);
        if (!recorded) {
          setNeedsReload(true);
          setFeedback(UNREADABLE_WRITE_RESPONSE);
          return;
        }
        setBody("");
        setOffer((current) => current + 1);
        onRecorded("Reply recorded in this thread.");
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
      <div className="rounded-xl border border-dashed border-accent/40 bg-accent-soft/60 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles size={13} className="text-accent-text" />
          <p className="text-[11px] font-semibold text-accent-text">{DRAFT_ENGINE_LABEL}</p>
          <Badge variant="outline">{draft.intentLabel}</Badge>
          <span className="text-[11px] text-foreground-muted tabular-nums ml-auto">
            {Math.round(draft.confidence * 100)}% match
          </span>
        </div>
        <p className="text-[11px] text-foreground-secondary mt-1.5">
          {draftExplanation(draft)}
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {draft.sourceLabels.map((label) => (
            <li key={label} className="text-[10px] text-foreground-muted">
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
        <label htmlFor={bodyId} className="text-xs font-semibold text-foreground-secondary">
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
            errors.body ? "border-danger" : "border-border",
          )}
        />
        <div className="mt-1 flex items-start justify-between gap-3">
          <p
            className={cn("text-[11px]", errors.body ? "text-danger-text" : "text-foreground-muted")}
            role={errors.body ? "alert" : undefined}
          >
            {errors.body ?? "Recorded in this thread only — BizConnect sends nothing anywhere."}
          </p>
          <span className="text-[11px] text-foreground-muted tabular-nums shrink-0">
            {body.trim().length}/{REPLY_MAX_LENGTH}
          </span>
        </div>
      </div>

      <div aria-live="polite">
        {feedback && (
          <p className="text-xs rounded-lg px-3 py-2 bg-danger-soft text-danger-text break-words" role="alert">
            {feedback}
          </p>
        )}
        {needsReload && (
          <Button type="button" variant="secondary" size="xs" className="mt-2" onClick={onReload}>
            <RefreshCw size={13} className="mr-1.5" />
            Reload enquiry
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" loading={saving} disabled={needsReload}>
          Record reply
        </Button>
        <p className="text-[11px] text-foreground-muted">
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
  onReload,
  reloadVersion,
}: {
  kind: "enquiry" | "lead";
  status: PipelineStatus;
  disabled: boolean;
  onChanged: (status: PipelineStatus) => Promise<string | null>;
  onReload: () => void;
  reloadVersion: number;
}) {
  const selectId = useId();
  const options = useMemo(() => allowedTransitions(status), [status]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [needsReload, setNeedsReload] = useState(false);

  useEffect(() => {
    setNeedsReload(false);
  }, [reloadVersion]);

  async function handleChange(next: PipelineStatus) {
    if (busy || needsReload) return;
    setBusy(true);
    setMessage(null);
    const failure = await onChanged(next);
    setNeedsReload(failure === UNREADABLE_WRITE_RESPONSE);
    setMessage(failure);
    setBusy(false);
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="text-xs font-semibold text-foreground-secondary">
        {kind === "enquiry" ? "Enquiry status" : "Lead status"}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={STATUS_BADGE[status]}>{STATUS_LABELS[status]}</Badge>
        <select
          id={selectId}
          value=""
          disabled={disabled || busy || needsReload || options.length === 0}
          onChange={(event) => {
            const next = event.target.value as PipelineStatus;
            if (next) void handleChange(next);
          }}
          className={cn(INPUT_CLASS, "w-auto appearance-none border-border py-1.5 text-xs")}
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
        <p className="text-[11px] text-danger-text break-words" role="alert">
          {message}
        </p>
      )}
      {needsReload && (
        <Button type="button" variant="secondary" size="xs" onClick={onReload}>
          <RefreshCw size={13} className="mr-1.5" />
          Reload enquiry
        </Button>
      )}
      {kind === "enquiry" && (
        <p className="text-[11px] text-foreground-muted">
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
  notice,
  refreshing,
  refreshError,
  reloadVersion,
  onBack,
  onReload,
  onChanged,
}: {
  thread: EnquiryThread;
  businessName: string;
  canWork: boolean;
  notice: string | null;
  refreshing: boolean;
  refreshError: string | null;
  reloadVersion: number;
  onBack: () => void;
  onReload: () => void;
  onChanged: (notice: string) => Promise<void>;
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
        if (!readUpdatedEnquiry(payload, enquiry.id, next)) {
          return UNREADABLE_WRITE_RESPONSE;
        }
        await onChanged(`Enquiry moved to ${STATUS_LABELS[next]}.`);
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
        if (!readUpdatedLead(payload, lead.id, next)) {
          return UNREADABLE_WRITE_RESPONSE;
        }
        await onChanged(`Lead moved to ${STATUS_LABELS[next]}.`);
        return null;
      }
      return readErrorMessage(payload, "That lead change could not be saved.");
    } catch {
      return "Could not reach the server. Check your connection and try again.";
    }
  }

  return (
    <div className="space-y-4" aria-busy={refreshing}>
      <Button variant="ghost" size="xs" onClick={onBack} className="md:hidden">
        <ArrowLeft size={13} className="mr-1" />
        All enquiries
      </Button>

      {notice && (
        <p
          className="text-xs rounded-lg px-3 py-2 bg-success-soft text-success-text break-words"
          role="status"
        >
          {notice}
        </p>
      )}
      {refreshError && (
        <div className="space-y-2">
          <p
            className="text-xs rounded-lg px-3 py-2 bg-danger-soft text-danger-text break-words"
            role="alert"
          >
            {refreshError}
          </p>
          <Button variant="secondary" size="xs" onClick={onReload}>
            <RefreshCw size={13} className="mr-1.5" />
            Reload enquiry
          </Button>
        </div>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-foreground-primary font-display">
              {enquiry.subject}
            </h3>
            <p className="text-xs text-foreground-muted mt-1">
              {enquiry.customer?.displayName || "A customer"}
              {enquiry.customer?.contactEmail ? ` · ${enquiry.customer.contactEmail}` : ""}
              {enquiry.customer?.contactPhone ? ` · ${enquiry.customer.contactPhone}` : ""}
            </p>
            <p className="text-[11px] text-foreground-muted mt-1">
              Received {dayLabel(enquiry.createdAt)} {clockTime(enquiry.createdAt)} · from{" "}
              {enquiry.source.replace(/_/g, " ")}
            </p>
          </div>
          <Badge variant={STATUS_BADGE[enquiry.status]}>{STATUS_LABELS[enquiry.status]}</Badge>
        </div>

        {enquiry.item ? (
          <div className="mt-4 rounded-xl border border-border p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-foreground-muted">
              Asked about
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-foreground-primary">{enquiry.item.name}</p>
              <Badge variant="outline">
                {enquiry.item.itemType === "service" ? "Service" : "Product"}
              </Badge>
              <span className="text-xs text-foreground-secondary tabular-nums ml-auto">
                {formatMinorUnits(enquiry.item.priceMinorUnits, enquiry.item.currency)}
              </span>
            </div>
            <p className="text-xs text-foreground-muted mt-1">
              {enquiry.item.archivedAt
                ? "Archived item — kept for history."
                : enquiry.item.isAvailable
                  ? "Listed as available."
                  : "Marked unavailable."}
              {enquiry.item.description ? ` ${enquiry.item.description}` : ""}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-foreground-muted">
            No catalogue item is attached to this enquiry.
          </p>
        )}
      </Card>

      <Card className="p-5">
        <div className="flex items-center gap-2">
          <MessageSquare size={14} className="text-accent-text" />
          <h3 className="text-sm font-bold text-foreground-primary">Conversation</h3>
          <span className="text-[11px] text-foreground-muted ml-auto">
            All {thread.messages.length} message{thread.messages.length === 1 ? "" : "s"}
          </span>
        </div>

        <ol className="mt-3 space-y-2.5">
          {thread.messages.map((message) => (
            <li
              key={message.id}
              className={cn(
                "rounded-xl border px-3 py-2.5",
                message.authorKind === "business"
                  ? "border-accent/40 bg-accent-soft"
                  : "border-border bg-surface",
              )}
            >
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-foreground-secondary">
                  {message.authorKind === "business" ? businessName || "This business" : "Customer"}
                </span>
                <span className="text-[10px] text-foreground-muted tabular-nums ml-auto">
                  {dayLabel(message.createdAt)} {clockTime(message.createdAt)}
                </span>
              </div>
              <p className="text-xs text-foreground-primary mt-1 whitespace-pre-wrap break-words">
                {message.body}
              </p>
              {message.authorKind === "business" && message.recordedInternally && (
                <p className="text-[10px] text-foreground-muted mt-1.5">
                  Recorded in BizConnect only · not sent to any platform.
                </p>
              )}
            </li>
          ))}
        </ol>

        <div className="mt-4 border-t border-border-subtle pt-4">
          <ReplyComposer
            thread={thread}
            businessName={businessName}
            canWork={canWork}
            onRecorded={(notice) => {
              onChanged(notice);
            }}
            onReload={onReload}
            reloadVersion={reloadVersion}
          />
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h3 className="text-sm font-bold text-foreground-primary">Pipeline</h3>
          <div className="mt-3 space-y-4">
            <StatusControl
              kind="enquiry"
              status={enquiry.status}
              disabled={!canWork}
              onChanged={changeEnquiryStatus}
              onReload={onReload}
              reloadVersion={reloadVersion}
            />
            {lead ? (
              <div className="rounded-xl border border-border p-3">
                <div className="flex items-center gap-2">
                  <UserRound size={13} className="text-foreground-muted" />
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-foreground-muted">
                    Lead
                  </p>
                  {lead.valueMinorUnits > 0 && (
                    <span className="text-xs text-foreground-secondary tabular-nums ml-auto">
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
                    onReload={onReload}
                    reloadVersion={reloadVersion}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-foreground-muted">
                No lead yet. One is opened the first time this enquiry gets a reply.
              </p>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="text-sm font-bold text-foreground-primary">Activity — full history</h3>
          {thread.activity.length === 0 ? (
            <p className="text-xs text-foreground-muted mt-2">Nothing recorded yet.</p>
          ) : (
            <ol className="mt-3 space-y-2">
              {thread.activity.map((entry) => (
                <li key={entry.id} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground-primary">
                      {ACTIVITY_LABELS[entry.kind] ?? entry.kind}
                    </p>
                    {entry.detail && (
                      <p className="text-[11px] text-foreground-muted break-words">{entry.detail}</p>
                    )}
                  </div>
                  <span className="text-[10px] text-foreground-muted tabular-nums ml-auto shrink-0">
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
    <div className="mt-4 border-t border-border-subtle pt-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-foreground-muted">
        Lead pipeline — this page
      </p>
      <div className="mt-2 grid grid-cols-2 lg:grid-cols-4 gap-2">
        {pipelineStatuses().map((stage) => {
          const inStage = leads.filter((entry) => entry.lead.status === stage);
          return (
            <div key={stage} className="rounded-xl border border-border p-2.5">
              <div className="flex items-center gap-1.5">
                <Badge variant={STATUS_BADGE[stage]}>{STATUS_LABELS[stage]}</Badge>
                <span className="text-[11px] text-foreground-muted tabular-nums ml-auto">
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
                      <p className="text-[11px] font-semibold text-foreground-primary truncate">
                        {thread.enquiry.customer?.displayName || thread.enquiry.subject}
                      </p>
                      <p className="text-[10px] text-foreground-muted tabular-nums">
                        {lead.valueMinorUnits > 0
                          ? formatMinorUnits(lead.valueMinorUnits, lead.currency)
                          : "No value"}
                      </p>
                    </button>
                  </li>
                ))}
                {inStage.length > 3 && (
                  <li className="text-[10px] text-foreground-muted">+{inStage.length - 3} more</li>
                )}
                {inStage.length === 0 && (
                  <li className="text-[10px] text-foreground-muted">Nothing here yet</li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-foreground-muted mt-2">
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
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const requestSequence = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusAfterLoad = useRef(false);

  const canWork = canWorkEnquiries(role);

  const load = useCallback(async (
    background = false,
    page = 1,
    targetFilter: Filter = "all",
  ) => {
    const sequence = ++requestSequence.current;
    if (background) {
      setRefreshing(true);
      setRefreshError(null);
    } else {
      setState({ status: "loading" });
    }
    const fail = (message: string) => {
      if (sequence !== requestSequence.current) return;
      if (background) setRefreshError(message);
      else setState({ status: "unavailable", message });
    };
    try {
      const query = new URLSearchParams({ page: String(page), pageSize: "50" });
      if (targetFilter !== "all") query.set("status", targetFilter);
      const response = await fetch(`/api/businesses/${businessId}/enquiries?${query}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const payload: unknown = await response.json().catch(() => null);

      if (sequence !== requestSequence.current) return;
      if (!response.ok) {
        fail(readErrorMessage(
          payload,
          "This business's enquiries could not be loaded.",
        ));
        return;
      }

      const record = asRecord(payload);
      const rawThreads = record?.threads;
      const total = record?.total;
      const responsePage = record?.page;
      const pageSize = record?.pageSize;
      const hasMore = record?.hasMore;
      const rawCounts = asRecord(record?.counts);
      const countValues = {
        new: rawCounts?.new,
        in_progress: rawCounts?.in_progress,
        converted: rawCounts?.converted,
        closed: rawCounts?.closed,
      };
      if (
        !record ||
        !Array.isArray(rawThreads) ||
        !Number.isSafeInteger(total) ||
        (total as number) < 0 ||
        !Number.isSafeInteger(responsePage) ||
        (responsePage as number) < 1 ||
        !Number.isSafeInteger(pageSize) ||
        (pageSize as number) < 1 ||
        typeof hasMore !== "boolean" ||
        Object.values(countValues).some(
          (value) => !Number.isSafeInteger(value) || (value as number) < 0,
        )
      ) {
        fail("The server returned an unreadable enquiry page. Reload before using its counts.");
        return;
      }

      const threads = rawThreads.filter((thread): thread is EnquiryThread => {
        const enquiry = asRecord(asRecord(thread)?.enquiry);
        return enquiry?.businessId === businessId && typeof enquiry.id === "string";
      });
      const counts = countValues as StatusCounts;

      setRefreshError(null);
      setReloadVersion((current) => current + 1);
      setFilter(targetFilter);
      if (!background) setSelectedId(null);
      else {
        setSelectedId((current) =>
          current && threads.some((thread) => thread.enquiry.id === current) ? current : null,
        );
      }
      setState({
        status: "ready",
        threads,
        counts,
        total: total as number,
        page: responsePage as number,
        pageSize: pageSize as number,
        hasMore,
        filter: targetFilter,
      });
    } catch {
      fail("Could not reach the server. Check your connection and try again.");
    } finally {
      if (sequence === requestSequence.current) setRefreshing(false);
    }
  }, [businessId]);

  useEffect(() => {
    void load();
    return () => {
      requestSequence.current += 1;
    };
  }, [load]);

  const visible = state.status === "ready" ? state.threads : [];

  const selected = useMemo(() => {
    if (state.status !== "ready" || !selectedId) return null;
    return state.threads.find((thread) => thread.enquiry.id === selectedId) ?? null;
  }, [state, selectedId]);

  useEffect(() => {
    if (state.status !== "ready" || !focusAfterLoad.current) return;
    focusAfterLoad.current = false;
    headingRef.current?.focus();
  }, [state.status]);

  if (state.status === "loading") {
    return (
      <Card className="p-6" aria-busy="true">
        <h2 className="text-base font-bold text-foreground-primary font-display">
          Enquiries
        </h2>
        <p className="text-sm text-foreground-muted mt-1">Loading this business&apos;s enquiries…</p>
        <div className="mt-4 space-y-3" aria-hidden="true">
          <div className="h-20 w-full rounded-xl bg-surface-raised animate-pulse" />
          <div className="h-20 w-full rounded-xl bg-surface-raised animate-pulse" />
        </div>
      </Card>
    );
  }

  if (state.status === "unavailable") {
    return (
      <Card className="p-6">
        <h2 className="text-base font-bold text-foreground-primary font-display">
          Enquiries
        </h2>
        <p className="text-sm text-foreground-secondary mt-1.5 break-words" role="alert">
          {state.message}
        </p>
        <div className="mt-4">
          <Button variant="secondary" onClick={() => void load(false, 1, filter)}>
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
        notice={notice}
        refreshing={refreshing}
        refreshError={refreshError}
        reloadVersion={reloadVersion}
        onBack={() => {
          setSelectedId(null);
        }}
        onReload={() => void load(true, state.page, state.filter)}
        onChanged={async (message) => {
          setNotice(message);
          // The server also writes the lead and the activity rows, so the panel
          // reloads rather than guessing what changed. Keep the confirmed write
          // and selected thread visible while that read is in flight.
          await load(true, state.page, state.filter);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="text-base font-bold text-foreground-primary font-display focus:outline-none"
            >
              Enquiries
            </h2>
            <p className="text-xs text-foreground-muted mt-0.5">
              {state.total}{" "}
              {state.filter === "all"
                ? `enquir${state.total === 1 ? "y" : "ies"}`
                : `${FILTERS.find((item) => item.id === state.filter)?.label.toLowerCase()} enquiries`}{" "}
              stored for {businessName}. This page loaded {state.threads.length}; stage totals
              cover all stored enquiries.
            </p>
          </div>
          <Button variant="secondary" size="xs" onClick={() => void load(false, state.page, state.filter)}>
            <RefreshCw size={13} className="mr-1.5" />
            Reload
          </Button>
        </div>

        {notice && (
          <p
            className="mt-3 text-xs rounded-lg px-3 py-2 bg-success-soft text-success-text break-words"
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
                aria-pressed={state.filter === option.id}
                onClick={() => {
                  if (state.filter === option.id) return;
                  setSelectedId(null);
                  setNotice(null);
                  focusAfterLoad.current = true;
                  void load(false, 1, option.id);
                }}
                className={cn(
                  "rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                  state.filter === option.id
                    ? "border-accent bg-accent-soft text-accent-text"
                    : "border-border bg-surface text-foreground-secondary hover:border-border-strong",
                )}
              >
                {option.label}
                <span className="ml-1.5 tabular-nums text-foreground-muted">{count}</span>
              </button>
            );
          })}
        </div>
        <LeadPipelineStrip threads={state.threads} onSelect={setSelectedId} />
      </Card>

      {visible.length === 0 ? (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
              <Inbox size={18} className="text-accent-text" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground-primary">
                {state.total === 0
                  ? state.filter === "all"
                    ? "No enquiries yet"
                    : `No ${FILTERS.find((item) => item.id === state.filter)?.label.toLowerCase()} enquiries`
                  : "No enquiries on this page"}
              </h3>
              <p className="text-sm text-foreground-secondary mt-1">
                {state.total === 0
                  ? state.filter === "all"
                    ? "When a customer sends an enquiry it appears here with its thread, its lead and its activity."
                    : "This stage has no stored enquiries. Choose another stage to see its records."
                  : "This page is outside the remaining records. Go back a page or reload the current page."}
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
            <p className="text-sm text-foreground-muted">Choose an enquiry to read its thread.</p>
          </Card>
        </div>
      )}

      <nav
        aria-label="Enquiry pages"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2.5"
      >
        <p className="text-xs text-foreground-secondary" aria-live="polite">
          {visible.length === 0
            ? `No records on this page · ${state.total} stored`
            : `Showing ${(state.page - 1) * state.pageSize + 1}–${Math.min(
                state.page * state.pageSize,
                state.total,
              )} of ${state.total}`}
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="xs"
            disabled={state.page <= 1}
            onClick={() => {
              setSelectedId(null);
              setNotice(null);
              focusAfterLoad.current = true;
              void load(false, state.page - 1, state.filter);
            }}
          >
            Previous
          </Button>
          <span className="text-[11px] text-foreground-muted tabular-nums">
            Page {state.page}
          </span>
          <Button
            variant="secondary"
            size="xs"
            disabled={!state.hasMore}
            onClick={() => {
              setSelectedId(null);
              setNotice(null);
              focusAfterLoad.current = true;
              void load(false, state.page + 1, state.filter);
            }}
          >
            Next
          </Button>
        </div>
      </nav>
    </div>
  );
}
