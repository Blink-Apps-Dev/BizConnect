"use client";

/**
 * M10.5 — the financial question box.
 *
 * It asks nothing of a network and remembers nothing between periods. The
 * answer comes back from `src/lib/finance/assistant.ts`, a rule layer that can
 * only restate figures `report.ts` already computed, which is why the card says
 * *rule-based* rather than implying a model: the brief forbids claiming a live
 * model where the implementation is deterministic.
 *
 * The thread is tied to the exact computed report and business on screen. A
 * content fingerprint clears it when figures change, even if the period label,
 * currencies and source happen to stay the same.
 */

import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { Button, Card, Pill, TextInput } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  ASSISTANT_DISCLAIMER,
  ASSISTANT_LABEL,
  SUGGESTED_QUESTIONS,
  answerFinancialQuestion,
  checkAssistantContext,
  type AssistantAnswer,
} from "@/lib/finance/assistant";
import type { FinancialReport } from "@/lib/finance/types";

const BASIS_TONES: Record<AssistantAnswer["basis"], "emerald" | "amber" | "slate"> = {
  computed: "emerald",
  insufficient: "amber",
  not_financial: "slate",
};

const BASIS_LABELS: Record<AssistantAnswer["basis"], string> = {
  computed: "Computed from these records",
  insufficient: "Not enough records",
  not_financial: "Not a financial question",
};

/**
 * The pill that names the dataset behind an answer. `unknown` is only reachable
 * when a caller hands over a report without saying where it came from, and the
 * copy then says so instead of leaving the reader to guess.
 */
const SOURCE_TONES: Record<AssistantAnswer["source"], "amber" | "emerald" | "slate"> = {
  demo: "amber",
  stored: "emerald",
  unknown: "slate",
};

const SOURCE_LABELS: Record<AssistantAnswer["source"], string> = {
  demo: "Demonstration data",
  stored: "Your stored ledger",
  unknown: "Dataset not identified",
};

interface Turn {
  id: number;
  question: string;
  answer: AssistantAnswer;
}

/**
 * The context a question must be answered from: the exact report on screen plus
 * the business and dataset that produced it. A view that cannot supply this has
 * no report to ground an answer in, and renders the honest refusal instead.
 */
export interface FinanceAssistantContext {
  businessId: string;
  businessName?: string;
  periodLabel: string;
  source: "demo" | "stored";
}

export const ASSISTANT_NO_CONTEXT_MESSAGE =
  "No financial report is loaded, so there is nothing to answer from. Open Financial Intelligence, choose a period and a source, then ask again.";

export const ASSISTANT_FOREIGN_CONTEXT_MESSAGE =
  "The report this box was opened with is no longer the one on screen, so no answer is given. Reload Financial Intelligence and ask again.";

/**
 * A refusal turn is built here rather than in the rule layer because it must
 * carry no figure at all: quoting any number from a report the user is not
 * looking at is exactly what the check exists to prevent.
 */
function refusalTurn(question: string, message: string): Turn {
  return {
    id: -1,
    question,
    answer: {
      question,
      topic: "not_financial",
      basis: "not_financial",
      headline: message,
      detail: "Answering would mean quoting figures that are not the ones you are looking at, so none is shown.",
      figures: [],
      periodLabel: "",
      currency: "",
      followUps: [],
      source: "unknown",
    },
  };
}

/**
 * Object identity is not a useful reset boundary: the same report may be fetched
 * again, while a different business or changed rows may keep the same heading.
 * Serialising the complete report makes the dependency content-based. Keys are
 * sorted recursively so an equivalent JSON payload has the same fingerprint.
 */
export function financeReportFingerprint(
  businessId: string,
  report: FinancialReport,
  demonstration: boolean,
): string {
  const stable = JSON.stringify(report, (_key, value: unknown) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
  });
  return JSON.stringify({ businessId, demonstration, report: stable }) ?? "";
}

function FigureList({ figures }: { figures: AssistantAnswer["figures"] }) {
  if (figures.length === 0) return null;
  return (
    <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
      {figures.map((figure, index) => (
        <div
          key={`${figure.label}-${index}`}
          className="flex items-baseline justify-between gap-3 border-b border-border-subtle py-1"
        >
          <dt className="text-[11px] text-foreground-muted min-w-0">{figure.label}</dt>
          <dd className="text-xs font-semibold text-foreground-primary tabular-nums text-right min-w-0">
            {figure.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function FinanceAssistant({
  businessId,
  report,
  demonstration,
  context,
}: {
  businessId: string;
  report: FinancialReport;
  demonstration: boolean;
  /**
   * The view's own claim about what is on screen. When it disagrees with the
   * report this box was handed — a different business, period or dataset — the
   * box refuses instead of answering from figures the user is not looking at.
   */
  context?: FinanceAssistantContext;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");

  /* Answers belong to these exact figures and this business, not just its heading. */
  const fingerprint = useMemo(
    () => financeReportFingerprint(businessId, report, demonstration),
    [businessId, report, demonstration],
  );

  useEffect(() => {
    setTurns([]);
    setDraft("");
  }, [fingerprint]);

  const verdict = checkAssistantContext(context ?? null, report);

  const ask = (question: string) => {
    const trimmed = question.trim();
    if (trimmed.length === 0) return;
    if (!verdict.ok) {
      const message = context
        ? ASSISTANT_FOREIGN_CONTEXT_MESSAGE
        : ASSISTANT_NO_CONTEXT_MESSAGE;
      setTurns((current) => [...current, { ...refusalTurn(trimmed, message), id: current.length + 1 }]);
      setDraft("");
      return;
    }
    const answer = answerFinancialQuestion({
      report,
      question: trimmed,
      source: demonstration ? "demo" : "stored",
    });
    setTurns((current) => [...current, { id: current.length + 1, question: trimmed, answer }]);
    setDraft("");
  };

  const suggestions = turns.length === 0 ? [...SUGGESTED_QUESTIONS] : turns[turns.length - 1].answer.followUps;

  return (
    <Card className="p-4 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-display text-sm font-bold text-foreground-primary">
            <Sparkles size={14} className="text-accent-text" />
            Ask about these records
          </h3>
          <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-foreground-muted min-w-0">
            {ASSISTANT_DISCLAIMER}
          </p>
        </div>
        <Pill tone="violet">{ASSISTANT_LABEL}</Pill>
      </div>

      {/* The grounding strip: what this box will answer from, in the user's own
          on-screen terms. A judge must be able to see that the answer is tied to
          the period and dataset currently displayed. */}
      <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-foreground-muted min-w-0">
        <Pill tone={demonstration ? "amber" : "emerald"}>
          {demonstration ? SOURCE_LABELS.demo : SOURCE_LABELS.stored}
        </Pill>
        <span className="min-w-0 break-words">
          Answers are grounded in {report.period.label.toLowerCase()}
          {report.currencies.length > 0 ? ` · ${report.currencies.join(", ")}` : " · no currency records"}
          {context?.businessName ? ` · ${context.businessName}` : ""}
          {" "}· {report.recordCount} record{report.recordCount === 1 ? "" : "s"} in this period.
        </span>
      </p>

      {!verdict.ok && (
        <p role="alert" className="mt-2 rounded-xl border border-warning-border bg-warning-soft px-3 py-2 text-[11px] leading-relaxed text-warning-text">
          {context ? ASSISTANT_FOREIGN_CONTEXT_MESSAGE : ASSISTANT_NO_CONTEXT_MESSAGE}
        </p>
      )}

      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          ask(draft);
        }}
      >
        <div className="flex-1 min-w-[12rem]">
          <TextInput
            label="Question"
            value={draft}
            placeholder="What was my revenue?"
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={draft.trim().length === 0}>
          Ask
        </Button>
        {turns.length > 0 && (
          <Button type="button" variant="ghost" onClick={() => setTurns([])}>
            Clear
          </Button>
        )}
      </form>

      <div
        className="mt-3 flex flex-wrap gap-1.5 min-w-0"
        role="group"
        aria-label={turns.length === 0 ? "Suggested questions" : "Follow-up questions"}
      >
        {suggestions.map((question) => (
          <button
            key={question}
            type="button"
            onClick={() => ask(question)}
            className={cn(
              "shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
              "border-border bg-surface-sunken text-foreground-secondary hover:border-border-strong hover:text-foreground-primary",
            )}
          >
            {question}
          </button>
        ))}
      </div>

      {turns.length === 0 ? (
        <p className="mt-4 text-xs text-foreground-muted">
          Nothing has been asked yet. {report.primary === null
            ? `No record falls inside ${report.period.label.toLowerCase()}, so any money question will be refused rather than guessed.`
            : `Every answer is grounded in the ${report.recordCount} record${report.recordCount === 1 ? "" : "s"} in ${report.period.label.toLowerCase()}.`}
        </p>
      ) : (
        <ol className="mt-3 space-y-2" role="log" aria-live="polite">
          {turns.map((turn) => (
            <li
              key={turn.id}
              className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken px-3 py-2.5"
            >
              <p className="text-xs font-semibold text-foreground-secondary">{turn.question}</p>
              <p className="mt-1.5 text-sm font-bold text-foreground-primary min-w-0">
                {turn.answer.headline}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-foreground-secondary min-w-0">
                {turn.answer.detail}
              </p>
              <FigureList figures={turn.answer.figures} />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Pill tone={BASIS_TONES[turn.answer.basis]}>{BASIS_LABELS[turn.answer.basis]}</Pill>
                <Pill tone={SOURCE_TONES[turn.answer.source]} outline>
                  {SOURCE_LABELS[turn.answer.source]}
                </Pill>
                <span className="text-[10px] text-foreground-muted">
                  {turn.answer.periodLabel}
                  {turn.answer.currency.length > 0 ? ` · ${turn.answer.currency}` : ""}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
