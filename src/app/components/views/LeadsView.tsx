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
      className={`w-full min-w-0 border-b border-slate-100 px-4 py-3 text-left transition-colors ${
        active ? "bg-[#EEF2FF]" : "hover:bg-slate-50"
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <Avatar name={lead.customerName} size="xs" />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-[#0F172A]">
          {lead.customerName}
        </p>
        <Pill tone={STAGE_TONES[lead.status]}>{LEAD_STATUS_LABELS[lead.status]}</Pill>
      </div>
      <p className="mt-1 truncate text-xs text-slate-600">
        {INTENT_LABELS[lead.intent]} · {formatInr(lead.potentialValueInr)} ·{" "}
        {lead.notes.length} note{lead.notes.length === 1 ? "" : "s"}
      </p>
      <p className="mt-0.5 truncate text-[11px] text-slate-400">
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
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#4F46E5] to-[#10B981] transition-all duration-300"
          style={{ width: `${Math.max(4, progress)}%` }}
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {LEAD_STAGES.map((stage) => (
          <button
            key={stage}
            type="button"
            onClick={() => onStage(stage)}
            aria-pressed={lead.status === stage}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              lead.status === stage
                ? "border-[#4F46E5] bg-[#EEF2FF] text-[#4338CA]"
                : "border-slate-200 text-slate-500 hover:bg-slate-50"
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
    <Card className="p-4 space-y-2">
      <p className="text-sm font-semibold text-[#0F172A]">Attribution</p>

      <p className="flex items-start gap-1.5 text-[11px] text-slate-500">
        <Link2 size={12} className="mt-0.5 shrink-0 text-slate-400" />
        <span className="min-w-0">
          <span className="font-semibold text-slate-700">
            {attribution ? ATTRIBUTION_KIND_LABELS[attribution.kind] : ATTRIBUTION_KIND_LABELS.direct}
          </span>
          {attribution ? ` · ${attribution.label}` : ""}
          {campaign ? ` · ${campaign.name} (${campaign.channel})` : ""}
        </span>
      </p>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="min-w-0">
          <p className="text-slate-400">Product</p>
          <p className="truncate font-medium text-[#0F172A]">{product?.name ?? "—"}</p>
          {product && (
            <p className="truncate text-[11px] text-slate-500">
              {formatInr(product.priceInr)} · {stockLabel(product.stock)}
            </p>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-slate-400">Service</p>
          <p className="truncate font-medium text-[#0F172A]">{service?.name ?? "—"}</p>
          {service && (
            <p className="truncate text-[11px] text-slate-500">{service.requires.join(", ")}</p>
          )}
        </div>
      </div>

      {campaign && (
        <p className="text-[11px] text-slate-500">
          {campaign.name} · {campaign.channel} · {formatRelative(campaign.startsAt)} to{" "}
          {formatRelative(campaign.endsAt)}
        </p>
      )}

      {(attribution?.kind === "community_post" || attribution?.kind === "community_comment") && (
        <p className="text-[11px] text-slate-400">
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
    <div className="mx-auto w-full max-w-3xl space-y-3 p-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => selectLead(null)}
          className="text-xs font-semibold text-[#4F46E5] md:hidden"
        >
          ← All leads
        </button>
        <button
          type="button"
          onClick={openCustomer}
          className="ml-auto text-[11px] font-semibold text-[#4F46E5] hover:underline"
        >
          Customer profile
        </button>
        <button
          type="button"
          onClick={openConversation}
          className="flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline"
        >
          <MessageSquare size={12} />
          Conversation
        </button>
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
          <p className="min-w-0 flex-1 text-xs text-amber-800">{notice}</p>
          <button type="button" onClick={dismissNotice}>
            <X size={14} className="text-amber-700" />
          </button>
        </div>
      )}

      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={lead.customerName} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-[#0F172A]">{lead.customerName}</p>
            <p className="truncate text-[11px] text-slate-500">
              {lead.contact} · {PLATFORM_LABELS[lead.source]} · {SIMULATED_LABEL}
            </p>
          </div>
          <Pill tone={STAGE_TONES[lead.status]}>{LEAD_STATUS_LABELS[lead.status]}</Pill>
        </div>

        <StageBar lead={lead} onStage={(stage) => setLeadStatus(lead.id, stage)} />

        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
          <div className="min-w-0">
            <p className="text-slate-400">Intent</p>
            <p className="truncate font-medium text-[#0F172A]">{INTENT_LABELS[lead.intent]}</p>
          </div>
          <div className="min-w-0">
            <p className="text-slate-400">Potential</p>
            <p className="truncate font-medium text-[#0F172A]">{formatInr(lead.potentialValueInr)}</p>
          </div>
          <div className="min-w-0">
            <p className="text-slate-400">Owner</p>
            <p className="truncate font-medium text-[#0F172A]">{lead.owner}</p>
          </div>
          <div className="min-w-0">
            <p className="text-slate-400">Created</p>
            <p className="truncate font-medium text-[#0F172A]">{formatRelative(lead.createdAt)}</p>
          </div>
          <div className="min-w-0">
            <p className="text-slate-400">Last interaction</p>
            <p className="truncate font-medium text-[#0F172A]">
              {formatRelative(lead.lastInteractionAt)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-slate-400">Reply record</p>
            <p className="truncate text-[11px] text-slate-500">
              {replyRecordedNote(lead.source)}
            </p>
          </div>
        </div>
      </Card>

      <AttributionCard lead={lead} />

      <Card className="p-4 space-y-3">
        <p className="text-sm font-semibold text-[#0F172A]">
          Follow-up notes
          <span className="ml-1 text-[11px] font-normal text-slate-400">
            {lead.notes.length}
          </span>
        </p>

        {lead.notes.length === 0 && (
          <p className="text-xs text-slate-400">
            No notes yet. Notes stay in this browser with the lead.
          </p>
        )}

        <ol className="space-y-2">
          {lead.notes.map((entry) => (
            <li key={entry.id} className="border-l-2 border-slate-100 pl-3">
              <p className="text-xs text-[#0F172A]">{entry.body}</p>
              <p className="text-[10px] text-slate-400">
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
            className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25"
          />
          <Button
            size="xs"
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
        <p className="text-sm font-semibold text-[#0F172A]">Lead history</p>
        {events.length === 0 && <p className="text-xs text-slate-400">No events yet.</p>}
        <ol className="space-y-2">
          {events.map((event) => (
            <li key={event.id} className="border-l-2 border-slate-100 pl-3">
              <p className="text-xs font-medium text-[#0F172A]">{event.title}</p>
              {event.detail && <p className="text-[11px] text-slate-500">{event.detail}</p>}
              <p className="text-[10px] text-slate-400">{formatRelative(event.at)}</p>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => setActiveView("activity")}
          className="flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline"
        >
          Open activity centre
          <ChevronRight size={12} />
        </button>
      </Card>

      <p className="flex items-center gap-1.5 pb-4 text-[11px] text-slate-400">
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
    <div className="flex h-[calc(100dvh-3.5rem)] lg:h-screen overflow-hidden">
      <div
        className={`w-full md:w-80 lg:w-96 shrink-0 border-r border-slate-200 bg-white flex-col overflow-hidden ${
          focusLeadId ? "hidden md:flex" : "flex"
        }`}
      >
        <div className="border-b border-slate-100 px-4 pb-3 pt-4">
          <div className="flex items-center gap-2">
            <Target size={18} className="text-[#4F46E5]" />
            <h1 className="text-base font-bold text-[#0F172A]">Leads</h1>
            <Badge variant="outline" className="ml-auto">
              {plan.name}
            </Badge>
          </div>

          <div className="mt-2">
            <WorkspaceTabs />
          </div>

          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Every lead comes from a reply recorded inside BizConnect. Nothing is sent to any
            external platform.
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
            <span>
              Leads left{" "}
              <span className="font-semibold text-[#0F172A]">{leadsRemaining}</span>
              <span className="text-slate-400"> / {plan.limits.activeLeads}</span>
            </span>
            <span className="flex items-center gap-1">
              <TrendingUp size={12} className="text-slate-400" />
              <span className="font-semibold text-[#0F172A]">{formatInr(summary.pipelineValue)}</span>
              open
            </span>
            <span>
              Converted{" "}
              <span className="font-semibold text-[#0F172A]">{summary.conversionRate}%</span>
            </span>
          </div>

          <div className="mt-3 relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search leads and notes"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25"
            />
          </div>

          <div className="mt-2 flex flex-wrap gap-1">
            {LEAD_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                  filter === item.id
                    ? "bg-[#4F46E5] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {item.id === "all" || item.id === "active"
                  ? item.label
                  : LEAD_STATUS_LABELS[item.id as LeadStatus]}
                <span className="ml-1 opacity-70">{counts[item.id]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {leads.length === 0 && (
            <p className="px-4 py-10 text-center text-xs text-slate-400">
              No leads match this filter. A lead appears once a reply is recorded for an enquiry.
            </p>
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

        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2">
          <span className="text-[10px] text-slate-400">
            Stored in this browser · {plan.name} plan
          </span>
          <span className="text-[10px] text-slate-400">
            {summary.total} lead{summary.total === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      <div
        className={`min-w-0 flex-1 flex-col overflow-y-auto bg-slate-50/40 ${
          focusLeadId ? "flex" : "hidden md:flex"
        }`}
      >
        {!selected ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-20 px-4">
            <Target size={30} className="mb-3 text-slate-300" />
            <p className="text-sm font-semibold text-[#0F172A]">No lead selected</p>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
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
