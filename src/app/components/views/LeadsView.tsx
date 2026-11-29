"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronRight,
  Link2,
  MessageSquare,
  Search,
  Target,
  TrendingUp,
  UserRound,
  X,
} from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { useWorkspace } from "@/lib/workspace/store";
import { ATTRIBUTION_KIND_LABELS } from "@/lib/domain/attribution";
import { formatInr, formatRelative, stockLabel } from "@/lib/domain/format";
import {
  INTENT_LABELS,
  LEAD_STAGES,
  LEAD_STATUS_LABELS,
  PLATFORM_LABELS,
  SIMULATED_LABEL,
  replyRecordedNote,
  type Lead,
  type LeadStatus,
} from "@/lib/domain/types";
import {
  LEAD_FILTERS,
  activityForEntity,
  customerById,
  filterLeads,
  leadFilterCounts,
  leadStageProgress,
  leadSummary,
  productFor,
  serviceFor,
  type LeadFilter,
} from "@/lib/workspace/selectors";
import { Avatar, Badge, Button, Card, Pill } from "@/components/ui";
import { WorkspaceTabs } from "./WorkspaceTabs";

const STAGE_TONES: Record<LeadStatus, "slate" | "indigo" | "amber" | "emerald" | "rose"> = {
  NEW: "slate",
  CONTACTED: "indigo",
  QUALIFIED: "amber",
  WON: "emerald",
  LOST: "rose",
};

function LeadRow({
  lead,
  active,
  onSelect,
}: {
  lead: Lead;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "true" : undefined}
      className={`w-full min-w-0 border-b border-border-subtle px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/45 ${
        active ? "bg-accent-soft" : "hover:bg-surface-raised"
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Avatar name={lead.customerName} size="xs" />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground-primary">
          {lead.customerName}
        </p>
        <Pill tone={STAGE_TONES[lead.status]} className="shrink-0 px-2 py-0.5 text-[10px]">
          {LEAD_STATUS_LABELS[lead.status]}
        </Pill>
      </div>
      <p className="mt-1 truncate text-xs text-foreground-secondary">
        {INTENT_LABELS[lead.intent]} · {formatInr(lead.potentialValueInr)} ·{" "}
        {lead.notes.length} note{lead.notes.length === 1 ? "" : "s"}
      </p>
      <p className="mt-0.5 truncate text-[11px] text-foreground-muted">
        {PLATFORM_LABELS[lead.source]} · {SIMULATED_LABEL} · updated {formatRelative(lead.lastInteractionAt)}
      </p>
    </button>
  );
}

function StageBar({
  lead,
  onStage,
}: {
  lead: Lead;
  onStage: (status: LeadStatus) => void;
}) {
  const progress = leadStageProgress(lead.status);

  return (
    <div className="space-y-3">
      <div className="min-w-0">
        <div className="mb-1.5 flex items-center justify-between text-[10px] text-foreground-muted">
          <span>Pipeline stage</span>
          <span>{Math.round(progress)}% through the pipeline</span>
        </div>
        <div
          role="progressbar"
          aria-label="Lead pipeline progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          className="h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken"
        >
          <div
            className="h-full rounded-full bg-success transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(4, progress)}%` }}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lead stage">
        {LEAD_STAGES.map((stage) => (
          <button
            key={stage}
            type="button"
            onClick={() => onStage(stage)}
            aria-pressed={lead.status === stage}
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
              lead.status === stage
                ? "border-accent bg-accent-soft text-accent-text"
                : "border-border text-foreground-muted hover:border-border-strong hover:bg-surface-raised hover:text-foreground-secondary"
            }`}
          >
            {LEAD_STATUS_LABELS[stage]}
          </button>
        ))}
      </div>
    </div>
  );
}

function AttributionCard({ lead }: { lead: Lead }) {
  const { state } = useWorkspace();
  const product = productFor(state, lead.interestedProductId);
  const service = serviceFor(state, lead.serviceId);
  const attribution = lead.attribution ?? null;
  // Campaigns are referenced by name on the attribution, so the workspace
  // record is found by that name rather than by an invented id.
  const campaign = attribution?.campaign
    ? state.campaigns.find((row) => row.name === attribution.campaign) ?? null
    : null;

  return (
    <Card className="p-4 space-y-3">
      <p className="text-sm font-semibold text-foreground-primary">Attribution</p>

      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-foreground-muted">
        <Link2 size={12} className="mt-0.5 shrink-0 text-foreground-muted" aria-hidden="true" />
        <span className="min-w-0">
          <span className="font-semibold text-foreground-secondary">
            {attribution ? ATTRIBUTION_KIND_LABELS[attribution.kind] : ATTRIBUTION_KIND_LABELS.direct}
          </span>
          {attribution ? ` · ${attribution.label}` : ""}
          {campaign ? ` · ${campaign.name} (${campaign.channel})` : ""}
        </span>
      </p>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken p-3">
          <p className="text-[10px] text-foreground-muted">Product</p>
          <p className="mt-0.5 truncate font-medium text-foreground-primary">{product?.name ?? "—"}</p>
          {product && (
            <p className="mt-0.5 truncate text-[11px] text-foreground-muted">
              {formatInr(product.priceInr)} · {stockLabel(product.stock)}
            </p>
          )}
        </div>
        <div className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken p-3">
          <p className="text-[10px] text-foreground-muted">Service</p>
          <p className="mt-0.5 truncate font-medium text-foreground-primary">{service?.name ?? "—"}</p>
          {service && (
            <p className="mt-0.5 break-words text-[11px] text-foreground-muted">{service.requires.join(", ")}</p>
          )}
        </div>
      </div>

      {campaign && (
        <p className="text-[11px] leading-relaxed text-foreground-muted">
          {campaign.name} · {campaign.channel} · {formatRelative(campaign.startsAt)} to{" "}
          {formatRelative(campaign.endsAt)}
        </p>
      )}

      {(attribution?.kind === "community_post" || attribution?.kind === "community_comment") && (
        <p className="rounded-xl border border-border-subtle bg-surface-sunken p-2.5 text-[11px] leading-relaxed text-foreground-muted">
          The post or comment is a Community touchpoint reference — this demo feed holds no
          Business posts, so it is shown as attributed, not linked.
        </p>
      )}
    </Card>
  );
}

function LeadDetail({ lead }: { lead: Lead }) {
  const {
    state,
    setLeadStatus,
    addLeadNote,
    selectConversation,
    selectLead,
    selectCustomer,
    notice,
    dismissNotice,
  } = useWorkspace();
  const { setActiveView } = useApp();
  const [note, setNote] = useState("");

  const events = useMemo(() => activityForEntity(state, { leadId: lead.id }), [state, lead.id]);
  const customer = customerById(state, lead.customerId);

  const openConversation = () => {
    selectConversation(lead.conversationId);
    setActiveView("inbox");
  };

  const openCustomer = () => {
    if (!customer) return;
    selectCustomer(customer.id);
    setActiveView("customers");
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => selectLead(null)}
          className="rounded text-xs font-semibold text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 md:hidden"
        >
          ← All leads
        </button>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={openCustomer}
            className="rounded text-[11px] font-semibold text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 hover:text-accent"
          >
            Customer profile
          </button>
          <span className="h-3 border-l border-border" aria-hidden="true" />
          <button
            type="button"
            onClick={openConversation}
            className="inline-flex items-center gap-1 rounded text-[11px] font-semibold text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 hover:text-accent"
          >
            <MessageSquare size={12} aria-hidden="true" />
            Conversation
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft px-3 py-2.5">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warning-text" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-warning-text">{notice}</p>
          <button
            type="button"
            onClick={dismissNotice}
            aria-label="Dismiss notice"
            className="shrink-0 rounded p-0.5 text-warning-text transition-colors hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning-text/50"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={lead.customerName} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-foreground-primary">{lead.customerName}</p>
            <p className="truncate text-[11px] text-foreground-muted">
              {lead.contact} · {PLATFORM_LABELS[lead.source]} · {SIMULATED_LABEL}
            </p>
          </div>
          <Pill tone={STAGE_TONES[lead.status]}>{LEAD_STATUS_LABELS[lead.status]}</Pill>
        </div>

        <StageBar lead={lead} onStage={(stage) => setLeadStatus(lead.id, stage)} />

        <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
          {[
            { label: "Intent", value: INTENT_LABELS[lead.intent] },
            { label: "Potential", value: formatInr(lead.potentialValueInr) },
            { label: "Owner", value: lead.owner },
            { label: "Created", value: formatRelative(lead.createdAt) },
            { label: "Last interaction", value: formatRelative(lead.lastInteractionAt) },
            { label: "Reply record", value: replyRecordedNote(lead.source) },
          ].map((item) => (
            <div key={item.label} className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken p-2.5">
              <dt className="text-[10px] text-foreground-muted">{item.label}</dt>
              <dd className="mt-0.5 break-words font-medium text-foreground-primary">{item.value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <AttributionCard lead={lead} />

      <Card className="p-4 space-y-3">
        <p className="text-sm font-semibold text-foreground-primary">
          Follow-up notes
          <span className="ml-1 text-[11px] font-normal text-foreground-muted">
            {lead.notes.length}
          </span>
        </p>

        {lead.notes.length === 0 && (
          <p className="text-xs text-foreground-muted">
            No notes yet. Notes stay in this browser with the lead.
          </p>
        )}

        <ol className="space-y-2">
          {lead.notes.map((entry) => (
            <li key={entry.id} className="border-l-2 border-border-subtle pl-3">
              <p className="text-xs text-foreground-primary">{entry.body}</p>
              <p className="text-[10px] text-foreground-muted">
                {entry.author} · {formatRelative(entry.at)}
              </p>
            </li>
          ))}
        </ol>

        <div className="flex gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a follow-up note"
            aria-label="Follow-up note"
            className="min-w-0 flex-1 rounded-xl border border-border bg-surface-sunken px-3 py-2 text-xs text-foreground-primary transition-colors placeholder:text-foreground-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
          <Button
            size="sm"
            variant="secondary"
            disabled={!note.trim()}
            onClick={() => {
              addLeadNote(lead.id, note);
              setNote("");
            }}
          >
            Add note
          </Button>
        </div>
      </Card>

      <Card className="p-4 space-y-2">
        <p className="text-sm font-semibold text-foreground-primary">Lead history</p>
        {events.length === 0 && <p className="text-xs text-foreground-muted">No events yet.</p>}
        <ol className="space-y-2">
          {events.map((event) => (
            <li key={event.id} className="border-l-2 border-border-subtle pl-3">
              <p className="text-xs font-medium text-foreground-primary">{event.title}</p>
              {event.detail && <p className="text-[11px] text-foreground-muted">{event.detail}</p>}
              <p className="text-[10px] text-foreground-muted">{formatRelative(event.at)}</p>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => setActiveView("activity")}
          className="inline-flex items-center gap-1 rounded text-[11px] font-semibold text-accent-text transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          Open activity centre
          <ChevronRight size={12} aria-hidden="true" />
        </button>
      </Card>

      <p className="flex items-center gap-1.5 pb-4 text-[11px] text-foreground-muted">
        <UserRound size={12} />
        {state.business.name} · owner {state.profile.ownerName}
      </p>
    </div>
  );
}

export function LeadsView() {
  const {
    state,
    plan,
    leadsRemaining,
    focusLeadId,
    selectLead,
  } = useWorkspace();
  const { searchQuery } = useApp();

  const [filter, setFilter] = useState<LeadFilter>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => leadFilterCounts(state), [state]);
  const summary = useMemo(() => leadSummary(state), [state]);
  const leads = useMemo(
    () => filterLeads(state, filter, query || searchQuery),
    [state, filter, query, searchQuery]
  );

  const selected =
    leads.find((lead) => lead.id === focusLeadId) ?? leads[0] ?? null;

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-w-0 overflow-hidden bg-surface lg:h-screen">
      <aside
        className={`w-full shrink-0 flex-col overflow-hidden border-r border-border bg-surface md:w-80 lg:w-96 ${
          focusLeadId ? "hidden md:flex" : "flex"
        }`}
        aria-label="Lead list"
      >
        <div className="border-b border-border-subtle px-3 pb-3 pt-3 sm:px-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised">
              <Target size={16} className="text-accent-text" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-base font-bold tracking-tight text-foreground-primary">
                Leads
              </h1>
              <p className="text-[10px] text-foreground-muted">Pipeline from recorded replies</p>
            </div>
            <Badge variant="outline" className="shrink-0">
              {plan.name}
            </Badge>
          </div>

          <div className="mt-2">
            <WorkspaceTabs />
          </div>

          <p className="mt-2 text-[11px] leading-relaxed text-foreground-muted">
            Every lead comes from a reply recorded inside BizConnect. Nothing is sent to any
            external platform.
          </p>

          <dl className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
            <div className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken px-2.5 py-2">
              <dt className="truncate text-[10px] text-foreground-muted">Leads left</dt>
              <dd className="mt-0.5 font-bold text-foreground-primary">
                {leadsRemaining}/{plan.limits.activeLeads}
              </dd>
            </div>
            <div className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken px-2.5 py-2">
              <dt className="truncate text-[10px] text-foreground-muted">Open value</dt>
              <dd className="mt-0.5 truncate font-bold text-foreground-primary">
                {formatInr(summary.pipelineValue)}
              </dd>
            </div>
            <div className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken px-2.5 py-2">
              <dt className="truncate text-[10px] text-foreground-muted">Converted</dt>
              <dd className="mt-0.5 font-bold text-foreground-primary">
                {summary.conversionRate}%
              </dd>
            </div>
          </dl>

          <div className="relative mt-3">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-foreground-muted"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search leads and notes"
              aria-label="Search leads and notes"
              className="w-full rounded-xl border border-border bg-surface-sunken py-2 pl-9 pr-3 text-xs text-foreground-primary transition-colors placeholder:text-foreground-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            />
          </div>

          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="Lead filters">
            {LEAD_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                aria-pressed={filter === item.id}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                  filter === item.id
                    ? "bg-accent text-white"
                    : "bg-surface-sunken text-foreground-muted hover:bg-surface-raised hover:text-foreground-secondary"
                }`}
              >
                {item.id === "all" || item.id === "active"
                  ? item.label
                  : LEAD_STATUS_LABELS[item.id as LeadStatus]}
                <span className="ml-1 opacity-75">{counts[item.id]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {leads.length === 0 && (
            <div className="px-4 py-12 text-center">
              <TrendingUp size={24} className="mx-auto mb-2 text-border-strong" aria-hidden="true" />
              <p className="text-xs font-semibold text-foreground-secondary">
                No leads match this filter. A lead appears once a reply is recorded for an enquiry.
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-foreground-muted">
                Open the Inbox, approve or record a reply, then return here.
              </p>
            </div>
          )}
          {leads.map((lead) => (
            <LeadRow
              key={lead.id}
              lead={lead}
              active={selected?.id === lead.id}
              onSelect={() => selectLead(lead.id)}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border-subtle px-3 py-2 sm:px-4">
          <span className="min-w-0 truncate text-[10px] text-foreground-muted">
            Stored in this browser · {plan.name} plan
          </span>
          <span className="shrink-0 text-[10px] text-foreground-muted">
            {summary.total} lead{summary.total === 1 ? "" : "s"}
          </span>
        </div>
      </aside>

      <div
        className={`min-w-0 flex-1 flex-col overflow-y-auto bg-canvas/20 ${
          focusLeadId ? "flex" : "hidden md:flex"
        }`}
      >
        {!selected ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center">
            <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface-raised">
              <TrendingUp size={22} className="text-accent-text" aria-hidden="true" />
            </span>
            <p className="font-display text-base font-semibold text-foreground-primary">No lead selected</p>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-foreground-muted">
              Record a reply in the Business Inbox and the customer becomes a lead here, with the
              attribution that produced it.
            </p>
          </div>
        ) : (
          <LeadDetail lead={selected} />
        )}
      </div>
    </div>
  );
}
