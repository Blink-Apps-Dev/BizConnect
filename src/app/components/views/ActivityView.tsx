"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { useWorkspace } from "@/lib/workspace/store";
import { formatDayLabel, formatRelative } from "@/lib/domain/format";
import type { ActivityEvent, ActivityType } from "@/lib/domain/types";
import {
  ACTIVITY_GROUPS,
  activityGroupCounts,
  activityTargets,
  filterActivity,
  type ActivityGroup,
} from "@/lib/workspace/selectors";
import { Badge, Card, Pill } from "@/components/ui";
import { WorkspaceTabs } from "./WorkspaceTabs";

const EVENT_TONES: Partial<Record<ActivityType, "slate" | "indigo" | "amber" | "emerald" | "rose" | "violet">> = {
  enquiry_received: "indigo",
  enquiry_matched: "violet",
  reply_sent: "emerald",
  manual_reply_sent: "emerald",
  draft_approved: "emerald",
  draft_escalated: "rose",
  draft_failed: "rose",
  lead_created: "indigo",
  lead_status_changed: "amber",
  lead_note_added: "slate",
  quota_blocked: "amber",
};

/**
 * The centre reads the same event log the reducer writes — an entry appears
 * here because something actually happened in the workspace, in real order.
 */
function ActivityLine({ event }: { event: ActivityEvent }) {
  const { state, selectConversation, selectLead, selectCustomer } = useWorkspace();
  const { setActiveView } = useApp();
  const targets = useMemo(() => activityTargets(state, event), [state, event]);

  const go = (kind: "conversation" | "lead" | "customer") => {
    if (kind === "conversation" && targets.conversationId) {
      selectConversation(targets.conversationId);
      setActiveView("inbox");
    }
    if (kind === "lead" && targets.leadId) {
      selectLead(targets.leadId);
      setActiveView("leads");
    }
    if (kind === "customer" && targets.customerId) {
      selectCustomer(targets.customerId);
      setActiveView("customers");
    }
  };

  return (
    <li className="border-l-2 border-slate-100 pl-3">
      <div className="flex items-center gap-2 min-w-0">
        <p className="min-w-0 flex-1 truncate text-xs font-semibold text-[#0F172A]">
          {event.title}
        </p>
        <Pill tone={EVENT_TONES[event.type] ?? "slate"}>{event.actor}</Pill>
      </div>
      {event.detail && <p className="mt-0.5 text-[11px] text-slate-500">{event.detail}</p>}
      <p className="mt-0.5 text-[10px] text-slate-400">{formatRelative(event.at)}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {targets.conversationId && (
          <button
            type="button"
            onClick={() => go("conversation")}
            className="flex items-center gap-0.5 text-[11px] font-semibold text-[#4F46E5] hover:underline"
          >
            Conversation
            <ChevronRight size={11} />
          </button>
        )}
        {targets.leadId && (
          <button
            type="button"
            onClick={() => go("lead")}
            className="flex items-center gap-0.5 text-[11px] font-semibold text-[#4F46E5] hover:underline"
          >
            Lead
            <ChevronRight size={11} />
          </button>
        )}
        {targets.customerId && (
          <button
            type="button"
            onClick={() => go("customer")}
            className="flex items-center gap-0.5 text-[11px] font-semibold text-[#4F46E5] hover:underline"
          >
            Customer
            <ChevronRight size={11} />
          </button>
        )}
      </div>
    </li>
  );
}

export function ActivityView() {
  const { state, plan, notice, dismissNotice } = useWorkspace();

  const [group, setGroup] = useState<ActivityGroup>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => activityGroupCounts(state), [state]);
  const events = useMemo(() => filterActivity(state, group, query), [state, group, query]);

  const days = useMemo(() => {
    const buckets: Array<{ label: string; events: ActivityEvent[] }> = [];
    for (const event of events) {
      const label = formatDayLabel(event.at);
      const last = buckets[buckets.length - 1];
      if (last && last.label === label) last.events.push(event);
      else buckets.push({ label, events: [event] });
    }
    return buckets;
  }, [events]);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 p-4">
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
        <div className="flex items-center gap-2">
          <Activity size={18} className="text-[#4F46E5]" />
          <h1 className="text-base font-bold text-[#0F172A]">Activity centre</h1>
          <Badge variant="outline" className="ml-auto">
            {plan.name}
          </Badge>
        </div>

        <WorkspaceTabs />

        <p className="text-[11px] leading-relaxed text-slate-500">
          Every entry is a workspace event that really happened for {state.business.name} — in the
          order it happened. Other businesses' records are never mixed in, and nothing here claims
          a message left BizConnect.
        </p>

        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search activity"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {ACTIVITY_GROUPS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setGroup(item.id)}
              className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                group === item.id
                  ? "bg-[#4F46E5] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {item.label}
              <span className="ml-1 opacity-70">{counts[item.id]}</span>
            </button>
          ))}
        </div>
      </Card>

      {days.length === 0 && (
        <Card className="p-6 text-center">
          <p className="text-xs text-slate-400">No events match this filter.</p>
        </Card>
      )}

      {days.map((bucket) => (
        <Card key={bucket.label} className="p-4 space-y-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            {bucket.label}
          </p>
          <ol className="space-y-3">
            {bucket.events.map((event) => (
              <ActivityLine key={event.id} event={event} />
            ))}
          </ol>
        </Card>
      ))}

      <p className="pb-4 text-center text-[11px] text-slate-400">
        {events.length} event{events.length === 1 ? "" : "s"} · stored in this browser
      </p>
    </div>
  );
}
