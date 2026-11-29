"use client";

import { useMemo } from "react";
import {
  ArrowRight,
  BarChart3,
  BriefcaseBusiness,
  CheckCircle2,
  Inbox,
  MessageSquareText,
  Radar,
  ShieldCheck,
  Target,
} from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { useFinanceAi } from "@/app/context/FinanceAiContext";
import { useWorkspace } from "@/lib/workspace/store";
import {
  deriveBizConnectPulse,
  type PulseFinanceAvailability,
  type PulsePriority,
} from "@/lib/workspace/pulse";
import { Badge, Button, Card, Pill } from "@/components/ui";
import { cn } from "@/lib/utils";

const PRIORITY_ICONS = {
  enquiries: MessageSquareText,
  leads: Target,
  finance: BarChart3,
};

const PRIORITY_TONES = {
  enquiries: "border-accent/30 bg-accent-soft text-accent-text",
  leads: "border-cyan-500/25 bg-cyan-500/10 text-cyan-300",
  finance: "border-success-border bg-success-soft text-success-text",
};

function FinanceAvailabilityNote({
  finance,
  onOpen,
}: {
  finance: PulseFinanceAvailability;
  onOpen: () => void;
}) {
  if (finance.status === "ready") {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-success-border bg-success-soft/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <ShieldCheck className="mt-0.5 shrink-0 text-success-text" size={17} />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground-primary">
              Selected stored finance report available
            </p>
            <p className="mt-0.5 text-xs text-foreground-muted">
              {finance.periodLabel} · {finance.currency} primary group ·{" "}
              {finance.recordCount} usable records
              {finance.unusableCount > 0
                ? ` · ${finance.unusableCount} unusable excluded`
                : ""}
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onOpen}>
          Review report <ArrowRight size={14} />
        </Button>
      </div>
    );
  }

  const messages = {
    "not-loaded":
      "No stored Finance report is loaded yet. Pulse does not fetch a ledger or treat an unloaded report as zero.",
    "different-business":
      "The last-loaded Finance report belongs to a different business, so Pulse excludes it.",
    demonstration:
      "The selected Finance report uses demonstration data, so Pulse excludes it from business priorities.",
    "no-records":
      "The selected stored report has no usable records in its period. Pulse does not claim a zero balance.",
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-2.5">
        <BarChart3 className="mt-0.5 shrink-0 text-foreground-faint" size={17} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground-primary">
            Finance insight unavailable
          </p>
          <p className="mt-0.5 text-xs leading-5 text-foreground-muted">
            {messages[finance.reason]}
          </p>
        </div>
      </div>
      <Button variant="ghost" size="sm" onClick={onOpen} className="shrink-0">
        Open Finance <ArrowRight size={14} />
      </Button>
    </div>
  );
}

function PriorityCard({
  priority,
  onOpen,
}: {
  priority: PulsePriority;
  onOpen: () => void;
}) {
  const Icon = PRIORITY_ICONS[priority.kind];

  return (
    <Card className="flex min-w-0 flex-col p-5" hover>
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            "grid h-10 w-10 shrink-0 place-items-center rounded-xl border",
            PRIORITY_TONES[priority.kind]
          )}
        >
          <Icon size={19} aria-hidden="true" />
        </span>
        <Pill tone={priority.kind === "finance" ? "emerald" : "indigo"}>
          {priority.kind === "enquiries"
            ? "Inbox"
            : priority.kind === "leads"
              ? "Leads"
              : "Selected report"}
        </Pill>
      </div>

      <h2 className="mt-4 text-lg font-bold leading-snug tracking-tight text-foreground-primary">
        {priority.title}
      </h2>
      <p className="mt-2 text-sm leading-6 text-foreground-secondary">
        {priority.summary}
      </p>

      <div className="mt-4 rounded-xl border border-border bg-surface-raised/70 p-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground-faint">
          Why this is shown
        </p>
        <p className="mt-1.5 text-xs leading-5 text-foreground-muted">
          {priority.reason}
        </p>
      </div>

      <div className="mt-4">
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground-faint">
          Supporting evidence
        </p>
        <ul className="mt-2 space-y-2">
          {priority.evidence.map((item, index) => (
            <li key={`${index}-${item}`} className="flex gap-2 text-xs leading-5 text-foreground-secondary">
              <CheckCircle2
                size={14}
                className="mt-0.5 shrink-0 text-foreground-faint"
                aria-hidden="true"
              />
              <span className="min-w-0">{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 border-t border-border pt-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground-faint">
          Records
        </p>
        <ul className="mt-2 space-y-2">
          {priority.records.map((record) => (
            <li key={record.id} className="min-w-0 text-xs">
              <p className="truncate font-semibold text-foreground-secondary">
                {record.label}
              </p>
              <p className="truncate text-foreground-faint">{record.detail}</p>
            </li>
          ))}
        </ul>
      </div>

      <Button
        variant="secondary"
        className="mt-5 w-full justify-between"
        onClick={onOpen}
      >
        {priority.action.label}
        <ArrowRight size={15} aria-hidden="true" />
      </Button>
    </Card>
  );
}

export function PulseView() {
  const { state, hydrated, selectConversation, selectLead } = useWorkspace();
  const { snapshot } = useFinanceAi();
  const { setActiveView } = useApp();
  const pulse = useMemo(
    () => deriveBizConnectPulse({ workspace: state, financeSnapshot: snapshot }),
    [state, snapshot]
  );

  const openFinance = () => setActiveView("finance");
  const openPriority = (priority: PulsePriority) => {
    if (priority.action.view === "inbox" && priority.action.targetId) {
      selectConversation(priority.action.targetId);
    }
    if (priority.action.view === "leads" && priority.action.targetId) {
      selectLead(priority.action.targetId);
    }
    setActiveView(priority.action.view);
  };

  if (!hydrated) {
    return (
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="h-9 w-56 animate-pulse rounded-lg bg-surface-raised" />
        <div className="mt-3 h-5 w-full max-w-lg animate-pulse rounded bg-surface-raised" />
        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="h-80 animate-pulse rounded-2xl border border-border bg-surface"
            />
          ))}
        </div>
        <span className="sr-only" role="status">
          Loading your business workspace
        </span>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Badge variant="default">
              <Radar size={13} aria-hidden="true" /> Owner overview
            </Badge>
            <span className="text-xs text-foreground-faint">Deterministic · local data</span>
          </div>
          <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground-primary sm:text-4xl">
            BizConnect Pulse
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground-muted sm:text-base">
            Your business, understood at a glance. Priorities come only from records
            already in this workspace and the selected stored Finance report.
          </p>
        </div>
        <Button variant="secondary" onClick={() => setActiveView("business")}>
          <BriefcaseBusiness size={16} /> Business profile
        </Button>
      </header>

      <section
        className="relative mt-6 overflow-hidden rounded-3xl border border-accent/25 bg-surface p-5 shadow-card sm:p-6"
        aria-labelledby="pulse-workspace-heading"
      >
        <div
          className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-accent/10 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.17em] text-accent-text">
              Current workspace
            </p>
            <h2
              id="pulse-workspace-heading"
              className="mt-1 truncate text-xl font-bold tracking-tight text-foreground-primary sm:text-2xl"
            >
              {pulse.businessName ?? "Workspace unavailable"}
            </h2>
            <p className="mt-1 text-sm text-foreground-muted">
              {pulse.status === "unavailable"
                ? "Waiting for the local workspace to load."
                : pulse.status === "empty"
                  ? "No priority is established by the available records."
                  : `${pulse.priorities.length} evidence-backed priorit${pulse.priorities.length === 1 ? "y" : "ies"} to review.`}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:max-w-md lg:w-[420px]">
            <div className="rounded-2xl border border-border bg-surface-raised/80 p-4">
              <div className="flex items-center gap-2 text-foreground-muted">
                <Inbox size={15} aria-hidden="true" />
                <span className="text-xs font-semibold">Needs reply</span>
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-foreground-primary">
                {pulse.counts.needsReply}
              </p>
              <p className="mt-0.5 text-[11px] text-foreground-faint">Scoped conversations</p>
            </div>
            <div className="rounded-2xl border border-border bg-surface-raised/80 p-4">
              <div className="flex items-center gap-2 text-foreground-muted">
                <Target size={15} aria-hidden="true" />
                <span className="text-xs font-semibold">Follow-up context</span>
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-foreground-primary">
                {pulse.counts.followUpLeads}
              </p>
              <p className="mt-0.5 text-[11px] text-foreground-faint">
                Open leads with saved entries
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-4">
        <FinanceAvailabilityNote finance={pulse.finance} onOpen={openFinance} />
      </div>

      <section className="mt-7" aria-labelledby="pulse-priorities-heading">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.17em] text-accent-text">
              What needs attention
            </p>
            <h2
              id="pulse-priorities-heading"
              className="mt-1 text-xl font-bold tracking-tight text-foreground-primary"
            >
              Your priorities
            </h2>
          </div>
          <span className="text-xs text-foreground-faint">Up to three · no automatic actions</span>
        </div>

        {pulse.priorities.length > 0 ? (
          <div className="mt-4 grid items-stretch gap-4 lg:grid-cols-3">
            {pulse.priorities.map((priority) => (
              <PriorityCard
                key={priority.kind}
                priority={priority}
                onOpen={() => openPriority(priority)}
              />
            ))}
          </div>
        ) : pulse.status === "empty" ? (
          <Card className="mt-4 flex flex-col items-center px-6 py-12 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-2xl border border-success-border bg-success-soft text-success-text">
              <CheckCircle2 size={23} aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-bold text-foreground-primary">
              No evidence-backed priorities right now
            </h3>
            <p className="mt-2 max-w-xl text-sm leading-6 text-foreground-muted">
              There are no conversations marked Needs reply, no open leads with a
              saved follow-up note or status entry, and no usable selected stored
              Finance insight. This describes the available fields, not every possible
              task in your business.
            </p>
            <Button className="mt-5" variant="secondary" onClick={() => setActiveView("inbox")}>
              Open Business Inbox <ArrowRight size={15} />
            </Button>
          </Card>
        ) : (
          <Card className="mt-4 px-6 py-10 text-center">
            <h3 className="text-lg font-bold text-foreground-primary">
              Workspace data is unavailable
            </h3>
            <p className="mt-2 text-sm text-foreground-muted">
              Pulse will show priorities after the local workspace has loaded.
            </p>
          </Card>
        )}
      </section>

      <footer className="mt-7 flex flex-col gap-3 rounded-2xl border border-border bg-surface/70 px-4 py-4 text-xs leading-5 text-foreground-muted sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-3xl">
          <span className="font-semibold text-foreground-secondary">How Pulse works:</span>{" "}
          business-scoped conversations, lead notes/status history and a usable stored
          Finance report. It does not send replies, change leads, write finance records,
          infer deadlines or make predictions.
        </p>
        <div className="flex shrink-0 gap-4">
          <button
            type="button"
            onClick={() => setActiveView("activity")}
            className="font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            View activity
          </button>
          <button
            type="button"
            onClick={() => setActiveView("finance-ai")}
            className="font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            Ask Finance AI
          </button>
        </div>
      </footer>
    </div>
  );
}
