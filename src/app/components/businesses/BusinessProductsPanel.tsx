"use client";

/**
 * M10.2C.2 — products and services for one business.
 *
 * Every row shown here came from the API for this business and nothing is
 * optimistic: a mutation replaces a row only after the server confirmed it. Money
 * arrives as integer minor units and is formatted with string arithmetic, so no
 * price is ever rounded through a floating-point value.
 *
 * Archived items stay visible under their own heading and are read-only. There is
 * no delete control, because the database has no DELETE policy or grant.
 */

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import {
  Archive,
  Check,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Wrench,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  formatMinorUnits,
  ITEM_TYPES,
  PRODUCT_CURRENCIES,
  PRODUCT_DESCRIPTION_MAX_LENGTH,
  PRODUCT_NAME_MAX_LENGTH,
  toMoneyInputValue,
  validateProductInput,
  type ItemType,
} from "@/lib/catalog/validation";
import type { BusinessProduct } from "@/lib/catalog/service";
import {
  canManageBusiness,
  INPUT_CLASS,
  readErrorMessage,
  readFieldErrors,
  type FieldError,
} from "./shared";

type ListState =
  | { status: "loading" }
  | { status: "ready"; products: BusinessProduct[] }
  | { status: "unavailable" };

interface Draft {
  name: string;
  description: string;
  itemType: ItemType;
  price: string;
  currency: string;
  isAvailable: boolean;
}

interface Props {
  businessId: string;
  businessCurrency: string;
  role: string;
}

type SubmitResult = { ok: true } | { ok: false; errors: FieldError[]; message: string };

function typeLabel(itemType: string): string {
  return itemType === "service" ? "Service" : "Product";
}

/* ------------------------------------------------------------------ */
/* Item form                                                          */
/* ------------------------------------------------------------------ */

function ProductForm({
  initial,
  defaultCurrency,
  submitLabel,
  saving,
  onSubmit,
  onCancel,
}: {
  initial: BusinessProduct | null;
  defaultCurrency: string;
  submitLabel: string;
  saving: boolean;
  onSubmit: (draft: Draft) => Promise<SubmitResult>;
  onCancel: () => void;
}) {
  const nameId = useId();
  const typeId = useId();
  const priceId = useId();
  const currencyId = useId();
  const descriptionId = useId();
  const availableId = useId();

  const [name, setName] = useState(initial?.name ?? "");
  const [itemType, setItemType] = useState<ItemType>(
    initial?.itemType === "service" ? "service" : "product",
  );
  const [price, setPrice] = useState(
    initial ? toMoneyInputValue(initial.priceMinorUnits) : "",
  );
  const [currency, setCurrency] = useState(
    initial?.currency ?? (defaultCurrency.length === 3 ? defaultCurrency : "INR"),
  );
  const [description, setDescription] = useState(initial?.description ?? "");
  const [isAvailable, setIsAvailable] = useState(initial?.isAvailable ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const currencyOptions = (PRODUCT_CURRENCIES as readonly string[]).includes(currency)
    ? PRODUCT_CURRENCIES
    : [...PRODUCT_CURRENCIES, currency];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const validation = validateProductInput({
      name,
      description,
      itemType,
      price,
      currency,
      isAvailable,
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

    const result = await onSubmit({
      name: validation.value.name,
      description: validation.value.description,
      itemType: validation.value.itemType,
      price: price.trim(),
      currency: validation.value.currency,
      isAvailable: validation.value.isAvailable,
    });

    if (!result.ok) {
      const next: Record<string, string> = {};
      for (const error of result.errors) next[error.field] = error.message;
      setErrors(next);
      setFeedback(result.message);
    }
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit} noValidate>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label htmlFor={nameId} className="text-xs font-semibold text-foreground-secondary">
            Item name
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
            maxLength={PRODUCT_NAME_MAX_LENGTH}
            placeholder={itemType === "service" ? "e.g. Brand audit" : "e.g. Cotton tote bag"}
            aria-invalid={errors.name ? true : undefined}
            disabled={saving}
            className={cn(
              INPUT_CLASS,
              "mt-1",
              errors.name ? "border-danger" : "border-border",
            )}
          />
          <p
            className={cn("text-[11px] mt-1", errors.name ? "text-danger-text" : "text-foreground-muted")}
            role={errors.name ? "alert" : undefined}
          >
            {errors.name ?? "The name your customers will see."}
          </p>
        </div>

        <div>
          <label htmlFor={typeId} className="text-xs font-semibold text-foreground-secondary">
            Type
          </label>
          <select
            id={typeId}
            name="itemType"
            value={itemType}
            onChange={(event) => setItemType(event.target.value as ItemType)}
            disabled={saving}
            className={cn(INPUT_CLASS, "mt-1 appearance-none border-border")}
          >
            {ITEM_TYPES.map((option) => (
              <option key={option} value={option}>
                {typeLabel(option)}
              </option>
            ))}
          </select>
          <p className="text-[11px] mt-1 text-foreground-muted">A physical product or a service.</p>
        </div>

        <div>
          <label htmlFor={priceId} className="text-xs font-semibold text-foreground-secondary">
            Price
          </label>
          <input
            id={priceId}
            name="price"
            type="text"
            inputMode="decimal"
            value={price}
            onChange={(event) => {
              setPrice(event.target.value);
              setErrors((current) => ({ ...current, price: "" }));
            }}
            placeholder="0.00"
            aria-invalid={errors.price ? true : undefined}
            disabled={saving}
            className={cn(
              INPUT_CLASS,
              "mt-1",
              errors.price ? "border-danger" : "border-border",
            )}
          />
          <p
            className={cn("text-[11px] mt-1", errors.price ? "text-danger-text" : "text-foreground-muted")}
            role={errors.price ? "alert" : undefined}
          >
            {errors.price ?? "Up to two decimal places. Leave blank for free."}
          </p>
        </div>

        <div>
          <label htmlFor={currencyId} className="text-xs font-semibold text-foreground-secondary">
            Currency
          </label>
          <select
            id={currencyId}
            name="currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            disabled={saving}
            className={cn(INPUT_CLASS, "mt-1 appearance-none border-border")}
          >
            {currencyOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <p className="text-[11px] mt-1 text-foreground-muted">
            Stored with the item, so a later price change does not rewrite history.
          </p>
        </div>

        <div>
          <label htmlFor={availableId} className="text-xs font-semibold text-foreground-secondary">
            Availability
          </label>
          <label
            htmlFor={availableId}
            className="mt-1 flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground-primary"
          >
            <input
              id={availableId}
              name="isAvailable"
              type="checkbox"
              checked={isAvailable}
              onChange={(event) => setIsAvailable(event.target.checked)}
              disabled={saving}
              className="h-4 w-4 rounded border-border-strong text-accent-text focus:ring-accent/40"
            />
            Currently available
          </label>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor={descriptionId} className="text-xs font-semibold text-foreground-secondary">
            Description <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <textarea
            id={descriptionId}
            name="description"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              setErrors((current) => ({ ...current, description: "" }));
            }}
            maxLength={PRODUCT_DESCRIPTION_MAX_LENGTH}
            rows={2}
            aria-invalid={errors.description ? true : undefined}
            disabled={saving}
            className={cn(
              INPUT_CLASS,
              "mt-1 resize-none",
              errors.description ? "border-danger" : "border-border",
            )}
          />
          <div className="mt-1 flex items-start justify-between gap-3">
            <p
              className={cn(
                "text-[11px]",
                errors.description ? "text-danger-text" : "text-foreground-muted",
              )}
              role={errors.description ? "alert" : undefined}
            >
              {errors.description ?? "What the customer gets."}
            </p>
            <span className="text-[11px] text-foreground-muted tabular-nums shrink-0">
              {description.length}/{PRODUCT_DESCRIPTION_MAX_LENGTH}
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

      <div className="flex items-center gap-2">
        <Button type="submit" variant="primary" loading={saving}>
          {submitLabel}
        </Button>
        <Button type="button" variant="secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Panel                                                              */
/* ------------------------------------------------------------------ */

export function BusinessProductsPanel({ businessId, businessCurrency, role }: Props) {
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  const canManage = canManageBusiness(role);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    setFailure(null);
    try {
      const response = await fetch(`/api/businesses/${businessId}/products`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        setState({ status: "unavailable" });
        if (response.status === 403) {
          setFailure("You do not have access to this business's products.");
        }
        return;
      }

      const products = (payload as { products?: unknown } | null)?.products;
      setState({
        status: "ready",
        products: Array.isArray(products)
          ? (products as BusinessProduct[]).filter(
              (item) => item !== null && typeof item.id === "string",
            )
          : [],
      });
    } catch {
      setState({ status: "unavailable" });
    }
  }, [businessId]);

  useEffect(() => {
    void load();
  }, [load]);

  function upsert(product: BusinessProduct) {
    setState((current) => {
      if (current.status !== "ready") return current;
      const exists = current.products.some((item) => item.id === product.id);
      return {
        status: "ready",
        products: exists
          ? current.products.map((item) => (item.id === product.id ? product : item))
          : [product, ...current.products],
      };
    });
  }

  function resultFrom(
    payload: unknown,
    fallback: string,
  ): { ok: false; errors: FieldError[]; message: string } {
    return {
      ok: false,
      errors: readFieldErrors(payload),
      message: readErrorMessage(payload, fallback),
    };
  }

  async function saveProduct(draft: Draft, productId: string | null): Promise<SubmitResult> {
    setSaving(true);
    setFailure(null);
    setNotice(null);

    try {
      const url = productId
        ? `/api/businesses/${businessId}/products/${productId}`
        : `/api/businesses/${businessId}/products`;

      const response = await fetch(url, {
        method: productId ? "PATCH" : "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          name: draft.name,
          description: draft.description,
          itemType: draft.itemType,
          price: draft.price,
          currency: draft.currency,
          isAvailable: draft.isAvailable,
        }),
      });
      const payload: unknown = await response.json().catch(() => null);

      if (response.ok) {
        const product = (payload as { product?: BusinessProduct } | null)?.product;
        if (product && typeof product.id === "string") {
          upsert(product);
          setAdding(false);
          setEditingId(null);
          setNotice(
            productId
              ? "Item updated."
              : `${typeLabel(product.itemType)} added to this business.`,
          );
          return { ok: true };
        }
        return {
          ok: false,
          errors: [],
          message: "The item was saved, but the response could not be read.",
        };
      }

      return resultFrom(payload, "This item could not be saved. Please try again.");
    } catch {
      return {
        ok: false,
        errors: [],
        message: "Could not reach the server. Check your connection and try again.",
      };
    } finally {
      setSaving(false);
    }
  }

  async function archiveProduct(product: BusinessProduct) {
    setArchivingId(product.id);
    setFailure(null);
    setNotice(null);

    try {
      const response = await fetch(
        `/api/businesses/${businessId}/products/${product.id}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            name: product.name,
            description: product.description,
            itemType: product.itemType,
            price: toMoneyInputValue(product.priceMinorUnits),
            currency: product.currency,
            isAvailable: product.isAvailable,
            archived: true,
          }),
        },
      );
      const payload: unknown = await response.json().catch(() => null);

      if (response.ok) {
        const archived = (payload as { product?: BusinessProduct } | null)?.product;
        if (archived && typeof archived.id === "string") {
          upsert(archived);
          setConfirmArchiveId(null);
          setNotice(`${archived.name} was archived. It is no longer in the active list.`);
          return;
        }
        setFailure("The item was archived, but the response could not be read. Reload to check.");
        return;
      }

      setFailure(readErrorMessage(payload, "This item could not be archived."));
      setConfirmArchiveId(null);
    } catch {
      setFailure("Could not reach the server. Check your connection and try again.");
    } finally {
      setArchivingId(null);
    }
  }

  if (state.status === "loading") {
    return (
      <Card className="p-6" aria-busy="true">
        <h2 className="text-base font-bold text-foreground-primary font-display">
          Products &amp; services
        </h2>
        <p className="text-sm text-foreground-muted mt-1">Loading this business&apos;s catalogue…</p>
        <div className="mt-4 space-y-3" aria-hidden="true">
          <div className="h-16 w-full rounded-xl bg-surface-raised animate-pulse" />
          <div className="h-16 w-full rounded-xl bg-surface-raised animate-pulse" />
        </div>
      </Card>
    );
  }

  if (state.status === "unavailable") {
    return (
      <Card className="p-6">
        <h2 className="text-base font-bold text-foreground-primary font-display">
          Products &amp; services
        </h2>
        <p className="text-sm text-foreground-secondary mt-1.5" role="alert">
          {failure ?? "This business's products could not be loaded. Please try again."}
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

  const products = state.products;
  const active = products.filter((product) => product.archivedAt === null);
  const archived = products.filter((product) => product.archivedAt !== null);

  return (
    <div className="space-y-4">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-foreground-primary font-display">
              Products &amp; services
            </h2>
            <p className="text-xs text-foreground-muted mt-0.5">
              {active.length} active item{active.length === 1 ? "" : "s"}
              {archived.length > 0
                ? ` · ${archived.length} archived`
                : ""}{" "}
              in {businessCurrency}.
            </p>
          </div>
          {canManage && !adding && (
            <Button
              variant="primary"
              onClick={() => {
                setAdding(true);
                setEditingId(null);
                setNotice(null);
                setFailure(null);
              }}
            >
              <Plus size={14} className="mr-1.5" />
              Add item
            </Button>
          )}
        </div>

        {notice && (
          <p
            className="mt-4 text-xs rounded-lg px-3 py-2 bg-success-soft text-success-text flex items-center gap-1.5"
            role="status"
          >
            <Check size={13} />
            {notice}
          </p>
        )}

        {failure && (
          <p className="mt-4 text-xs rounded-lg px-3 py-2 bg-danger-soft text-danger-text" role="alert">
            {failure}
          </p>
        )}

        {!canManage && (
          <p className="mt-4 text-xs text-foreground-muted">
            Your role is {role}. Only an owner or admin can add or change items.
          </p>
        )}

        {adding && (
          <div className="mt-5 rounded-xl border border-border p-4">
            <h3 className="text-sm font-semibold text-foreground-primary mb-3">New item</h3>
            <ProductForm
              initial={null}
              defaultCurrency={businessCurrency}
              submitLabel="Add item"
              saving={saving}
              onSubmit={(draft) => saveProduct(draft, null)}
              onCancel={() => setAdding(false)}
            />
          </div>
        )}
      </Card>

      {products.length === 0 && !adding ? (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
              <Package size={18} className="text-accent-text" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground-primary">
                No products or services yet
              </h3>
              <p className="text-sm text-foreground-secondary mt-1">
                Add the things this business sells. Each item stores its own price and
                currency, and nothing here is sample data.
              </p>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {active.map((product) => (
            <ProductRow
              key={product.id}
              product={product}
              canManage={canManage}
              editing={editingId === product.id}
              saving={saving}
              confirmingArchive={confirmArchiveId === product.id}
              archiving={archivingId === product.id}
              businessCurrency={businessCurrency}
              onEdit={() => {
                setEditingId(product.id);
                setAdding(false);
                setNotice(null);
                setFailure(null);
                setConfirmArchiveId(null);
              }}
              onCancelEdit={() => setEditingId(null)}
              onSubmit={(draft) => saveProduct(draft, product.id)}
              onAskArchive={() => setConfirmArchiveId(product.id)}
              onCancelArchive={() => setConfirmArchiveId(null)}
              onArchive={() => void archiveProduct(product)}
            />
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <Card className="p-6">
          <h3 className="text-sm font-bold text-foreground-primary">Archived</h3>
          <p className="text-xs text-foreground-muted mt-0.5">
            Archived items stay on record but are not part of the active catalogue.
          </p>
          <ul className="mt-3 divide-y divide-border-subtle">
            {archived.map((product) => (
              <li key={product.id} className="py-2.5 flex flex-wrap items-center gap-2">
                <span className="text-sm text-foreground-muted line-through">{product.name}</span>
                <Badge variant="outline">Archived</Badge>
                <span className="text-xs text-foreground-muted ml-auto tabular-nums">
                  {formatMinorUnits(product.priceMinorUnits, product.currency)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* One catalogue row                                                  */
/* ------------------------------------------------------------------ */

function ProductRow({
  product,
  canManage,
  editing,
  saving,
  confirmingArchive,
  archiving,
  businessCurrency,
  onEdit,
  onCancelEdit,
  onSubmit,
  onAskArchive,
  onCancelArchive,
  onArchive,
}: {
  product: BusinessProduct;
  canManage: boolean;
  editing: boolean;
  saving: boolean;
  confirmingArchive: boolean;
  archiving: boolean;
  businessCurrency: string;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSubmit: (draft: Draft) => Promise<SubmitResult>;
  onAskArchive: () => void;
  onCancelArchive: () => void;
  onArchive: () => void;
}) {
  if (editing) {
    return (
      <Card className="p-5">
        <h3 className="text-sm font-semibold text-foreground-primary mb-3">Edit {product.name}</h3>
        <ProductForm
          initial={product}
          defaultCurrency={businessCurrency}
          submitLabel="Save item"
          saving={saving}
          onSubmit={onSubmit}
          onCancel={onCancelEdit}
        />
      </Card>
    );
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
            {product.itemType === "service" ? (
              <Wrench size={17} className="text-accent-text" />
            ) : (
              <Package size={17} className="text-accent-text" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-foreground-primary truncate">{product.name}</p>
              <Badge variant="outline">{typeLabel(product.itemType)}</Badge>
              {product.isAvailable ? (
                <Badge variant="success">Available</Badge>
              ) : (
                <Badge variant="default">Unavailable</Badge>
              )}
            </div>
            <p className="text-xs text-foreground-muted mt-0.5">
              {product.description || "No description."}
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-semibold text-foreground-primary tabular-nums">
            {formatMinorUnits(product.priceMinorUnits, product.currency)}
          </p>
          <p className="text-[11px] text-foreground-muted">per item</p>
        </div>
      </div>

      {canManage && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={onEdit} disabled={archiving}>
            <Pencil size={13} className="mr-1.5" />
            Edit
          </Button>
          {confirmingArchive ? (
            <>
              <span className="text-xs text-foreground-secondary">Archive this item?</span>
              <Button variant="primary" onClick={onArchive} loading={archiving}>
                Yes, archive
              </Button>
              <Button variant="ghost" onClick={onCancelArchive} disabled={archiving}>
                Cancel
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={onAskArchive} disabled={archiving}>
              <Archive size={13} className="mr-1.5" />
              Archive
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
