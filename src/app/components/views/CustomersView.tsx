"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Link2,
  MessageSquare,
  Search,
  Target,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { useWorkspace } from "@/lib/workspace/store";
import { ATTRIBUTION_KIND_LABELS } from "@/lib/domain/attribution";
import { formatContact, formatInr, formatRelative, stockLabel } from "@/lib/domain/format";
import {
  INTENT_LABELS,
  LEAD_STATUS_LABELS,
  PLATFORM_LABELS,
  SIMULATED_LABEL,
  type Customer,
  type LeadStatus,
} from "@/lib/domain/types";
import {
  customerProfile,
  knownCustomers,
  productFor,
  scopedActivity,
  scopedConversations,
  serviceFor,
  type CustomerProfileResult,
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

interface CustomerRow {
  customer: Customer;
  profile: CustomerProfileResult;
}

function CustomerRowCard({
  row,
  active,
  onSelect,
}: {
  row: CustomerRow;
  active: boolean;
  onSelect: () => void;
}) {
  const { customer, profile } = row;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full min-w-0 border-b border-border-subtle px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/45 ${
        active ? "bg-accent-soft" : "hover:bg-surface-raised"
      }`}
      aria-current={active ? "true" : undefined}
    >
      <div className="flex items-center gap-2 min-w-0">
        <Avatar name={customer.name} src={customer.avatarUrl ?? null} size="xs" />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground-primary">
          {customer.name}
        </p>
        {profile.history.returning && <Pill tone="violet">Returning</Pill>}
      </div>
      <p className="mt-1 truncate text-xs text-foreground-secondary">
        {customer.handle}
        {customer.city ? ` · ${customer.city}` : ""}
      </p>
      <p className="mt-0.5 truncate text-[11px] text-foreground-muted">
        {profile.history.enquiries} enquiries · {profile.conversations.length} threads ·{" "}
        {profile.leads.length} leads
      </p>
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0 rounded-xl border border-border-subtle bg-surface-sunken px-2.5 py-2">
      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-foreground-muted">
        {label}
      </p>
      <p className="mt-0.5 truncate text-sm font-semibold text-foreground-primary">{value}</p>
    </div>
  );
}

function CustomerDetail({ row }: { row: CustomerRow }) {
  const {
    state,
    notice,
    dismissNotice,
    selectConversation,
    selectLead,
    selectCustomer,
  } = useWorkspace();
  const { setActiveView } = useApp();
  const { customer, profile } = row;

  const openConversation = (id: string) => {
    selectConversation(id);
    setActiveView("inbox");
  };

  const openLead = (id: string) => {
    selectLead(id);
    setActiveView("leads");
  };

  const conversationIds = new Set(profile.conversations.map((c) => c.id));
  const leadIds = new Set(profile.leads.map((lead) => lead.id));
  const events = useMemo(
    () =>
      scopedActivity(state).filter(
        (event) =>
          (event.conversationId && conversationIds.has(event.conversationId)) ||
          (event.leadId && leadIds.has(event.leadId))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, customer.id]
  );

  const lastEnquiry = profile.enquiries[profile.enquiries.length - 1];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-3 p-3 sm:p-4">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={() => selectCustomer(null)}
          className="rounded-lg px-2 py-1 text-xs font-semibold text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 md:hidden"
        >
          ← All customers
        </button>
        <span className="hidden text-[11px] text-foreground-muted md:inline">
          Customer profile
        </span>
        <button
          type="button"
          onClick={() => setActiveView("leads")}
          className="ml-auto rounded-lg px-2 py-1 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
        >
          Lead pipeline
        </button>
        <span aria-hidden="true" className="text-border-strong">
          |
        </span>
        <button
          type="button"
          onClick={() => setActiveView("activity")}
          className="rounded-lg px-2 py-1 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
        >
          Activity
        </button>
      </div>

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

      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={customer.name} src={customer.avatarUrl ?? null} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-bold text-foreground-primary">{customer.name}</p>
            <p className="truncate text-xs text-foreground-muted">
              {customer.handle}
              {customer.city ? ` · ${customer.city}` : ""}
            </p>
          </div>
          {profile.history.returning && <Pill tone="violet">Returning</Pill>}
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
          <Stat label="Contact" value={formatContact(customer.phoneMasked)} />
          <Stat label="Enquiries" value={profile.history.enquiries} />
          <Stat label="Threads" value={profile.conversations.length} />
          <Stat label="Leads" value={profile.leads.length} />
          <Stat label="Replies recorded" value={profile.replies.length} />
          <Stat
            label="First seen"
            value={profile.history.firstSeenAt ? formatRelative(profile.history.firstSeenAt) : "—"}
          />
        </div>

        <p className="text-[11px] text-foreground-muted">
          One canonical customer record: the same handle or masked contact never becomes a second
          profile.
        </p>
      </Card>

      {lastEnquiry && (
        <Card className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-foreground-primary">Latest enquiry</p>
            <span className="text-[11px] text-foreground-muted">
              {PLATFORM_LABELS[lastEnquiry.platform]} · {SIMULATED_LABEL}
            </span>
          </div>
          <p className="text-xs text-foreground-secondary">{lastEnquiry.body}</p>
          <p className="text-[10px] text-foreground-muted">{formatRelative(lastEnquiry.at)}</p>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => openConversation(lastEnquiry.conversationId)}
          >
            Open conversation
          </Button>
        </Card>
      )}

      <Card className="p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground-primary">Conversations</p>
          <span className="text-[11px] text-foreground-muted">{profile.conversations.length}</span>
        </div>
        {profile.conversations.length === 0 && (
          <p className="text-xs text-foreground-muted">No threads for this customer yet.</p>
        )}
        <ul className="space-y-1.5">
          {profile.conversations.map((conversation) => (
            <li key={conversation.id}>
              <button
                type="button"
                onClick={() => openConversation(conversation.id)}
                className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-border bg-surface-sunken px-3 py-2 text-left transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              >
                <MessageSquare size={13} className="shrink-0 text-foreground-muted" />
                <span className="min-w-0 flex-1 truncate text-xs text-foreground-primary">
                  {PLATFORM_LABELS[conversation.platform]} ·{" "}
                  {INTENT_LABELS[conversation.intent ?? "unknown"]}
                </span>
                <span className="shrink-0 text-[10px] text-foreground-muted">
                  {formatRelative(conversation.lastMessageAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground-primary">Leads</p>
          <span className="text-[11px] text-foreground-muted">{profile.leads.length}</span>
        </div>
        {profile.leads.length === 0 && (
          <p className="text-xs text-foreground-muted">
            No lead yet — one appears when a reply is recorded for this customer.
          </p>
        )}
        <ul className="space-y-1.5">
          {profile.leads.map((lead) => (
            <li key={lead.id}>
              <button
                type="button"
                onClick={() => openLead(lead.id)}
                className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-border bg-surface-sunken px-3 py-2 text-left transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              >
                <Target size={13} className="shrink-0 text-foreground-muted" />
                <span className="min-w-0 flex-1 truncate text-xs text-foreground-primary">
                  {INTENT_LABELS[lead.intent]} · {formatInr(lead.potentialValueInr)}
                </span>
                <Pill tone={STAGE_TONES[lead.status]}>{LEAD_STATUS_LABELS[lead.status]}</Pill>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="p-4 space-y-2">
        <p className="text-sm font-semibold text-foreground-primary">Touchpoints</p>
        {profile.touches.length === 0 && (
          <p className="text-xs text-foreground-muted">{ATTRIBUTION_KIND_LABELS.direct}</p>
        )}
        <ul className="space-y-2">
          {profile.touches.map((touch) => {
            const product = productFor(state, touch.attribution.refId);
            const service = serviceFor(state, touch.attribution.refId);
            const campaign = touch.attribution.campaign
              ? state.campaigns.find((row) => row.name === touch.attribution.campaign) ?? null
              : null;
            const linkedToCommunity =
              touch.attribution.kind === "community_post" ||
              touch.attribution.kind === "community_comment";

            return (
              <li
                key={`${touch.attribution.kind}-${touch.attribution.refId ?? touch.conversationId}`}
                className="border-l-2 border-border-subtle pl-3"
              >
                <p className="flex items-center gap-1.5 text-xs font-medium text-foreground-primary">
                  <Link2 size={12} className="text-foreground-muted" />
                  <span className="min-w-0 truncate">
                    {ATTRIBUTION_KIND_LABELS[touch.attribution.kind]} · {touch.attribution.label}
                  </span>
                </p>
                {product && (
                  <p className="text-[11px] text-foreground-muted">
                    Catalogue: {product.name} · {formatInr(product.priceInr)} ·{" "}
                    {stockLabel(product.stock)}
                  </p>
                )}
                {service && (
                  <p className="text-[11px] text-foreground-muted">
                    Service: {service.name} · needs {service.requires.join(", ")}
                  </p>
                )}
                {campaign && (
                  <p className="text-[11px] text-foreground-muted">
                    Campaign: {campaign.name} · {campaign.channel}
                  </p>
                )}
                <p className="text-[10px] text-foreground-muted">
                  {formatRelative(touch.at)}
                  {linkedToCommunity
                    ? " · Community reference — this demo feed holds no Business posts, so it is not linked"
                    : ""}
                </p>
                <button
                  type="button"
                  onClick={() => openConversation(touch.conversationId)}
                  className="mt-0.5 rounded-md px-1 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  Open that conversation
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="p-4 space-y-2">
        <p className="text-sm font-semibold text-foreground-primary">Recent activity</p>
        {events.length === 0 && <p className="text-xs text-foreground-muted">No events yet.</p>}
        <ol className="space-y-2">
          {events.slice(0, 8).map((event) => (
            <li key={event.id} className="border-l-2 border-border-subtle pl-3">
              <p className="text-xs font-medium text-foreground-primary">{event.title}</p>
              {event.detail && <p className="text-[11px] text-foreground-muted">{event.detail}</p>}
              <p className="text-[10px] text-foreground-muted">{formatRelative(event.at)}</p>
            </li>
          ))}
        </ol>
      </Card>

      <p className="flex items-center gap-1.5 pb-4 text-[11px] text-foreground-muted">
        <UserRound size={12} />
        {state.business.name} · records stay in this browser
      </p>
    </div>
  );
}

export function CustomersView() {
  const { state, plan, focusCustomerId, selectCustomer } = useWorkspace();

  const [query, setQuery] = useState("");

  const rows = useMemo<CustomerRow[]>(() => {
    const q = query.trim().toLowerCase();
    return knownCustomers(state)
      .filter(
        (customer) =>
          !q ||
          customer.name.toLowerCase().includes(q) ||
          customer.handle.toLowerCase().includes(q) ||
          (customer.city ?? "").toLowerCase().includes(q)
      )
      .map((customer) => ({ customer, profile: customerProfile(state, customer) }))
      .sort((a, b) =>
        (b.profile.history.lastSeenAt ?? "").localeCompare(
          a.profile.history.lastSeenAt ?? ""
        )
      );
  }, [state, query]);

  const selected = rows.find((row) => row.customer.id === focusCustomerId) ?? rows[0] ?? null;

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] lg:h-screen overflow-hidden">
      <div
        className={`w-full md:w-80 lg:w-96 shrink-0 border-r border-border bg-surface flex-col overflow-hidden ${
          focusCustomerId ? "hidden md:flex" : "flex"
        }`}
      >
        <div className="border-b border-border-subtle px-4 pb-3 pt-4">
          <div className="flex items-center gap-2">
            <Users size={18} className="text-accent-text" />
            <h1 className="text-base font-bold text-foreground-primary">Customers</h1>
            <Badge variant="outline" className="ml-auto">
              {plan.name}
            </Badge>
          </div>

          <div className="mt-2">
            <WorkspaceTabs />
          </div>

          <p className="mt-2 text-[11px] leading-relaxed text-foreground-muted">
            One profile per person: identity, threads, enquiries, leads and the touchpoints that
            produced them.
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-foreground-muted">
            <span>
              Customers <span className="font-semibold text-foreground-primary">{rows.length}</span>
            </span>
            <span>
              Threads{" "}
              <span className="font-semibold text-foreground-primary">
                {scopedConversations(state).length}/{plan.limits.conversations}
              </span>
            </span>
          </div>

          <div className="mt-3 relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-foreground-muted"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search customers"
              placeholder="Search name, handle or city"
              className="w-full rounded-xl border border-border bg-surface-raised py-2 pl-9 pr-3 text-xs text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/30"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {rows.length === 0 && (
            <div className="px-4 py-10 text-center">
              <Users size={24} className="mx-auto mb-2 text-border-strong" />
              <p className="text-xs font-semibold text-foreground-primary">
                {query ? "No customer matches this search" : "No customer profiles yet"}
              </p>
              <p className="mx-auto mt-1 max-w-[16rem] text-[11px] leading-relaxed text-foreground-muted">
                {query
                  ? "Clear the search to see every customer known to this business."
                  : "A profile appears once an enquiry is matched to a conversation in the Inbox."}
              </p>
              {query && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-3"
                  onClick={() => setQuery("")}
                >
                  Clear search
                </Button>
              )}
            </div>
          )}
          {rows.map((row) => (
            <CustomerRowCard
              key={row.customer.id}
              row={row}
              active={selected?.customer.id === row.customer.id}
              onSelect={() => selectCustomer(row.customer.id)}
            />
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-border-subtle px-4 py-2">
          <span className="text-[10px] text-foreground-muted">
            Stored in this browser · {plan.name} plan
          </span>
        </div>
      </div>

      <div
        className={`min-w-0 flex-1 flex-col overflow-y-auto bg-canvas/20 ${
          focusCustomerId ? "flex" : "hidden md:flex"
        }`}
      >
        {!selected ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-20 px-4">
            <Users size={30} className="mb-3 text-border-strong" />
            <p className="text-sm font-semibold text-foreground-primary">No customer selected</p>
            <p className="mt-1 max-w-sm text-xs text-foreground-muted">
              Pick a customer to see their threads, leads and the touchpoint each enquiry came from.
            </p>
          </div>
        ) : (
          <CustomerDetail row={selected} />
        )}
      </div>
    </div>
  );
}
