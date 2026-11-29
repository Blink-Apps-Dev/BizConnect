"use client";

/**
 * M10.2C.1 — business creation and business profile.
 *
 * The screen has one job: take a signed-in person from "no business" to a real
 * business they own, then let them open it. Every state is explicit — signed
 * out, loading, provider unavailable, empty, allowance used, creating, created,
 * detail — and nothing is invented: the list, the plan allowance and the created
 * row all come from the database.
 *
 * Local demo mode shows a plain notice instead of a form, because there is no
 * account to attach a business to. A demo submission that looked saved would be
 * a lie.
 */

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Briefcase, Check, ChevronRight } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { useApp } from "@/app/context/AppContext";
import { Badge, Button, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  BUSINESS_CATEGORIES,
  BUSINESS_DESCRIPTION_MAX_LENGTH,
  BUSINESS_NAME_MAX_LENGTH,
  validateBusinessInput,
} from "@/lib/businesses/validation";
import type {
  BusinessLimit,
  BusinessView,
} from "@/lib/businesses/service";
import { BusinessProfileCard } from "@/app/components/businesses/BusinessProfileCard";
import { BusinessProductsPanel } from "@/app/components/businesses/BusinessProductsPanel";
import { EnquiryComposer } from "@/app/components/enquiries/EnquiryComposer";
import {
  INPUT_CLASS,
  readErrorMessage,
  readFieldErrors,
} from "@/app/components/businesses/shared";

type PortfolioState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; businesses: BusinessView[]; limit: BusinessLimit }
  | { status: "unavailable"; message: string };


/* ------------------------------------------------------------------ */
/* Creation form                                                      */
/* ------------------------------------------------------------------ */

function CreateBusinessForm({
  onCreated,
  disabled,
}: {
  onCreated: (business: BusinessView) => void;
  disabled: boolean;
}) {
  const nameId = useId();
  const categoryId = useId();
  const descriptionId = useId();
  const nameErrorId = useId();
  const categoryErrorId = useId();
  const descriptionErrorId = useId();

  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>(BUSINESS_CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || disabled) return;

    const validation = validateBusinessInput({ name, category, description });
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
      const response = await fetch("/api/businesses", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          name: validation.value.name,
          category: validation.value.category,
          description: validation.value.description,
        }),
      });
      const payload: unknown = await response.json().catch(() => null);

      if (response.status === 201) {
        const business = (payload as { business?: BusinessView } | null)?.business;
        if (business && typeof business.id === "string") {
          setName("");
          setCategory(BUSINESS_CATEGORIES[0]);
          setDescription("");
          onCreated(business);
          return;
        }
        setFeedback("Your business was created, but the response could not be read.");
        return;
      }

      const fieldErrors = readFieldErrors(payload);
      if (fieldErrors.length > 0) {
        const next: Record<string, string> = {};
        for (const error of fieldErrors) next[error.field] = error.message;
        setErrors(next);
      }

      setFeedback(
        readErrorMessage(
          payload,
          "Your business could not be created. Please try again.",
        ),
      );
    } catch {
      setFeedback("Could not reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <div>
        <label htmlFor={nameId} className="text-xs font-semibold text-foreground-secondary">
          Business name
        </label>
        <input
          id={nameId}
          name="name"
          type="text"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setErrors((current) => ({ ...current, name: "" }));
          }}
          maxLength={BUSINESS_NAME_MAX_LENGTH}
          autoComplete="organization"
          placeholder="e.g. Bloom Boutique"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={nameErrorId}
          disabled={submitting || disabled}
          className={cn(
            INPUT_CLASS,
            "mt-1",
            errors.name
              ? "border-danger focus:border-danger focus:ring-[#EF4444]/25"
              : "border-border",
          )}
        />
        <div className="mt-1 flex items-start justify-between gap-3">
          <p
            id={nameErrorId}
            className={cn("text-[11px]", errors.name ? "text-danger-text" : "text-foreground-muted")}
            role={errors.name ? "alert" : undefined}
          >
            {errors.name ?? "The name people will see for this business."}
          </p>
          <span className="text-[11px] text-foreground-muted tabular-nums shrink-0">
            {name.trim().length}/{BUSINESS_NAME_MAX_LENGTH}
          </span>
        </div>
      </div>

      <div>
        <label htmlFor={categoryId} className="text-xs font-semibold text-foreground-secondary">
          Category
        </label>
        <select
          id={categoryId}
          name="category"
          value={category}
          onChange={(event) => {
            setCategory(event.target.value);
            setErrors((current) => ({ ...current, category: "" }));
          }}
          aria-invalid={errors.category ? true : undefined}
          aria-describedby={categoryErrorId}
          disabled={submitting || disabled}
          className={cn(
            INPUT_CLASS,
            "mt-1 appearance-none",
            errors.category
              ? "border-danger focus:border-danger focus:ring-[#EF4444]/25"
              : "border-border",
          )}
        >
          {BUSINESS_CATEGORIES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <p
          id={categoryErrorId}
          className={cn("text-[11px] mt-1", errors.category ? "text-danger-text" : "text-foreground-muted")}
          role={errors.category ? "alert" : undefined}
        >
          {errors.category ?? "Used to group your business in BizConnect."}
        </p>
      </div>

      <div>
        <label htmlFor={descriptionId} className="text-xs font-semibold text-foreground-secondary">
          Short description <span className="font-normal text-foreground-muted">(optional)</span>
        </label>
        <textarea
          id={descriptionId}
          name="description"
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
            setErrors((current) => ({ ...current, description: "" }));
          }}
          maxLength={BUSINESS_DESCRIPTION_MAX_LENGTH}
          rows={3}
          placeholder="One or two sentences about what this business does."
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={descriptionErrorId}
          disabled={submitting || disabled}
          className={cn(
            INPUT_CLASS,
            "mt-1 resize-none",
            errors.description
              ? "border-danger focus:border-danger focus:ring-[#EF4444]/25"
              : "border-border",
          )}
        />
        <div className="mt-1 flex items-start justify-between gap-3">
          <p
            id={descriptionErrorId}
            className={cn(
              "text-[11px]",
              errors.description ? "text-danger-text" : "text-foreground-muted",
            )}
            role={errors.description ? "alert" : undefined}
          >
            {errors.description ?? "You can refine this later."}
          </p>
          <span className="text-[11px] text-foreground-muted tabular-nums shrink-0">
            {description.trim().length}/{BUSINESS_DESCRIPTION_MAX_LENGTH}
          </span>
        </div>
      </div>

      <div aria-live="polite">
        {feedback && (
          <p className="text-xs rounded-lg px-3 py-2 bg-danger-soft text-danger-text" role="alert">
            {feedback}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button type="submit" variant="primary" loading={submitting} disabled={disabled}>
          Create business
        </Button>
        <p className="text-[11px] text-foreground-muted">
          You become the owner. This cannot be undone here.
        </p>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Business detail                                                    */
/* ------------------------------------------------------------------ */

type BusinessSection = "overview" | "catalogue" | "enquiries";

const BUSINESS_SECTIONS: { id: BusinessSection; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "catalogue", label: "Products & services" },
  { id: "enquiries", label: "Enquiries" },
];

function BusinessDetail({
  business,
  onBack,
  onSaved,
}: {
  business: BusinessView;
  onBack: () => void;
  onSaved: (business: BusinessView) => void;
}) {
  const [section, setSection] = useState<BusinessSection>("overview");

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-semibold text-accent-text hover:underline"
      >
        ← All businesses
      </button>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Business sections">
        {BUSINESS_SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={section === item.id}
            onClick={() => setSection(item.id)}
            className={cn(
              "rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
              section === item.id
                ? "border-accent bg-accent-soft text-accent-text"
                : "border-border bg-surface text-foreground-secondary hover:border-border-strong",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {section === "overview" ? (
        <BusinessProfileCard business={business} onSaved={onSaved} />
      ) : section === "catalogue" ? (
        <BusinessProductsPanel
          businessId={business.id}
          businessCurrency={business.currency}
          role={business.role}
        />
      ) : business.handle.length === 0 ? (
        <Card className="p-6">
          <h2 className="text-base font-bold text-foreground-primary font-display">
            No enquiry address yet
          </h2>
          <p className="text-sm text-foreground-secondary mt-1.5">
            An enquiry is filed against a business handle, and this business does not have
            one. Set the handle on the Overview tab first.
          </p>
        </Card>
      ) : (
        <EnquiryComposer
          businessId={business.id}
          businessHandle={business.handle}
          businessName={business.name}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* View                                                               */
/* ------------------------------------------------------------------ */

export function BusinessView() {
  const auth = useAuth();
  const { authMode } = auth;
  const { user } = auth;
  const { setAuthOpen } = useApp();

  const [portfolio, setPortfolio] = useState<PortfolioState>({ status: "idle" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setPortfolio({ status: "loading" });
    try {
      const response = await fetch("/api/businesses", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const payload: unknown = await response.json().catch(() => null);

      if (response.status === 401) {
        setPortfolio({
          status: "unavailable",
          message:
            "The request to load your businesses was unauthorized. Try again or sign in again.",
        });
        return;
      }

      if (!response.ok) {
        setPortfolio({
          status: "unavailable",
          message: "Your businesses could not be loaded. Please try again.",
        });
        return;
      }

      const record =
        payload !== null && typeof payload === "object"
          ? (payload as { businesses?: unknown; limit?: unknown })
          : {};
      const businesses = Array.isArray(record.businesses)
        ? (record.businesses as BusinessView[]).filter(
            (item) => item && typeof item.id === "string",
          )
        : [];
      const rawLimit = record.limit as Partial<BusinessLimit> | undefined;
      const accountLimit =
        typeof rawLimit?.accountLimit === "number" ? rawLimit.accountLimit : 1;

      setPortfolio({
        status: "ready",
        businesses,
        limit: {
          accountLimit,
          owned: businesses.length,
          canCreate: businesses.length < accountLimit,
        },
      });
    } catch {
      setPortfolio({
        status: "unavailable",
        message: "Your businesses could not be loaded. Please try again.",
      });
    }
  }, []);

  useEffect(() => {
    if (authMode !== "supabase" || !user) {
      setPortfolio({ status: "idle" });
      return;
    }
    void load();
  }, [authMode, user?.id, load]);

  const selected = useMemo(() => {
    if (portfolio.status !== "ready" || !selectedId) return null;
    return portfolio.businesses.find((business) => business.id === selectedId) ?? null;
  }, [portfolio, selectedId]);

  /* ---------------------------------------------------------------- */
  /* Local demo                                                       */
  /* ---------------------------------------------------------------- */

  if (authMode !== "supabase") {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6">
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
              <Briefcase size={18} className="text-accent-text" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-foreground-primary font-display">
                  Business
                </h1>
                <Badge variant="outline">Local demo</Badge>
              </div>
              <p className="text-sm text-foreground-secondary mt-1.5">
                Creating a business needs a signed-in BizConnect account. This
                browser demo has no account, so no business is created and nothing
                here is saved.
              </p>
              <p className="text-xs text-foreground-muted mt-2">
                Set <code className="mx-1">AUTH_MODE=supabase</code> with a Supabase
                project to try the real workflow.
              </p>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Signed out / loading                                             */
  /* ---------------------------------------------------------------- */

  if (!user && auth.status === "loading") {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6">
        <Card className="p-6" aria-busy="true">
          <h1 className="text-lg font-bold text-foreground-primary font-display">
            Business
          </h1>
          <p className="text-sm text-foreground-muted mt-1">Checking your session…</p>
          <div className="mt-4 space-y-3" aria-hidden="true">
            <div className="h-3 w-2/3 rounded bg-surface-raised animate-pulse" />
            <div className="h-24 w-full rounded-xl bg-surface-raised animate-pulse" />
          </div>
        </Card>
      </div>
    );
  }

  if (!user) {
    const unavailable = auth.status === "error";
    const checking = auth.status === "loading";
    return (
      <div className="max-w-3xl mx-auto px-4 py-6">
        <Card className="p-6" aria-busy={checking}>
          <h1 className="text-lg font-bold text-foreground-primary font-display">
            Business
          </h1>
          <p className="text-sm text-foreground-secondary mt-1.5" role={unavailable ? "alert" : checking ? "status" : undefined}>
            {checking
              ? "Checking your session…"
              : unavailable
                ? auth.error ?? "We could not verify your session right now."
                : "Sign in to create a business and manage it."}
          </p>
          {!checking && (
            <div className="mt-4">
              {unavailable ? (
                <Button variant="secondary" onClick={() => void auth.refresh()}>
                  Try again
                </Button>
              ) : (
                <Button variant="primary" onClick={() => setAuthOpen(true)}>
                  Sign in
                </Button>
              )}
            </div>
          )}
        </Card>
      </div>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Loading / unavailable                                            */
  /* ---------------------------------------------------------------- */

  if (portfolio.status === "loading" || portfolio.status === "idle") {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6">
        <Card className="p-6" aria-busy="true">
          <h1 className="text-lg font-bold text-foreground-primary font-display">
            Business
          </h1>
          <p className="text-sm text-foreground-muted mt-1">Loading your businesses…</p>
          <div className="mt-4 space-y-3" aria-hidden="true">
            <div className="h-24 w-full rounded-xl bg-surface-raised animate-pulse" />
          </div>
        </Card>
      </div>
    );
  }

  if (portfolio.status === "unavailable") {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6">
        <Card className="p-6">
          <h1 className="text-lg font-bold text-foreground-primary font-display">
            Business
          </h1>
          <p className="text-sm text-foreground-secondary mt-1.5 break-words" role="alert">
            {portfolio.message}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
            <Button variant="primary" onClick={() => setAuthOpen(true)}>
              Sign in again
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const { businesses, limit } = portfolio;
  const remaining = Math.max(0, limit.accountLimit - limit.owned);

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground-primary font-display">
            Business
          </h1>
          <p className="text-sm text-foreground-muted mt-0.5">
            {limit.owned} of {limit.accountLimit} business
            {limit.accountLimit === 1 ? "" : "es"} used on this account.
          </p>
        </div>
        {selected && (
          <Badge variant="outline">
            Viewing {selected.name}
          </Badge>
        )}
      </div>

      {notice && (
        <p
          className="text-xs rounded-lg px-3 py-2 bg-success-soft text-success-text flex items-center gap-1.5"
          role="status"
        >
          <Check size={13} />
          {notice}
        </p>
      )}

      {selected ? (
        <BusinessDetail
          business={selected}
          onSaved={(updated) => {
            // The row shown is always the row the server returned.
            setPortfolio((current) =>
              current.status === "ready"
                ? {
                    ...current,
                    businesses: current.businesses.map((item) =>
                      item.id === updated.id ? updated : item,
                    ),
                  }
                : current,
            );
            setNotice(null);
          }}
          onBack={() => {
            setSelectedId(null);
            setNotice(null);
          }}
        />
      ) : (
        <>
          {businesses.length === 0 ? (
            <Card className="p-6">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
                  <Briefcase size={18} className="text-accent-text" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-foreground-primary font-display">
                    You have no business yet
                  </h2>
                  <p className="text-sm text-foreground-secondary mt-1">
                    Create one to get an owner account. The name you choose is shown
                    to people you work with in BizConnect.
                  </p>
                </div>
              </div>
            </Card>
          ) : (
            <div className="space-y-3">
              {businesses.map((business) => (
                <Card key={business.id} hover className="p-5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(business.id);
                      setNotice(null);
                    }}
                    className="w-full flex items-center gap-3 text-left"
                    aria-label={`Open ${business.name}`}
                  >
                    <div className="w-11 h-11 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
                      <Briefcase size={18} className="text-accent-text" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground-primary truncate">
                        {business.name}
                      </p>
                      <p className="text-xs text-foreground-muted truncate">
                        {business.category || "General"}
                        {business.handle ? ` · @${business.handle}` : ""}
                      </p>
                    </div>
                    <Badge variant="success">
                      {business.role === "owner" ? "Owner" : business.role}
                    </Badge>
                    <ChevronRight size={16} className="text-border-strong shrink-0" />
                  </button>
                </Card>
              ))}
            </div>
          )}

          {limit.canCreate ? (
            <Card className="p-6">
              <div className="mb-4">
                <h2 className="text-base font-bold text-foreground-primary font-display">
                  {businesses.length === 0 ? "Create your business" : "Add another business"}
                </h2>
                <p className="text-xs text-foreground-muted mt-0.5">
                  {remaining} slot{remaining === 1 ? "" : "s"} left on your current plan.
                </p>
              </div>
              <CreateBusinessForm
                disabled={false}
                onCreated={(business) => {
                  setNotice(`${business.name} was created. You are its owner.`);
                  setSelectedId(business.id);
                  void load();
                }}
              />
            </Card>
          ) : (
            <Card className="p-6">
              <h2 className="text-base font-bold text-foreground-primary font-display">
                Business allowance reached
              </h2>
              <p className="text-sm text-foreground-secondary mt-1.5">
                This account can own {limit.accountLimit} business
                {limit.accountLimit === 1 ? "" : "es"} on its current plan, and all
                of them are in use. The limit is enforced by the database, not by
                this screen.
              </p>
              <p className="text-xs text-foreground-muted mt-2">
                Additional businesses require a plan change. Payments are not part
                of this build.
              </p>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
