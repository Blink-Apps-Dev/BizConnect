"use client";

/**
 * M10.4 — the customer side of the pipeline.
 *
 * One form, one endpoint: it posts to `/api/enquiries`, which carries no
 * session and reaches only the `submit_enquiry()` function. The business is
 * named by its handle, the optional item by its id, and the database refuses an
 * unknown handle, a foreign or archived item, a bad contact, a repeat subject
 * and more than three enquiries from one address in ten minutes.
 *
 * In this build the form sits inside the owner's Business screen, because there
 * is no public business page to put it on yet (see the milestone notes). Filing
 * from here is still a real submission: the enquiry, the customer row, the first
 * message and the activity entry are written by Postgres, and the same thread
 * then appears in the Business Inbox.
 */

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Check, Inbox, Send } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { BusinessProduct } from "@/lib/catalog/service";
import {
  CONTACT_NAME_MAX_LENGTH,
  CONTACT_PHONE_MAX_LENGTH,
  ENQUIRY_LIMIT_PER_WINDOW,
  ENQUIRY_RATE_WINDOW_MINUTES,
  MESSAGE_MAX_LENGTH,
  MESSAGE_MIN_LENGTH,
  SUBJECT_MAX_LENGTH,
  validateEnquirySubmission,
} from "@/lib/enquiries/validation";
import {
  INPUT_CLASS,
  readErrorMessage,
  readFieldErrors,
} from "@/app/components/businesses/shared";

interface SubmittedRef {
  enquiryId: string;
  status: string;
}

type ItemsState =
  | { status: "loading" }
  | { status: "ready"; items: BusinessProduct[] }
  | { status: "unavailable" };

const UUID_PREFIX = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;

/** Enough of the id to quote when following up, without exposing the whole key. */
export function enquiryReference(enquiryId: string): string {
  const normalised = enquiryId.toLowerCase();
  return UUID_PREFIX.test(normalised) ? normalised.slice(0, 8).toUpperCase() : "";
}

export function EnquiryComposer({
  businessId,
  businessHandle,
  businessName,
}: {
  businessId: string;
  businessHandle: string;
  businessName: string;
}) {
  const nameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const subjectId = useId();
  const messageId = useId();
  const itemId = useId();

  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [productId, setProductId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<SubmittedRef | null>(null);
  const [items, setItems] = useState<ItemsState>({ status: "loading" });

  // Only an owner or admin can read this business's catalogue, so the item
  // picker appears when it can and stays hidden when it cannot.
  const loadItems = useCallback(async () => {
    setItems({ status: "loading" });
    try {
      const response = await fetch(`/api/businesses/${businessId}/products`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setItems({ status: "unavailable" });
        return;
      }
      const products = (payload as { products?: unknown } | null)?.products;
      setItems({
        status: "ready",
        items: Array.isArray(products)
          ? (products as BusinessProduct[]).filter(
              (item) =>
                item &&
                typeof item.id === "string" &&
                item.archivedAt === null &&
                item.isAvailable,
            )
          : [],
      });
    } catch {
      setItems({ status: "unavailable" });
    }
  }, [businessId]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const selectableItems = useMemo(
    () => (items.status === "ready" ? items.items : []),
    [items],
  );

  const payload = useMemo(
    () => ({
      businessHandle,
      subject,
      message,
      contactName,
      contactEmail,
      contactPhone,
      productId: productId.length > 0 ? productId : null,
      source: "business_page",
    }),
    [businessHandle, subject, message, contactName, contactEmail, contactPhone, productId],
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const validation = validateEnquirySubmission(payload);
    if (!validation.ok) {
      const next: Record<string, string> = {};
      for (const error of validation.errors) next[error.field] = error.message;
      setErrors(next);
      setFeedback(validation.message);
      return;
    }

    setErrors({});
    setFeedback(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(validation.value),
      });
      const payloadRead: unknown = await response.json().catch(() => null);

      if (response.status === 201) {
        const record = payloadRead as { enquiryId?: unknown; status?: unknown } | null;
        const enquiryId = typeof record?.enquiryId === "string" ? record.enquiryId : "";
        const status = typeof record?.status === "string" ? record.status : "new";
        if (enquiryId.length > 0) {
          setSubmitted({ enquiryId, status });
          setSubject("");
          setMessage("");
          setContactPhone("");
          setProductId("");
          return;
        }
        setFeedback("Your enquiry was sent, but the reference could not be read.");
        return;
      }

      const fieldErrors = readFieldErrors(payloadRead);
      const next: Record<string, string> = {};
      for (const error of fieldErrors) next[error.field] = error.message;
      setErrors(next);
      setFeedback(
        readErrorMessage(payloadRead, "Your enquiry could not be sent. Please try again."),
      );
    } catch {
      setFeedback("Could not reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <Card className="p-6">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-success-soft flex items-center justify-center shrink-0">
            <Check size={18} className="text-success-text" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground-primary font-display">
              Enquiry sent to {businessName}
            </h2>
            <p className="text-sm text-foreground-secondary mt-1">
              Reference{" "}
              <span className="font-semibold tabular-nums">
                {enquiryReference(submitted.enquiryId) || submitted.enquiryId}
              </span>{" "}
              · status {submitted.status}. It is stored on this business and now waiting in
              the Business Inbox.
            </p>
            <p className="text-[11px] text-foreground-muted mt-2">
              Nothing was emailed or messaged to anyone. BizConnect records the enquiry.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setSubmitted(null);
              setFeedback(null);
            }}
          >
            Send another
          </Button>
          <Badge variant="outline">Same address: {ENQUIRY_LIMIT_PER_WINDOW} in {ENQUIRY_RATE_WINDOW_MINUTES} minutes</Badge>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Inbox size={15} className="text-accent-text" />
            <h2 className="text-base font-bold text-foreground-primary font-display">
              Send this business an enquiry
            </h2>
          </div>
          <p className="text-xs text-foreground-muted mt-1">
            This is the form a customer uses. It posts to{" "}
            <code className="mx-1">/api/enquiries</code> without a session, so the
            business can only be reached by its handle, @{businessHandle}.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor={nameId} className="text-xs font-semibold text-foreground-secondary">
              Your name <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <input
              id={nameId}
              name="contactName"
              type="text"
              value={contactName}
              onChange={(event) => setContactName(event.target.value)}
              maxLength={CONTACT_NAME_MAX_LENGTH}
              autoComplete="name"
              placeholder="e.g. Priya"
              disabled={submitting}
              className={cn(INPUT_CLASS, "mt-1 border-border")}
            />
          </div>

          <div>
            <label htmlFor={emailId} className="text-xs font-semibold text-foreground-secondary">
              Email
            </label>
            <input
              id={emailId}
              name="contactEmail"
              type="email"
              value={contactEmail}
              onChange={(event) => {
                setContactEmail(event.target.value);
                setErrors((current) => ({ ...current, contactEmail: "" }));
              }}
              autoComplete="email"
              placeholder="you@example.com"
              aria-invalid={errors.contactEmail ? true : undefined}
              disabled={submitting}
              className={cn(
                INPUT_CLASS,
                "mt-1",
                errors.contactEmail ? "border-danger" : "border-border",
              )}
            />
            <p
              className={cn(
                "text-[11px] mt-1",
                errors.contactEmail ? "text-danger-text" : "text-foreground-muted",
              )}
              role={errors.contactEmail ? "alert" : undefined}
            >
              {errors.contactEmail ?? "How this business recognises you next time."}
            </p>
          </div>

          <div>
            <label htmlFor={phoneId} className="text-xs font-semibold text-foreground-secondary">
              Phone <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <input
              id={phoneId}
              name="contactPhone"
              type="tel"
              value={contactPhone}
              onChange={(event) => {
                setContactPhone(event.target.value);
                setErrors((current) => ({ ...current, contactPhone: "" }));
              }}
              maxLength={CONTACT_PHONE_MAX_LENGTH}
              autoComplete="tel"
              placeholder="+91 98765 43210"
              aria-invalid={errors.contactPhone ? true : undefined}
              disabled={submitting}
              className={cn(
                INPUT_CLASS,
                "mt-1",
                errors.contactPhone ? "border-danger" : "border-border",
              )}
            />
            {errors.contactPhone && (
              <p className="text-[11px] mt-1 text-danger-text" role="alert">
                {errors.contactPhone}
              </p>
            )}
          </div>

          {selectableItems.length > 0 && (
            <div>
              <label htmlFor={itemId} className="text-xs font-semibold text-foreground-secondary">
                About which item?{" "}
                <span className="font-normal text-foreground-muted">(optional)</span>
              </label>
              <select
                id={itemId}
                name="productId"
                value={productId}
                onChange={(event) => setProductId(event.target.value)}
                disabled={submitting}
                className={cn(INPUT_CLASS, "mt-1 appearance-none border-border")}
              >
                <option value="">Not about a specific item</option>
                {selectableItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <p className="text-[11px] mt-1 text-foreground-muted">
                Only this business&apos;s own items are offered, and the database checks the
                id again before saving.
              </p>
            </div>
          )}

          <div className="sm:col-span-2">
            <label htmlFor={subjectId} className="text-xs font-semibold text-foreground-secondary">
              Subject
            </label>
            <input
              id={subjectId}
              name="subject"
              type="text"
              value={subject}
              onChange={(event) => {
                setSubject(event.target.value);
                setErrors((current) => ({ ...current, subject: "" }));
              }}
              maxLength={SUBJECT_MAX_LENGTH}
              placeholder="e.g. Price for the cotton tote in bulk"
              aria-invalid={errors.subject ? true : undefined}
              disabled={submitting}
              className={cn(
                INPUT_CLASS,
                "mt-1",
                errors.subject ? "border-danger" : "border-border",
              )}
            />
            <div className="mt-1 flex items-start justify-between gap-3">
              <p
                className={cn("text-[11px]", errors.subject ? "text-danger-text" : "text-foreground-muted")}
                role={errors.subject ? "alert" : undefined}
              >
                {errors.subject ?? "One line the business will recognise."}
              </p>
              <span className="text-[11px] text-foreground-muted tabular-nums shrink-0">
                {subject.trim().length}/{SUBJECT_MAX_LENGTH}
              </span>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor={messageId} className="text-xs font-semibold text-foreground-secondary">
              Message
            </label>
            <textarea
              id={messageId}
              name="message"
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                setErrors((current) => ({ ...current, message: "" }));
              }}
              maxLength={MESSAGE_MAX_LENGTH}
              rows={4}
              placeholder="What would you like to know?"
              aria-invalid={errors.message ? true : undefined}
              disabled={submitting}
              className={cn(
                INPUT_CLASS,
                "mt-1 resize-none",
                errors.message ? "border-danger" : "border-border",
              )}
            />
            <div className="mt-1 flex items-start justify-between gap-3">
              <p
                className={cn("text-[11px]", errors.message ? "text-danger-text" : "text-foreground-muted")}
                role={errors.message ? "alert" : undefined}
              >
                {errors.message ?? `At least ${MESSAGE_MIN_LENGTH} characters.`}
              </p>
              <span className="text-[11px] text-foreground-muted tabular-nums shrink-0">
                {message.trim().length}/{MESSAGE_MAX_LENGTH}
              </span>
            </div>
          </div>
        </div>

        <div aria-live="polite">
          {feedback && (
            <p className="text-xs rounded-lg px-3 py-2 bg-danger-soft text-danger-text" role="alert">
              {feedback}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" loading={submitting}>
            <Send size={13} className="mr-1.5" />
            Send enquiry
          </Button>
          <p className="text-[11px] text-foreground-muted">
            Saving writes one enquiry, one customer row for this business and the first
            message.
          </p>
        </div>
      </form>
    </Card>
  );
}
