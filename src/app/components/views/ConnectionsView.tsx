"use client";

/**
 * M10.3 — Social Connections Hub.
 *
 * Everything on this screen is derived from two modules and nothing else:
 * `src/lib/social/providers.ts` (what each platform is and what its API allows)
 * and `src/lib/social/connection.ts` (what BizConnect knows about an account).
 * The registry order drives the grid, so a new platform appears without this
 * file changing, and no card can claim more than the registry says.
 *
 * Today the hub resolves `NO_CONNECTIONS` scoped to no business, which means
 * every platform reads Not connected. That is the accurate picture, not a
 * placeholder: this build has no OAuth app, no credentials and nowhere to keep
 * a token, so there is nothing for the screen to show. Each card says so in
 * plain words, and the Connect control opens an explanation rather than a
 * pretend sign-in.
 *
 * These accounts are deliberately kept apart from BizConnect Community, the
 * internal Chat, the Business Inbox and the AI assistant — connecting one
 * would add an outside source of messages or posts, not change those surfaces.
 */

import { useMemo, useState } from "react";
import { Info, Link2, Plug, ShieldCheck, TriangleAlert } from "lucide-react";
import { ConnectionCard } from "@/app/components/social/ConnectionCard";
import { ConnectionDialog } from "@/app/components/social/ConnectionDialog";
import { Badge, Button, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  SOCIAL_PROVIDERS,
  SOCIAL_STAGE_LABELS,
  type SocialStage,
} from "@/lib/social/providers";
import {
  CONNECTIONS_UNAVAILABLE_MESSAGE,
  CONNECTION_FILTERS,
  NO_CONNECTIONS,
  connectionSummary,
  filterConnections,
  filterCounts,
  resolveConnections,
  type ConnectionAction,
  type ConnectionFilter,
  type ResolvedConnection,
} from "@/lib/social/connection";

/* ------------------------------------------------------------------ */
/* Overview                                                           */
/* ------------------------------------------------------------------ */

interface StatTile {
  key: string;
  label: string;
  value: number;
  hint: string;
  tone: string;
}

function OverviewStrip({ stats }: { stats: StatTile[] }) {
  return (
    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
      {stats.map((stat) => (
        <div
          key={stat.key}
          className="rounded-xl border border-border bg-surface px-3 py-2.5"
        >
          <dt className="text-[11px] font-semibold text-foreground-muted truncate">
            {stat.label}
          </dt>
          <dd className="mt-0.5 flex items-baseline gap-1.5 min-w-0">
            <span className={cn("text-xl font-bold tabular-nums", stat.tone)}>
              {stat.value}
            </span>
            <span className="text-[10px] text-foreground-muted truncate">{stat.hint}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------ */
/* Filters                                                           */
/* ------------------------------------------------------------------ */

function FilterRow({
  filter,
  onChange,
  counts,
}: {
  filter: ConnectionFilter;
  onChange: (next: ConnectionFilter) => void;
  counts: Record<ConnectionFilter, number>;
}) {
  return (
    <div
      className="flex gap-1.5 flex-wrap min-w-0"
      role="group"
      aria-label="Filter platforms"
    >
      {CONNECTION_FILTERS.map((item) => {
        const active = filter === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            aria-pressed={active}
            className={cn(
              "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors",
              active
                ? "border-accent bg-accent-soft text-accent-text"
                : "border-border bg-surface text-foreground-secondary hover:border-border-strong"
            )}
          >
            {item.label}
            <span className={cn("ml-1 tabular-nums", active ? "text-accent-text" : "text-foreground-muted")}>
              {counts[item.id]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Explanations                                                      */
/* ------------------------------------------------------------------ */

const ENABLEMENT_POINTS = [
  "Enquiries and replies come from the real account instead of a simulated thread.",
  "A reply you approve is recorded against the conversation it belongs to.",
  "One place to see which outside account each lead, post or message came from.",
  "Disconnecting takes that access away at once — nothing keeps reading your account.",
];

const WHAT_BIZCONNECT_WILL_NOT_DO = [
  "Ask for your password on any platform.",
  "Publish or reply without you approving it first.",
  "Keep a token in this browser — credentials stay on the server if they exist at all.",
];

function ExplainerCard() {
  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
          <Plug size={17} className="text-accent-text" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-foreground-primary font-display">
            What connecting an account would enable
          </h2>
          <p className="text-xs text-foreground-secondary mt-1 leading-relaxed">
            A connection is permission you grant once, from the platform&apos;s own
            sign-in page. It lets BizConnect read and record what that permission
            covers — nothing more.
          </p>
        </div>
      </div>

      <ul className="space-y-1.5">
        {ENABLEMENT_POINTS.map((point) => (
          <li key={point} className="text-[11px] leading-relaxed text-foreground-secondary flex gap-1.5">
            <span className="text-accent-text shrink-0" aria-hidden="true">
              •
            </span>
            <span className="min-w-0">{point}</span>
          </li>
        ))}
      </ul>

      <div className="rounded-xl border border-border bg-surface-raised p-3">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
          <ShieldCheck size={12} className="shrink-0" />
          What BizConnect will not do
        </p>
        <ul className="mt-1.5 space-y-1">
          {WHAT_BIZCONNECT_WILL_NOT_DO.map((line) => (
            <li key={line} className="text-[11px] leading-relaxed text-foreground-secondary flex gap-1.5">
              <span className="text-border-strong shrink-0" aria-hidden="true">
                —
              </span>
              <span className="min-w-0">{line}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function EmptyConnections() {
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-surface-raised flex items-center justify-center shrink-0">
          <Link2 size={18} className="text-foreground-muted" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-foreground-primary font-display">
              Nothing is connected yet
            </h2>
            <Badge variant="outline">0 of {SOCIAL_PROVIDERS.length}</Badge>
          </div>
          <p className="text-sm text-foreground-secondary mt-1.5 leading-relaxed">
            {CONNECTIONS_UNAVAILABLE_MESSAGE}
          </p>
          <p className="text-xs text-foreground-secondary mt-2 leading-relaxed">
            The platforms below are listed with what each one offers, what BizConnect
            still has to build and what changes for you once an account is really
            linked. Open any card to see the gap in full.
          </p>
        </div>
      </div>
    </Card>
  );
}

function FilterEmpty({ onReset }: { onReset: () => void }) {
  return (
    <Card className="p-5">
      <p className="text-sm font-semibold text-foreground-primary">No platform matches this filter</p>
      <p className="text-xs text-foreground-secondary mt-1 leading-relaxed">
        Nothing here is hidden — this build simply has no connected accounts to show
        under “Connected”.
      </p>
      <div className="mt-3">
        <Button variant="secondary" size="sm" onClick={onReset}>
          Show all platforms
        </Button>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* View                                                              */
/* ------------------------------------------------------------------ */

export function ConnectionsView() {
  const [filter, setFilter] = useState<ConnectionFilter>("all");
  const [dialogItem, setDialogItem] = useState<ResolvedConnection | null>(null);

  /**
   * Records come from the server, and there is no connection endpoint in this
   * build, so the hub resolves the registry against nothing. A record would
   * also have to name the business it belongs to before it could appear here.
   */
  const resolved = useMemo(() => resolveConnections(NO_CONNECTIONS, null), []);
  const summary = useMemo(() => connectionSummary(resolved), [resolved]);
  const counts = useMemo(() => filterCounts(resolved), [resolved]);
  const visible = useMemo(() => filterConnections(resolved, filter), [resolved, filter]);

  const stageCounts = useMemo(() => {
    const acc: Record<SocialStage, number> = { beta: 0, "coming-soon": 0 };
    for (const item of resolved) acc[item.stage] += 1;
    return acc;
  }, [resolved]);

  const stats: StatTile[] = [
    {
      key: "connected",
      label: "Connected",
      value: summary.connected,
      hint: "authorised accounts",
      tone: summary.connected > 0 ? "text-success-text" : "text-foreground-muted",
    },
    {
      key: "not-connected",
      label: "Not connected",
      value: summary.notConnected,
      hint: "nothing linked",
      tone: "text-foreground-primary",
    },
    {
      key: "beta",
      label: SOCIAL_STAGE_LABELS.beta,
      value: stageCounts.beta,
      hint: "connectors in work",
      tone: "text-accent-text",
    },
    {
      key: "coming-soon",
      label: SOCIAL_STAGE_LABELS["coming-soon"],
      value: stageCounts["coming-soon"],
      hint: "not started",
      tone: "text-foreground-muted",
    },
  ];

  function handleAction(action: ConnectionAction, item: ResolvedConnection) {
    // Every action that is not a plain link opens the same honest explanation.
    if (action === "connect" || action === "reconnect" || action === "manage") {
      setDialogItem(item);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5 min-w-0">
      {/* Title */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-widest text-accent-text">
            Integrations
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-0.5">
            <h1 className="text-xl font-bold text-foreground-primary font-display">
              Social Connections
            </h1>
            <Badge variant="warning">Beta</Badge>
          </div>
          <p className="text-sm text-foreground-secondary mt-1.5 leading-relaxed">
            One place to see every platform a business can talk to BizConnect from —
            which are connected, which are in work, and what each one would allow.
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-[11px] text-foreground-muted">
            {summary.total} platforms listed
          </p>
          <p className="text-[11px] text-foreground-muted">
            {summary.connected} connected · {summary.beta} in beta
          </p>
        </div>
      </div>

      {/* The honest headline of this screen */}
      <div className="rounded-xl border border-warning-border bg-warning-soft p-3 sm:p-4 flex items-start gap-3">
        <TriangleAlert size={16} className="text-warning-text mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-warning-text">
            No external account is connected in this build
          </p>
          <p className="text-[11px] leading-relaxed text-foreground-secondary mt-1">
            BizConnect has no approved OAuth app, no provider credentials and no
            server-side place to keep a token yet. Nothing on this page publishes,
            reads or reports on a real account, and nothing here asks for a password.
          </p>
        </div>
      </div>

      <OverviewStrip stats={stats} />

      {summary.connected === 0 && <EmptyConnections />}

      <FilterRow filter={filter} onChange={setFilter} counts={counts} />

      {visible.length === 0 ? (
        <FilterEmpty onReset={() => setFilter("all")} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 min-w-0">
          {visible.map((item) => (
            <ConnectionCard key={item.provider.id} item={item} onAction={handleAction} />
          ))}
        </div>
      )}

      <ExplainerCard />

      <Card className="p-4">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
          <Info size={12} className="shrink-0" />
          Kept separate on purpose
        </p>
        <p className="text-[11px] leading-relaxed text-foreground-secondary mt-1.5">
          A platform connection is an outside account. It is not the same as BizConnect
          Community, the Chat between people on BizConnect, the Business Inbox that
          records enquiries internally, or the AI assistant that drafts replies — none of
          those change because a platform is listed here, and none of them send anything
          to a platform on their own.
        </p>
      </Card>

      <ConnectionDialog item={dialogItem} onClose={() => setDialogItem(null)} />
    </div>
  );
}
