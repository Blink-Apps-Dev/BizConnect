"use client";

/**
 * M10.5 — recording one sale or one expense.
 *
 * The form collects money as text (`1250.50`) and hands it to
 * `validateRecordInput`, the same validator the server runs. A decimal that
 * would have to be rounded is refused here with the server's own words rather
 * than silently rewritten, and an unusable value never reaches a total.
 *
 * Two things the form will not do:
 *  - offer a lead that already has a recorded sale (the picker comes from
 *    `openLeadOptions`, and the database has a unique index behind it);
 *  - let a category onto a sale or a product onto an expense, because the table
 *    has check constraints that say the same thing.
 */

import { useMemo, useState, type FormEvent } from "react";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  FINANCIAL_KINDS,
  FINANCIAL_KIND_LABELS,
  type ExpenseCategory,
  type FinancialKind,
} from "@/lib/finance/types";
import {
  FINANCIAL_CURRENCIES,
  validateRecordInput,
  type FinancialFieldError,
} from "@/lib/finance/validation";
import type { FinanceLeadRef, FinanceProductOption } from "@/lib/finance/service";
import { Button, Card, Select, TextArea, TextInput } from "@/components/ui";
import { cn } from "@/lib/utils";

/** Exactly what the POST body carries; `amount` stays a decimal string. */
export interface RecordBody {
  kind: FinancialKind;
  amount: string;
  currency: string;
  occurredOn: string;
  title: string;
  productId: string | null;
  leadId: string | null;
  category: ExpenseCategory | null;
  note: string | null;
}

export interface RecordFormResult {
  ok: boolean;
  message: string;
  fields?: FinancialFieldError[];
}

const NONE = "__none__";

export function RecordForm({
  today,
  products,
  openLeads,
  demonstration,
  onRecord,
}: {
  today: string;
  products: readonly FinanceProductOption[];
  openLeads: readonly FinanceLeadRef[];
  /** Demo mode files a labelled row; stored mode POSTs to the ledger. */
  demonstration: boolean;
  onRecord: (body: RecordBody) => Promise<RecordFormResult>;
}) {
  const [kind, setKind] = useState<FinancialKind>("sale");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [occurredOn, setOccurredOn] = useState(today);
  const [title, setTitle] = useState("");
  const [productId, setProductId] = useState(NONE);
  const [leadId, setLeadId] = useState(NONE);
  const [category, setCategory] = useState<ExpenseCategory | "">(EXPENSE_CATEGORIES[5]);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<FinancialFieldError[]>([]);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const errorFor = useMemo(() => {
    const map = new Map<string, string>();
    for (const error of errors) if (!map.has(error.field)) map.set(error.field, error.message);
    return map;
  }, [errors]);

  const isSale = kind === "sale";

  function body(): RecordBody {
    return {
      kind,
      amount: amount.trim(),
      currency,
      occurredOn,
      title: title.trim(),
      productId: isSale && productId !== NONE ? productId : null,
      leadId: isSale && leadId !== NONE ? leadId : null,
      category: isSale ? null : category === "" ? null : category,
      note: note.trim().length > 0 ? note.trim() : null,
    };
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);

    const check = validateRecordInput(body(), { today });
    if (!check.ok) {
      setErrors(check.errors);
      setFeedback({ tone: "bad", text: check.message });
      return;
    }

    setErrors([]);
    setBusy(true);
    try {
      const result = await onRecord(body());
      setFeedback({ tone: result.ok ? "ok" : "bad", text: result.message });
      if (result.ok) {
        setAmount("");
        setTitle("");
        setNote("");
        setLeadId(NONE);
      } else {
        setErrors(result.fields ?? []);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-4 min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-bold text-foreground-primary">Record a transaction</h3>
        <span className="text-[11px] text-foreground-muted">
          {demonstration
            ? "demonstration row — labelled, stored in this browser only, never presented as real income"
            : "written to your business's own ledger, and only an owner, admin or agent can write it"}
        </span>
      </div>

      <div
        className="mt-3 flex gap-1.5"
        role="group"
        aria-label="What kind of record is this"
      >
        {FINANCIAL_KINDS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={kind === option}
            onClick={() => setKind(option)}
            className={cn(
              "shrink-0 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
              kind === option
                ? "border-accent bg-accent text-white"
                : "border-border bg-surface-sunken text-foreground-secondary hover:border-border-strong hover:text-foreground-primary",
            )}
          >
            {FINANCIAL_KIND_LABELS[option]}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="mt-3 space-y-3 min-w-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
          <TextInput
            label={isSale ? "Amount received" : "Amount spent"}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
            placeholder="1250.50"
            error={errorFor.get("amount")}
          />
          <Select
            label="Currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            options={FINANCIAL_CURRENCIES.map((code) => ({ value: code, label: code }))}
          />
          <TextInput
            label="Day it happened"
            type="date"
            value={occurredOn}
            max={today}
            onChange={(event) => setOccurredOn(event.target.value)}
            error={errorFor.get("occurredOn")}
          />
          <TextInput
            label="Description"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={isSale ? "Festival order · 50 totes" : "Studio rent instalment"}
            maxLength={120}
            error={errorFor.get("title")}
          />
        </div>

        {isSale ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <Select
              label="Catalogue item (optional)"
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
              options={[
                { value: NONE, label: "Not tied to an item" },
                ...products.map((product) => ({ value: product.id, label: product.name })),
              ]}
            />
            <Select
              label="Converted lead this sale closes (optional)"
              value={leadId}
              onChange={(event) => setLeadId(event.target.value)}
              options={[
                { value: NONE, label: "Not filed against a lead" },
                ...openLeads.map((lead) => ({
                  value: lead.id,
                  label: `Lead ${lead.id.slice(0, 8)} · ${lead.status}`,
                })),
              ]}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <Select
              label="Category"
              value={category}
              onChange={(event) => setCategory(event.target.value as ExpenseCategory | "")}
              options={[
                ...EXPENSE_CATEGORIES.map((option) => ({
                  value: option,
                  label: EXPENSE_CATEGORY_LABELS[option],
                })),
                { value: "", label: "Uncategorised" },
              ]}
            />
            <p className="text-[11px] text-foreground-muted self-end pb-1">
              Categories are a fixed list, so “expenses by category” groups the same words
              together instead of charting every spelling.
            </p>
          </div>
        )}

        <TextArea
          label="Note (optional)"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={2}
          maxLength={500}
          placeholder="Anything a future reader of this figure should know."
        />

        {errorFor.get("note") && (
          <p className="text-xs text-danger-text">{errorFor.get("note")}</p>
        )}

        {feedback && (
          <p
            role="status"
            className={cn(
              "text-xs leading-snug",
              feedback.tone === "ok" ? "text-success-text" : "text-danger-text",
            )}
          >
            {feedback.text}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? "Recording…" : isSale ? "Record sale" : "Record expense"}
          </Button>
          <span className="text-[11px] text-foreground-muted">
            {demonstration
              ? "Nothing is sent anywhere; this only changes what the demonstration report shows."
              : "One sale per lead, and a date cannot be in the future."}
          </span>
        </div>
      </form>
    </Card>
  );
}
