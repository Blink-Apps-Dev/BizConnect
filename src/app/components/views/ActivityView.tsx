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
import { Badge, Button, Card, Pill } from "@/components/ui";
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
    <li className="border-l-2 border-border-subtle pl-3">
      <div className="flex items-center gap-2 min-w-0">
        <p className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground-primary">
          {event.title}
        </p>
        <Pill tone={EVENT_TONES[event.type] ?? "slate"}>{event.actor}</Pill>
      </div>
      {event.detail && <p className="mt-0.5 text-[11px] text-foreground-muted">{event.detail}</p>}
      <p className="mt-0.5 text-[10px] text-foreground-muted">{formatRelative(event.at)}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {targets.conversationId && (
          <button
            type="button"
            onClick={() => go("conversation")}
            className="flex items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            Conversation
            <ChevronRight size={11} />
          </button>
        )}
        {targets.leadId && (
          <button
            type="button"
            onClick={() => go("lead")}
            className="flex items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            Lead
            <ChevronRight size={11} />
          </button>
        )}
        {targets.customerId && (
          <button
            type="button"
            onClick={() => go("customer")}
            className="flex items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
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
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft px-3 py-2"
        >
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warning-text" />
          <p className="min-w-0 flex-1 text-xs text-warning-text">{notice}</p>
          <button
            type="button"
            onClick={dismissNotice}
            aria-label="Dismiss notice"
            className="rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            <X size={14} className="text-warning-text" />
          </button>
        </div>
      )}

      <Card className="p-3 sm:p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Activity size={18} className="text-accent-text" />
          <h1 className="text-base font-bold text-foreground-primary">Activity centre</h1>
          <Badge variant="outline" className="ml-auto">
            {plan.name}
          </Badge>
        </div>

        <WorkspaceTabs />

        <p className="text-[11px] leading-relaxed text-foreground-muted">
          Every entry is a workspace event that really happened for {state.business.name} — in the
          order it happened. Other businesses' records are never mixed in, and nothing here claims
          a message left BizConnect.
        </p>

        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-foreground-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search activity"
            placeholder="Search events, people or notes"
            className="w-full rounded-xl border border-border bg-surface-sunken py-2 pl-9 pr-9 text-xs text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear activity search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-foreground-muted hover:bg-surface-raised hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Activity filters"
          className="flex gap-1 overflow-x-auto pb-0.5"
        >
          {ACTIVITY_GROUPS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setGroup(item.id)}
              aria-pressed={group === item.id}
              className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 ${
                group === item.id
                  ? "border-accent bg-accent text-white"
                  : "border-border bg-surface-sunken text-foreground-secondary hover:border-border-strong hover:text-foreground-primary"
              }`}
            >
              {item.label}
              <span className="ml-1 tabular-nums opacity-70">{counts[item.id]}</span>
            </button>
          ))}
        </div>
      </Card>

      {days.length === 0 && (
        <Card className="p-6 text-center">
          <Activity size={24} className="mx-auto mb-2 text-border-strong" />
          <p className="text-xs font-semibold text-foreground-primary">
            No events match these filters
          </p>
          <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-foreground-muted">
            {query
              ? "The search is checked against the event title, detail and actor."
              : "Activity appears here when enquiries, drafts, replies, leads or limits change."}
          </p>
          <Button
            size="sm"
            variant="secondary"
            className="mt-3"
            onClick={() => {
              setQuery("");
              setGroup("all");
            }}
          >
            Reset filters
          </Button>
        </Card>
      )}

      {days.map((bucket) => (
        <Card key={bucket.label} className="p-3 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-foreground-muted">
              {bucket.label}
            </p>
            <p className="text-[10px] tabular-nums text-foreground-muted">
              {bucket.events.length}
            </p>
          </div>
          <ol className="space-y-3">
            {bucket.events.map((event) => (
              <ActivityLine key={event.id} event={event} />
            ))}
          </ol>
        </Card>
      ))}

      <p className="pb-4 text-center text-[11px] text-foreground-muted">
        {events.length} event{events.length === 1 ? "" : "s"} · stored in this browser
      </p>
    </div>
  );
}
