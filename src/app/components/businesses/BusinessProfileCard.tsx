"use client";

/**
 * M10.2C.2 — business profile: view and edit.
 *
 * The read view shows exactly the fields the database returned, and the edit
 * view sends exactly the fields the server accepts. There is no local draft
 * persistence and no optimistic overwrite: the card only shows the values from
 * the response, so a save that did not happen can never look like it did.
 */

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Check, Clock, MapPin, Pencil, Shield } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  BUSINESS_CATEGORIES,
  BUSINESS_COUNTRIES,
  BUSINESS_CURRENCIES,
  BUSINESS_DESCRIPTION_MAX_LENGTH,
  BUSINESS_NAME_MAX_LENGTH,
  validateBusinessProfileInput,
} from "@/lib/businesses/validation";
import type { BusinessView } from "@/lib/businesses/service";
import {
  canManageBusiness,
  formatDate,
  INPUT_CLASS,
  readErrorMessage,
  readFieldErrors,
} from "./shared";

const CITY_MAX = 120;
const REGION_MAX = 120;

interface Props {
  business: BusinessView;
  onSaved: (business: BusinessView) => void;
}

function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  counter,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  counter?: string;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="text-xs font-semibold text-foreground-secondary">
        {label}
      </label>
      <div className="mt-1">{children}</div>
      <div className="mt-1 flex items-start justify-between gap-3">
        <p
          className={cn("text-[11px]", error ? "text-danger-text" : "text-foreground-muted")}
          role={error ? "alert" : undefined}
        >
          {error ?? hint ?? ""}
        </p>
        {counter && (
          <span className="text-[11px] text-foreground-muted tabular-nums shrink-0">{counter}</span>
        )}
      </div>
    </div>
  );
}

export function BusinessProfileCard({ business, onSaved }: Props) {
  const nameId = useId();
  const categoryId = useId();
  const descriptionId = useId();
  const cityId = useId();
  const regionId = useId();
  const countryId = useId();
  const currencyId = useId();

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(business.name);
  const [category, setCategory] = useState(business.category || BUSINESS_CATEGORIES[0]);
  const [description, setDescription] = useState(business.description);
  const [city, setCity] = useState(business.city);
  const [region, setRegion] = useState(business.region);
  const [countryCode, setCountryCode] = useState(business.countryCode || "IN");
  const [currency, setCurrency] = useState(business.currency || "INR");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canEdit = canManageBusiness(business.role);
  const created = formatDate(business.createdAt);
  const location = [business.city, business.region].filter(Boolean).join(", ");

  const countryOptions = BUSINESS_COUNTRIES.some((option) => option.code === countryCode)
    ? BUSINESS_COUNTRIES
    : [...BUSINESS_COUNTRIES, { code: countryCode, label: countryCode }];
  const currencyOptions = (BUSINESS_CURRENCIES as readonly string[]).includes(currency)
    ? BUSINESS_CURRENCIES
    : [...BUSINESS_CURRENCIES, currency];

  function startEditing() {
    setName(business.name);
    setCategory(business.category || BUSINESS_CATEGORIES[0]);
    setDescription(business.description);
    setCity(business.city);
    setRegion(business.region);
    setCountryCode(business.countryCode || "IN");
    setCurrency(business.currency || "INR");
    setErrors({});
    setFeedback(null);
    setNotice(null);
    setEditing(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const validation = validateBusinessProfileInput({
      name,
      category,
      description,
      city,
      region,
      countryCode,
      currency,
    });

    if (!validation.ok) {
      const next: Record<string, string> = {};
      for (const error of validation.errors) next[error.field] = error.message;
      setErrors(next);
      setFeedback(validation.message);
      return;
    }

    setErrors({});
    setFeedback(null);
    setSaving(true);

    try {
      const response = await fetch(`/api/businesses/${business.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(validation.value),
      });
      const payload: unknown = await response.json().catch(() => null);

      if (response.ok) {
        const saved = (payload as { business?: BusinessView } | null)?.business;
        if (saved && typeof saved.id === "string") {
          onSaved(saved);
          setName(saved.name);
          setCategory(saved.category);
          setDescription(saved.description);
          setCity(saved.city);
          setRegion(saved.region);
          setCountryCode(saved.countryCode);
          setCurrency(saved.currency);
          setEditing(false);
          setNotice("Business details saved.");
          return;
        }
        setFeedback("Your changes were saved, but the response could not be read.");
        return;
      }

      const fieldErrors = readFieldErrors(payload);
      if (fieldErrors.length > 0) {
        const next: Record<string, string> = {};
        for (const error of fieldErrors) next[error.field] = error.message;
        setErrors(next);
      }

      setFeedback(
        readErrorMessage(payload, "Your business details could not be saved. Please try again."),
      );
    } catch {
      setFeedback("Could not reach the server. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-accent-soft flex items-center justify-center shrink-0">
            <Shield size={19} className="text-accent-text" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-foreground-primary font-display truncate">
              {business.name}
            </h2>
            <p className="text-sm text-foreground-muted truncate">
              {business.handle ? `@${business.handle}` : "Handle pending"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">
            {business.role === "owner" ? "Owner" : business.role}
          </Badge>
          {canEdit && !editing && (
            <Button variant="secondary" onClick={startEditing}>
              <Pencil size={13} className="mr-1.5" />
              Edit details
            </Button>
          )}
        </div>
      </div>

      {notice && !editing && (
        <p
          className="mt-4 text-xs rounded-lg px-3 py-2 bg-success-soft text-success-text flex items-center gap-1.5"
          role="status"
        >
          <Check size={13} />
          {notice}
        </p>
      )}

      {!editing ? (
        <>
          <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-surface-raised border border-border px-3 py-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                Category
              </dt>
              <dd className="text-sm text-foreground-primary mt-0.5">{business.category || "General"}</dd>
            </div>
            <div className="rounded-xl bg-surface-raised border border-border px-3 py-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                Status
              </dt>
              <dd className="text-sm text-foreground-primary mt-0.5 capitalize">{business.status}</dd>
            </div>
            <div className="rounded-xl bg-surface-raised border border-border px-3 py-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                Location
              </dt>
              <dd className="text-sm text-foreground-primary mt-0.5 flex items-start gap-1.5">
                <MapPin size={13} className="text-foreground-muted mt-0.5 shrink-0" />
                {location || `Not set · ${business.countryCode}`}
              </dd>
            </div>
            <div className="rounded-xl bg-surface-raised border border-border px-3 py-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                Currency
              </dt>
              <dd className="text-sm text-foreground-primary mt-0.5">{business.currency}</dd>
            </div>
            {created && (
              <div className="rounded-xl bg-surface-raised border border-border px-3 py-2.5 sm:col-span-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                  Created
                </dt>
                <dd className="text-sm text-foreground-primary mt-0.5 flex items-center gap-1.5">
                  <Clock size={13} className="text-foreground-muted" />
                  {created}
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
              Description
            </p>
            <p className="text-sm text-foreground-secondary leading-relaxed mt-1">
              {business.description || "No description yet."}
            </p>
          </div>

          {!canEdit && (
            <p className="mt-5 text-[11px] text-foreground-muted">
              Your role on this business is {business.role}. Only an owner or admin can
              change its details.
            </p>
          )}
        </>
      ) : (
        <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Business name"
              htmlFor={nameId}
              error={errors.name}
              hint="The name people see for this business."
              counter={`${name.trim().length}/${BUSINESS_NAME_MAX_LENGTH}`}
            >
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
                aria-invalid={errors.name ? true : undefined}
                disabled={saving}
                className={cn(
                  INPUT_CLASS,
                  errors.name ? "border-danger" : "border-border",
                )}
              />
            </Field>

            <Field
              label="Category"
              htmlFor={categoryId}
              error={errors.category}
              hint="Used to group your business in BizConnect."
            >
              <select
                id={categoryId}
                name="category"
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value);
                  setErrors((current) => ({ ...current, category: "" }));
                }}
                aria-invalid={errors.category ? true : undefined}
                disabled={saving}
                className={cn(
                  INPUT_CLASS,
                  "appearance-none",
                  errors.category ? "border-danger" : "border-border",
                )}
              >
                {BUSINESS_CATEGORIES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field
            label="Short description"
            htmlFor={descriptionId}
            error={errors.description}
            hint="One or two sentences about what this business does."
            counter={`${description.trim().length}/${BUSINESS_DESCRIPTION_MAX_LENGTH}`}
          >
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
              aria-invalid={errors.description ? true : undefined}
              disabled={saving}
              className={cn(
                INPUT_CLASS,
                "resize-none",
                errors.description ? "border-danger" : "border-border",
              )}
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="City"
              htmlFor={cityId}
              error={errors.city}
              hint="Optional."
              counter={`${city.trim().length}/${CITY_MAX}`}
            >
              <input
                id={cityId}
                name="city"
                type="text"
                value={city}
                onChange={(event) => {
                  setCity(event.target.value);
                  setErrors((current) => ({ ...current, city: "" }));
                }}
                maxLength={CITY_MAX}
                aria-invalid={errors.city ? true : undefined}
                disabled={saving}
                className={cn(INPUT_CLASS, errors.city ? "border-danger" : "border-border")}
              />
            </Field>

            <Field
              label="Region or state"
              htmlFor={regionId}
              error={errors.region}
              hint="Optional."
              counter={`${region.trim().length}/${REGION_MAX}`}
            >
              <input
                id={regionId}
                name="region"
                type="text"
                value={region}
                onChange={(event) => {
                  setRegion(event.target.value);
                  setErrors((current) => ({ ...current, region: "" }));
                }}
                maxLength={REGION_MAX}
                aria-invalid={errors.region ? true : undefined}
                disabled={saving}
                className={cn(INPUT_CLASS, errors.region ? "border-danger" : "border-border")}
              />
            </Field>

            <Field label="Country" htmlFor={countryId} error={errors.countryCode} hint="ISO country.">
              <select
                id={countryId}
                name="countryCode"
                value={countryCode}
                onChange={(event) => {
                  setCountryCode(event.target.value);
                  setErrors((current) => ({ ...current, countryCode: "" }));
                }}
                disabled={saving}
                className={cn(
                  INPUT_CLASS,
                  "appearance-none",
                  errors.countryCode ? "border-danger" : "border-border",
                )}
              >
                {countryOptions.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Currency"
              htmlFor={currencyId}
              error={errors.currency}
              hint="Used for products and services."
            >
              <select
                id={currencyId}
                name="currency"
                value={currency}
                onChange={(event) => {
                  setCurrency(event.target.value);
                  setErrors((current) => ({ ...current, currency: "" }));
                }}
                disabled={saving}
                className={cn(
                  INPUT_CLASS,
                  "appearance-none",
                  errors.currency ? "border-danger" : "border-border",
                )}
              >
                {currencyOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div aria-live="polite">
            {feedback && (
              <p className="text-xs rounded-lg px-3 py-2 bg-danger-soft text-danger-text" role="alert">
                {feedback}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" loading={saving}>
              Save changes
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => {
                setEditing(false);
                setErrors({});
                setFeedback(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
