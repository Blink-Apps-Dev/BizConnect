"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, ShieldCheck, Sparkles } from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { useFinanceAi } from "@/app/context/FinanceAiContext";
import { useWorkspace } from "@/lib/workspace/store";
import { AI_QUESTION_LIMIT, AI_SAMPLE_BUSINESS_ID } from "@/lib/ai/sample";
import { financialAiFacts } from "@/lib/ai/finance";
import type { CompletionDiagnostics } from "@/lib/ai/provider";
import { Button, Card, Pill } from "@/components/ui";
import { FinanceAssistant } from "@/app/components/finance/FinanceAssistant";
import { WorkspaceTabs } from "./WorkspaceTabs";

interface Turn {
  question: string;
  text: string;
  error: boolean;
  model?: string;
  needsOwner?: boolean;
  diagnostics?: CompletionDiagnostics;
}

const QUESTIONS = [
  "What revenue and expenses were recorded?",
  "Which product generated the most recorded revenue?",
  "Is there a previous-period comparison?",
  "What will my profit be next month?",
];

export function FinanceAIView() {
  const { snapshot } = useFinanceAi();
  const { setActiveView } = useApp();
  const { state } = useWorkspace();
  const [draft, setDraft] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [status, setStatus] = useState("Checking server configuration (no inference)…");
  const snapshotBusinessMatches = Boolean(snapshot && snapshot.businessId === state.business.id);
  const sampleBusiness = state.business.id === AI_SAMPLE_BUSINESS_ID;
  const canShare = snapshotBusinessMatches && sampleBusiness;
  const facts = useMemo(() => canShare && snapshot ? financialAiFacts(snapshot.report) : [], [canShare, snapshot]);

  useEffect(() => {
    setTurns([]);
    setDraft("");
    setConsent(false);
  }, [snapshot?.businessId, snapshot?.report]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/ai/status", { cache: "no-store", signal: controller.signal }).then(async response => {
      const value = await response.json() as { configured?: boolean; enabled?: boolean; routing?: { freeOnly?: boolean; routeLimit?: number } };
      if (!controller.signal.aborted) setStatus(!response.ok || value.enabled === false
        ? "Real AI disabled outside the explicit loopback-only local demo."
        : value.configured
          ? `OpenRouter configured · ${value.routing?.freeOnly === false ? "capped paid mode" : "strict free-only mode"} · up to ${value.routing?.routeLimit ?? 4} ordered models.`
          : "Provider unavailable · no valid server key/model configuration. The verified rule-based assistant below still works.");
    }).catch(() => { if (!controller.signal.aborted) setStatus("AI server unavailable. The verified rule-based assistant still works."); });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!snapshot || busy || !consent || !draft.trim() || !canShare) return;
    const question = draft.trim();
    setBusy(true);
    try {
      const response = await fetch("/api/ai/finance", {
        method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ question, businessId: AI_SAMPLE_BUSINESS_ID, consent: true, report: snapshot.report }),
      });
      const value = await response.json();
      setTurns(previous => [...previous.slice(-9), {
        question,
        text: response.ok ? value.text : value.error?.message ?? "No usable answer was returned. No action was performed.",
        error: !response.ok,
        ...(response.ok ? { model: value.model, needsOwner: value.needsOwner === true, diagnostics: value.diagnostics as CompletionDiagnostics | undefined } : {}),
      }]);
    } catch {
      setTurns(previous => [...previous.slice(-9), { question, text: "The AI server could not be reached. No template fallback was used and no action was performed.", error: true }]);
    } finally {
      setBusy(false);
      setConsent(false);
    }
  }

  return (
    <div className="h-[calc(100dvh-3.5rem)] overflow-y-auto bg-canvas pb-24 lg:h-screen lg:pb-8">
      <div className="mx-auto w-full max-w-4xl min-w-0 space-y-4 p-3 sm:p-4">
        <WorkspaceTabs />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-accent-text" />
              <h1 className="text-base font-bold tracking-tight text-foreground-primary">Finance AI</h1>
              <Pill tone="slate">Separate workspace</Pill>
            </div>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-foreground-muted">
              The verified rule-based assistant remains available. Optional real inference only selects
              verbatim facts from the computed report; it cannot calculate, forecast, combine currencies
              or perform actions.
            </p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setActiveView("finance")}>
            <ArrowLeft size={14} className="mr-1" /> Back to Finance
          </Button>
        </div>

        {!snapshot ? (
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-sunken">
                <Sparkles size={17} className="text-foreground-muted" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-foreground-primary">Load a report first</h2>
                <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-foreground-secondary">
                  Open Financial Intelligence and choose a period and source. Finance AI reuses that exact
                  report rather than reading a second ledger or trusting a separately entered total.
                </p>
                <Button className="mt-3" size="sm" type="button" onClick={() => setActiveView("finance")}>
                  Open Financial Intelligence
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <>
            {canShare ? (
            <Card className="p-4 min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-bold text-foreground-primary">
                    Real-model fact selection
                  </h2>
                  <p className="mt-1 text-xs text-foreground-muted">
                    {snapshot.businessName} · {snapshot.report.period.label} ·{" "}
                    {snapshot.report.currencies.join(", ") || "no currency records"}
                  </p>
                </div>
                <Pill tone={snapshot.demonstration ? "amber" : "emerald"}>
                  {snapshot.demonstration ? "Demonstration report" : "Stored report"}
                </Pill>
              </div>
              <p role="status" className="mt-3 rounded-xl border border-warning-border bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning-text">
                {status}
              </p>
              <div className="mt-3 rounded-xl border border-border-subtle bg-surface-sunken p-3">
                <p className="text-xs font-semibold text-foreground-primary">Exact derived facts proposed for sharing</p>
                <p className="mt-1 text-[11px] leading-relaxed text-foreground-muted">
                  No raw transactions, customer identities, notes, lead values or credentials are included.
                  Product/category labels and aggregate money may still be confidential.
                </p>
                <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs leading-relaxed text-foreground-secondary">
                  {facts.map(fact => <li key={fact.id}>{fact.text}</li>)}
                </ul>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {QUESTIONS.map(question => (
                  <button
                    key={question}
                    type="button"
                    disabled={busy}
                    onClick={() => { setDraft(question); setConsent(false); }}
                    className="rounded-lg border border-border bg-surface-sunken px-2.5 py-1.5 text-[11px] font-semibold text-foreground-secondary transition-colors hover:border-border-strong hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 disabled:opacity-50"
                  >
                    {question}
                  </button>
                ))}
              </div>
              {turns.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs leading-relaxed text-foreground-muted">
                  No real-model question has been asked in this report. The rule-based assistant below works
                  without provider configuration.
                </p>
              ) : (
                <ol className="mt-3 space-y-2" role="log" aria-label="Finance AI responses">
                  {turns.map((turn, index) => (
                    <li key={index} className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken p-3">
                      <p className="text-xs font-semibold text-foreground-primary">{turn.question}</p>
                      <p className="mt-1 text-[11px] font-semibold text-success-text">
                        {turn.error ? "Request not completed" : `OpenRouter · ${turn.model} · verbatim report facts`}
                      </p>
                      <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground-secondary" role={turn.error ? "alert" : undefined}>
                        {turn.text}
                      </p>
                      {turn.diagnostics && (
                        <p className="mt-2 break-words text-[10px] leading-relaxed text-foreground-muted">
                          Route: {turn.diagnostics.attemptedModels.join(" → ")} ·{" "}
                          {turn.diagnostics.usedFallback ? "fallback responded" : "primary responded"} ·{" "}
                          {turn.diagnostics.freeOnly ? "free-only" : "capped paid mode"} · catalogue{" "}
                          {turn.diagnostics.catalogueStatus}
                        </p>
                      )}
                      {turn.needsOwner && (
                        <p className="mt-2 text-[11px] font-semibold text-warning-text">
                          Owner review needed · not automatically notified
                        </p>
                      )}
                      {!turn.error && (
                        <p className="mt-1.5 text-[11px] text-foreground-muted">
                          No action performed and no figure calculated by the model.
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              <form onSubmit={submit} className="mt-4 space-y-3 border-t border-border-subtle pt-3">
                <label htmlFor="finance-ai-question" className="block text-xs font-semibold text-foreground-primary">
                  Ask about this computed report
                </label>
                <textarea
                  id="finance-ai-question"
                  value={draft}
                  maxLength={AI_QUESTION_LIMIT}
                  disabled={busy}
                  onChange={event => { setDraft(event.target.value); setConsent(false); }}
                  rows={3}
                  placeholder="Which recorded product earned the most in this period?"
                  className="w-full resize-none rounded-xl border border-border bg-surface-sunken px-3 py-2.5 text-sm leading-relaxed text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent disabled:opacity-50"
                />
                <p className="text-[11px] leading-relaxed text-foreground-muted">
                  {draft.length}/{AI_QUESTION_LIMIT}. Do not enter customer identities, raw transactions,
                  passwords or API keys. Chat history is not saved or sent.
                </p>
                <label className="flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-sunken p-3 text-[11px] leading-relaxed text-foreground-secondary">
                  <input
                    type="checkbox"
                    checked={consent}
                    disabled={busy}
                    onChange={event => setConsent(event.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                  />
                  I approve sending this question and the exact derived aggregate facts previewed above to
                  OpenRouter and its model provider. No raw ledger rows or workspace records are shared.
                </label>
                <Button type="submit" size="sm" disabled={busy || !draft.trim() || !consent || !canShare}>
                  {busy ? "Waiting for provider…" : "Ask Finance AI"}
                </Button>
              </form>
            </Card>
            ) : (
              <Card className="p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-warning-border bg-warning-soft">
                    <ShieldCheck size={17} className="text-warning-text" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-bold text-foreground-primary">
                      This report is not available for the active business
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-foreground-secondary">
                      External fact preview and Finance AI submission are disabled because the loaded report
                      does not belong to the active business, or external inference is limited to the seeded
                      local sample.
                    </p>
                    <Button className="mt-3" size="sm" type="button" onClick={() => setActiveView("finance")}>
                      Return to Financial Intelligence
                    </Button>
                  </div>
                </div>
              </Card>
            )}
            {snapshotBusinessMatches && <>
              <div className="flex min-w-0 items-center gap-2 pt-1">
                <ShieldCheck size={17} className="shrink-0 text-success-text" />
                <h2 className="font-display text-sm font-bold text-foreground-primary">
                  Verified rule-based assistant
                </h2>
                <p className="ml-auto text-[10px] text-foreground-muted">No provider request</p>
              </div>
              <FinanceAssistant
                businessId={snapshot.businessId}
                report={snapshot.report}
                demonstration={snapshot.demonstration}
                context={{
                  businessId: snapshot.businessId,
                  businessName: snapshot.businessName,
                  periodLabel: snapshot.report.period.label,
                  source: snapshot.demonstration ? "demo" : "stored",
                }}
              />
            </>}
          </>
        )}
      </div>
    </div>
  );
}
