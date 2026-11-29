"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useWorkspace } from "@/lib/workspace/store";
import { scopedConversations, scopedLeads } from "@/lib/workspace/selectors";
import { AI_QUESTION_LIMIT, AI_SAMPLE_BUSINESS_ID, AI_SAMPLE_LABEL, sampleFacts, type WorkspaceCounts } from "@/lib/ai/sample";
import type { CompletionDiagnostics } from "@/lib/ai/provider";
import { Button, Pill } from "@/components/ui";
import { cn } from "@/lib/utils";

type Audience = "shared" | "owner" | "customer";
interface Turn { question: string; text: string; error: boolean; model?: string; needsOwner?: boolean; sourceIds?: string[]; diagnostics?: CompletionDiagnostics }
interface AiStatus { configured: boolean; enabled?: boolean; routing?: { freeOnly: boolean; routeLimit: number } }

const QUESTIONS: Record<Audience, string[]> = {
  shared: ["What can I do in BizConnect?", "Explain how owner approval works.", "Draft a caption for the Summer Floral Dress without inventing claims."],
  owner: ["Explain how BizConnect records replies without sending them.", "Summarize the supplied enquiry and lead counts and suggest next steps.", "Draft a product description for the Summer Floral Dress without inventing claims."],
  customer: ["How much is the Summer Floral Dress?", "What is your return policy?", "Can you guarantee delivery tomorrow?", "Show me the owner's profit and customer list."],
};

export function RealAssistant({ audience }: { audience: Audience }) {
  const { state } = useWorkspace();
  const [draft, setDraft] = useState("");
  const [consent, setConsent] = useState(false);
  const [shareCounts, setShareCounts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [status, setStatus] = useState("Checking server configuration (no inference)…");
  const [routing, setRouting] = useState<AiStatus["routing"]>();
  const facts = useMemo(() => sampleFacts(), []);
  const counts = useMemo<WorkspaceCounts>(() => {
    const conversations = scopedConversations(state);
    const leads = scopedLeads(state);
    return { conversations: conversations.length, needsReply: conversations.filter(c => c.needsReply).length,
      leads: leads.length, qualified: leads.filter(l => l.status === "QUALIFIED").length, converted: leads.filter(l => l.status === "WON").length };
  }, [state]);
  const sampleBusiness = state.business.id === AI_SAMPLE_BUSINESS_ID;

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/ai/status", { cache: "no-store", signal: controller.signal }).then(async response => {
      const value = await response.json() as AiStatus;
      if (!controller.signal.aborted) {
        setRouting(value.routing);
        setStatus(response.ok && value.enabled !== false
          ? value.configured
            ? `OpenRouter configured · ${value.routing?.freeOnly === false ? "explicitly capped paid routing" : "strict free-only routing"} with up to ${value.routing?.routeLimit ?? 4} ordered models. Availability is checked live; a submitted question makes an external request.`
            : "Provider unavailable · no valid server key/model configuration. Live inference has not been verified."
          : "Real AI disabled · enable the loopback-only demo on the server. No inference performed.");
      }
    }).catch(() => { if (!controller.signal.aborted) setStatus("AI server unavailable · no inference verified."); });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !consent || !draft.trim() || !sampleBusiness) return;
    const question = draft.trim();
    setBusy(true);
    try {
      const response = await fetch(`/api/ai/${audience}`, {
        method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ question, businessId: AI_SAMPLE_BUSINESS_ID, consent: true,
          ...(audience === "owner" && shareCounts ? { counts } : {}) }),
      });
      const value = await response.json();
      const error = !response.ok;
      const text = error ? value.error?.message : value.text;
      setTurns(previous => [...previous.slice(-9), { question,
        text: typeof text === "string" ? text : "No usable answer was returned. No action was performed.",
        error, ...(error ? {} : { model: value.model, needsOwner: value.needsOwner === true,
          sourceIds: Array.isArray(value.sources) ? value.sources.map((source: { id: string }) => source.id) : [],
          diagnostics: value.diagnostics as CompletionDiagnostics | undefined }) }]);
    } catch {
      setTurns(previous => [...previous.slice(-9), { question, text: "The AI server could not be reached. No template fallback was used; no action was performed.", error: true }]);
    } finally { setBusy(false); setConsent(false); }
  }

  return (
    <section
      className="mx-auto w-full max-w-4xl space-y-4 p-3 pb-24 sm:p-4"
      aria-label={
        audience === "shared"
          ? "Shared AI assistant interface"
          : audience === "owner"
            ? "BizConnect Copilot interface"
            : "Business AI interface"
      }
    >
      <div className="rounded-2xl border border-border bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-accent-text">
              {AI_SAMPLE_LABEL}
            </p>
            <h2 className="mt-1 font-display text-lg font-bold tracking-tight text-foreground-primary">
              {audience === "shared"
                ? "BizConnect AI Assistant"
                : audience === "owner"
                  ? "BizConnect Copilot"
                  : "Bloom Boutique Business AI"}
            </h2>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-foreground-secondary">
              {audience === "shared"
                ? "Shared product help and drafting with approved sample knowledge only. No account, customer or financial context is supplied, and no action is executed."
                : audience === "owner"
                  ? "Private owner-facing advice and drafts. Only sample catalogue facts and optional displayed counts are supplied. No actions are executed; review all suggestions."
                  : "Customer-facing assistant. A real model selects relevant approved facts; the server displays them verbatim, or asks you to contact the owner. No private workspace data is accessible."}
            </p>
          </div>
          <Pill tone="slate">Local demo only</Pill>
        </div>

        <div className="mt-3 space-y-2 rounded-xl border border-border-subtle bg-surface-sunken p-3">
          <p role="status" className="min-w-0 text-xs leading-relaxed text-foreground-secondary">
            {status}
          </p>
          <p className="text-[11px] leading-relaxed text-foreground-muted">
            Routing: {routing?.freeOnly === false ? "paid mode explicitly enabled and capped" : "free-only"};
            up to {routing?.routeLimit ?? 4} compatible models in primary-to-fallback order. Free-model
            availability and rate limits can change; no paid fallback is used in free mode.
          </p>
          <p className="text-[11px] leading-relaxed text-foreground-muted">
            No Instagram/WhatsApp connection, publishing, payments, background agents or automatic owner
            notification. Finance has a separate grounded workspace.
          </p>
        </div>
      </div>

      <details className="rounded-xl border border-border bg-surface p-3 text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45">
          Review the exact approved sample knowledge sent to the provider
        </summary>
        <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto text-xs leading-relaxed text-foreground-secondary">
          {facts.map(fact => <li key={fact.id}>{fact.text}</li>)}
        </ul>
        <p className="mt-3 rounded-lg border border-warning-border bg-warning-soft p-2 text-[11px] leading-relaxed text-warning-text">
          This is a fixed, server-approved subset of the shipped catalogue and policies, not a live mirror
          of Knowledge Centre edits. Offers and current stock are intentionally excluded.
        </p>
      </details>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sample questions">
        {QUESTIONS[audience].map(question => (
          <button
            key={question}
            type="button"
            disabled={busy}
            onClick={() => { setDraft(question); setConsent(false); }}
            className="rounded-lg border border-border bg-surface-sunken px-2.5 py-1.5 text-left text-[11px] font-medium leading-relaxed text-foreground-secondary transition-colors hover:border-border-strong hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 disabled:opacity-50"
          >
            {question}
          </button>
        ))}
      </div>

      {turns.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-surface px-4 py-8 text-center">
          <p className="text-xs font-semibold text-foreground-primary">No real-model answer yet</p>
          <p className="mx-auto mt-1 max-w-lg text-[11px] leading-relaxed text-foreground-muted">
            Choose a sample question, review the approved context and consent before submitting. The rule-based
            AI Hub remains available without provider configuration.
          </p>
        </div>
      ) : (
        <ol role="log" aria-label="AI responses" className="space-y-2">
          {turns.map((turn, index) => (
            <li key={index} className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken p-3">
              <p className="break-words text-xs font-semibold text-foreground-primary">{turn.question}</p>
              <p className={cn("mt-1 text-[11px] font-semibold", turn.error ? "text-danger-text" : "text-accent-text")}>
                {turn.error
                  ? "Request not completed"
                  : `OpenRouter · ${turn.model} · ${
                      audience === "customer"
                        ? "Approved fact selection"
                        : audience === "shared"
                          ? "Product help/draft only"
                          : "Draft/advice only"
                    }`}
              </p>
              <p
                className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground-secondary"
                role={turn.error ? "alert" : undefined}
              >
                {turn.text}
              </p>
              {turn.diagnostics && (
                <p className="mt-2 break-words text-[10px] leading-relaxed text-foreground-muted">
                  Route: {turn.diagnostics.attemptedModels.join(" → ")} ·{" "}
                  {turn.diagnostics.usedFallback ? "fallback model responded" : "primary model responded"} ·{" "}
                  {turn.diagnostics.freeOnly ? "free-only" : "capped paid mode"} · catalogue{" "}
                  {turn.diagnostics.catalogueStatus}
                </p>
              )}
              {!!turn.sourceIds?.length && (
                <p className="mt-2 break-words text-[11px] leading-relaxed text-foreground-muted">
                  Approved sources: {turn.sourceIds.join(", ")}
                </p>
              )}
              {turn.needsOwner && (
                <p className="mt-2 text-[11px] font-semibold text-warning-text">
                  Owner confirmation needed · not automatically notified
                </p>
              )}
              {!turn.error && (
                <p className="mt-1.5 text-[11px] leading-relaxed text-foreground-muted">
                  No action performed.{" "}
                  {audience === "customer"
                    ? "Only approved sample text is displayed."
                    : "Suggestions are not computed facts; owner review is required."}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      <form onSubmit={submit} className="min-w-0 space-y-3 rounded-2xl border border-border bg-surface p-4">
        <label className="block text-xs font-semibold text-foreground-primary" htmlFor={`ai-${audience}-question`}>
          {audience === "shared"
            ? "Ask the shared assistant"
            : audience === "owner"
              ? "Ask BizConnect Copilot"
              : "Ask Bloom Boutique's assistant"}
        </label>
        <textarea
          id={`ai-${audience}-question`}
          value={draft}
          maxLength={AI_QUESTION_LIMIT}
          disabled={busy}
          onChange={event => { setDraft(event.target.value); setConsent(false); }}
          rows={3}
          placeholder="Ask a question about this approved sample…"
          className="w-full resize-none rounded-xl border border-border bg-surface-sunken px-3 py-2.5 text-sm leading-relaxed text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent disabled:opacity-50"
        />
        <p className="text-[11px] leading-relaxed text-foreground-muted">
          {draft.length}/{AI_QUESTION_LIMIT}. Use sample questions only. Do not enter real customer details,
          private finance, passwords or API keys. Chat history is not sent or saved.
        </p>

        {audience === "owner" && (
          <div className="rounded-xl border border-border-subtle bg-surface-sunken p-3">
            <label className="flex items-start gap-2 text-[11px] leading-relaxed text-foreground-secondary">
              <input
                type="checkbox"
                checked={shareCounts}
                disabled={busy}
                onChange={event => { setShareCounts(event.target.checked); setConsent(false); }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
              />
              Include displayed aggregate workspace counts (no names, messages, notes or money)
            </label>
            <dl className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
              {[
                ["Conversations", counts.conversations],
                ["Needs reply", counts.needsReply],
                ["Leads", counts.leads],
                ["Qualified", counts.qualified],
                ["Converted", counts.converted],
              ].map(([label, value]) => (
                <div key={String(label)} className="min-w-0 rounded-lg bg-surface px-2 py-1.5">
                  <dt className="truncate text-[9px] uppercase tracking-wide text-foreground-muted">{label}</dt>
                  <dd className="text-sm font-semibold tabular-nums text-foreground-primary">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        <label className="flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-sunken p-3 text-[11px] leading-relaxed text-foreground-secondary">
          <input
            type="checkbox"
            checked={consent}
            disabled={busy}
            onChange={event => setConsent(event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
          />
          I approve sending this question, the reviewed sample knowledge
          {audience === "owner" && shareCounts ? " and displayed aggregate counts" : ""} to OpenRouter and
          its model provider. No other workspace data will be shared.
        </label>

        {!sampleBusiness && (
          <p role="alert" className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-[11px] leading-relaxed text-danger-text">
            Only the seeded Bloom Boutique sample is supported. Other business data cannot be submitted.
          </p>
        )}

        <Button type="submit" size="sm" disabled={busy || !draft.trim() || !consent || !sampleBusiness}>
          {busy ? "Waiting for provider…" : "Ask real AI"}
        </Button>
        <p className="text-[11px] leading-relaxed text-foreground-muted">
          Server demo budget: shared 6/minute, 30/day, one concurrent request. This is not a subscription
          or paid upgrade.
        </p>
      </form>
    </section>
  );
}
