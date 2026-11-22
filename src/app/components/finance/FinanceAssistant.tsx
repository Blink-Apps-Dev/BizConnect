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
 * The thread is tied to the period on screen. Changing the period, the currency
 * preference or the record source clears it, because an answer grounded in last
 * quarter's rows must not stay on screen under this quarter's heading.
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

interface Turn {
  id: number;
  question: string;
  answer: AssistantAnswer;
}

function FigureList({ figures }: { figures: AssistantAnswer["figures"] }) {
  if (figures.length === 0) return null;
  return (
    <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
      {figures.map((figure, index) => (
        <div
          key={`${figure.label}-${index}`}
          className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-1"
        >
          <dt className="text-[11px] text-slate-500 min-w-0">{figure.label}</dt>
          <dd className="text-xs font-semibold text-[#0F172A] tabular-nums text-right min-w-0">
            {figure.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function FinanceAssistant({
  report,
  demonstration,
}: {
  report: FinancialReport;
  demonstration: boolean;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");

  /* answers belong to the figures on screen, so a new window resets the chat */
  const context = useMemo(
    () => `${report.period.label}|${report.currencies.join(",")}|${demonstration ? "demo" : "stored"}`,
    [report.period.label, report.currencies, demonstration],
  );

  useEffect(() => {
    setTurns([]);
    setDraft("");
  }, [context]);

  const ask = (question: string) => {
    const trimmed = question.trim();
    if (trimmed.length === 0) return;
    const answer = answerFinancialQuestion({ report, question: trimmed });
    setTurns((current) => [...current, { id: current.length + 1, question: trimmed, answer }]);
    setDraft("");
  };

  const suggestions = turns.length === 0 ? [...SUGGESTED_QUESTIONS] : turns[turns.length - 1].answer.followUps;

  return (
    <Card className="p-5 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif] flex items-center gap-2">
            <Sparkles size={14} className="text-[#4F46E5]" />
            Ask about these records
          </h3>
          <p className="text-[11px] text-slate-500 mt-1 min-w-0">{ASSISTANT_DISCLAIMER}</p>
        </div>
        <Pill tone="violet">{ASSISTANT_LABEL}</Pill>
      </div>

      <form
        className="mt-4 flex flex-wrap items-end gap-2"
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
              "rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition-colors",
              "border-[#E2E8F0] bg-white text-slate-600 hover:border-[#CBD5E1] hover:bg-slate-50",
            )}
          >
            {question}
          </button>
        ))}
      </div>

      {turns.length === 0 ? (
        <p className="mt-4 text-xs text-slate-500">
          Nothing has been asked yet. {report.primary === null
            ? `No record falls inside ${report.period.label.toLowerCase()}, so any money question will be refused rather than guessed.`
            : `Every answer is grounded in the ${report.recordCount} record${report.recordCount === 1 ? "" : "s"} in ${report.period.label.toLowerCase()}.`}
        </p>
      ) : (
        <ol className="mt-4 space-y-3" role="log" aria-live="polite">
          {turns.map((turn) => (
            <li
              key={turn.id}
              className="rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-3 min-w-0"
            >
              <p className="text-xs font-semibold text-slate-600">{turn.question}</p>
              <p className="mt-1.5 text-sm font-bold text-[#0F172A] min-w-0">
                {turn.answer.headline}
              </p>
              <p className="mt-1 text-xs text-slate-600 min-w-0">{turn.answer.detail}</p>
              <FigureList figures={turn.answer.figures} />
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Pill tone={BASIS_TONES[turn.answer.basis]}>{BASIS_LABELS[turn.answer.basis]}</Pill>
                <span className="text-[10px] text-slate-500">
                  {turn.answer.periodLabel}
                  {turn.answer.currency.length > 0 ? ` · ${turn.answer.currency}` : ""}
                  {demonstration ? " · demonstration data" : ""}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
