"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Check,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useApp, type ViewId } from "@/app/context/AppContext";
import { PLANS, PLAN_ORDER, type Tier } from "@/lib/billing/plans";
import { useWorkspace } from "@/lib/workspace/store";
import { formatRelative } from "@/lib/domain/format";
import { PLATFORM_LABELS, type Platform } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { Avatar, Modal } from "@/components/ui";

/* ------------------------------------------------------------------ */
/* Presentation only. Limits and prices are derived from the canonical  */
/* plan ladder; availability statements describe the current local demo. */
/* ------------------------------------------------------------------ */

const PLAN_DISPLAY: Record<
  Tier,
  { status: string; statusTone: string; note: string }
> = {
  free: {
    status: "Available in demo",
    statusTone: "border-success-border bg-success-soft text-success-text",
    note: "All core workspace surfaces and its enforced quotas are active.",
  },
  pro: {
    status: "Local entitlement demo",
    statusTone: "border-accent/30 bg-accent-soft text-accent-text",
    note: "Raises the same local limits and unlocks the model switcher.",
  },
  premium: {
    status: "Preview entitlements",
    statusTone: "border-warning-border bg-warning-soft text-warning-text",
    note: "Some advertised capabilities remain architecture-only and are labelled below.",
  },
};

const SEARCH_CONTEXT: Partial<
  Record<ViewId, { label: string; placeholder: string; description: string }>
> = {
  feed: {
    label: "Search the business feed",
    placeholder: "Search posts, authors or hashtags…",
    description: "Filters feed posts by caption, author or hashtag.",
  },
  marketplace: {
    label: "Search Marketplace",
    placeholder: "Search Marketplace items or tags…",
    description: "Filters Marketplace items by name, description or tag.",
  },
  leads: {
    label: "Search leads",
    placeholder: "Search leads, contacts or notes…",
    description:
      "Filters leads when the Leads screen's own search field is empty.",
  },
  knowledge: {
    label: "Search Knowledge",
    placeholder: "Search products, services or policies…",
    description:
      "Filters Knowledge records when the Knowledge screen's own search field is empty.",
  },
};

function featureLabel(
  feature: "modelSwitcher" | "subAgents" | "autoResponder" | "advancedAnalytics" | "multiBusiness",
  enabled: boolean
): { label: string; tone: string } {
  if (feature === "modelSwitcher")
    return enabled
      ? { label: "Model switcher · Included", tone: "text-success-text" }
      : { label: "Model switcher · Upgrade in demo", tone: "text-foreground-faint" };
  if (feature === "autoResponder")
    return enabled
      ? { label: "Auto-responder · Beta", tone: "text-warning-text" }
      : { label: "Auto-responder · Not available", tone: "text-foreground-faint" };
  if (feature === "subAgents")
    return enabled
      ? { label: "Sub-agent preview · Limited", tone: "text-warning-text" }
      : { label: "Sub-agent preview · Not available", tone: "text-foreground-faint" };
  if (feature === "advancedAnalytics")
    return enabled
      ? { label: "Advanced analytics · Not built", tone: "text-warning-text" }
      : { label: "Advanced analytics · Not available", tone: "text-foreground-faint" };
  return enabled
    ? { label: "Multi-business · Not built", tone: "text-warning-text" }
    : { label: "Multi-business · Not available", tone: "text-foreground-faint" };
}

export function Header() {
  const {
    searchQuery,
    setSearchQuery,
    tier,
    setTier,
    plan,
    activeView,
    setActiveView,
  } = useApp();

  /* Notifications are derived from real workspace events — no static seed. */
  const {
    state,
    notifications,
    unreadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    selectConversation,
    selectLead,
    selectCustomer,
  } = useWorkspace();

  const [notifOpen, setNotifOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const unreadCount = unreadNotifications;
  const searchContext = SEARCH_CONTEXT[activeView];
  const searchAvailable = Boolean(searchContext);

  useEffect(() => {
    if (!searchAvailable && searchQuery) setSearchQuery("");
  }, [activeView, searchAvailable, searchQuery, setSearchQuery]);

  const openNotification = (id: string) => {
    const notification = notifications.find((row) => row.id === id);
    markNotificationRead(id);
    if (!notification) return;
    if (notification.conversationId) {
      selectConversation(notification.conversationId);
      setActiveView("inbox");
      return;
    }
    if (notification.leadId) {
      selectLead(notification.leadId);
      setActiveView("leads");
      return;
    }
    if (notification.customerId) {
      selectCustomer(notification.customerId);
      setActiveView("customers");
    }
  };

  useEffect(() => {
    if (!notifOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (notifRef.current?.contains(event.target as Node)) return;
      setNotifOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotifOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [notifOpen]);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-surface/96 backdrop-blur-xl">
        <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-4">
          <div className="relative min-w-0 flex-1 max-w-md">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-foreground-faint"
            />
            <input
              value={searchAvailable ? searchQuery : ""}
              onChange={(event) => setSearchQuery(event.target.value)}
              aria-label={searchContext?.label ?? "Search unavailable on this screen"}
              aria-description={
                searchContext?.description ?? "This screen has no search."
              }
              title={searchAvailable ? undefined : "This screen has no search."}
              placeholder={searchContext?.placeholder ?? "No search on this screen"}
              disabled={!searchAvailable}
              className="h-9 w-full rounded-xl border border-border bg-surface-sunken pl-9 pr-9 text-sm text-foreground-primary placeholder:text-foreground-faint focus:border-accent/50 focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-60"
            />
            {searchAvailable && searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-foreground-faint transition-colors hover:bg-surface-raised hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((value) => !value)}
                aria-haspopup="dialog"
                aria-expanded={notifOpen}
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
                className={cn(
                  "relative rounded-xl p-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  notifOpen
                    ? "bg-accent-soft text-accent-text"
                    : "text-foreground-muted hover:bg-surface-raised hover:text-foreground-primary"
                )}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <section
                  role="dialog"
                  aria-label="Workspace notifications"
                  className="fixed inset-x-3 top-[3.75rem] z-50 max-h-[70vh] overflow-hidden rounded-xl border border-border bg-surface shadow-floating md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-80"
                >
                  <div className="flex items-center justify-between border-b border-border px-4 py-3">
                    <p className="text-sm font-semibold text-foreground-primary">
                      Notifications
                    </p>
                    <button
                      type="button"
                      onClick={() => markAllNotificationsRead()}
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-accent-text transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                    >
                      Mark all read
                    </button>
                  </div>

                  <div className="max-h-[18rem] overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-8 text-center text-xs leading-relaxed text-foreground-muted">
                        Nothing yet. Notifications appear when an enquiry, reply
                        or lead changes in the workspace.
                      </p>
                    ) : (
                      notifications.map((notification) => {
                        const conversation = notification.conversationId
                          ? state.conversations.find(
                              (row) => row.id === notification.conversationId
                            )
                          : null;
                        const platform = (conversation?.platform ??
                          "web") as Platform;
                        return (
                          <button
                            key={notification.id}
                            type="button"
                            onClick={() => {
                              openNotification(notification.id);
                              setNotifOpen(false);
                            }}
                            className="flex w-full items-start gap-3 border-b border-border-subtle px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/45"
                          >
                            <Avatar
                              name={
                                conversation?.customer.name ?? state.business.name
                              }
                              src={conversation?.customer.avatarUrl ?? null}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm leading-snug font-semibold text-foreground-primary">
                                {notification.title}
                              </p>
                              {notification.detail && (
                                <p className="mt-0.5 truncate text-xs text-foreground-muted">
                                  {notification.detail}
                                </p>
                              )}
                              <p className="mt-1 text-[10px] text-foreground-faint">
                                {formatRelative(notification.at)} ·{" "}
                                {notification.conversationId
                                  ? PLATFORM_LABELS[platform]
                                  : notification.leadId
                                    ? "Lead"
                                    : "Workspace"}
                              </p>
                            </div>
                            {notification.unread && (
                              <span
                                className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent"
                                aria-label="Unread"
                              />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      setActiveView("activity");
                    }}
                    className="w-full border-t border-border px-4 py-2.5 text-sm font-semibold text-accent-text transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/45"
                  >
                    View all activity
                  </button>
                </section>
              )}
            </div>

            <button
              type="button"
              onClick={() => setPricingOpen(true)}
              className="hidden items-center gap-1.5 rounded-xl border border-border bg-surface-raised px-2.5 py-1.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-accent/40 hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 sm:inline-flex"
            >
              <Sparkles size={13} className="text-accent-text" />
              <span>Demo</span>
              <span aria-hidden="true">·</span>
              <span>{plan.name}</span>
            </button>
          </div>
        </div>
      </header>

      <Modal
        isOpen={pricingOpen}
        onClose={() => setPricingOpen(false)}
        className="max-w-4xl"
      >
        <div className="p-5 sm:p-6">
          <div className="mb-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent-text">
              Local demo entitlements
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-foreground-primary">
              Choose a plan to preview
            </h2>
            <p className="mt-1 text-sm text-foreground-muted">
              Selecting a tier changes local quotas only. Prices are proposed;
              billing is not connected and no subscription is activated.
            </p>
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            {PLAN_ORDER.map((tierId) => {
              const candidate = PLANS[tierId];
              const display = PLAN_DISPLAY[tierId];
              const current = tier === tierId;
              return (
                <section
                  key={candidate.id}
                  aria-label={`${candidate.name} plan`}
                  className={cn(
                    "flex flex-col rounded-2xl border bg-surface-raised p-4",
                    current
                      ? "border-accent/45 ring-1 ring-accent/20"
                      : "border-border"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-lg font-bold text-foreground-primary">
                        {candidate.name}
                      </p>
                      <p className="mt-1 text-xs text-foreground-muted">
                        {candidate.tagline}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "rounded-full border px-2 py-1 text-[10px] font-bold",
                        display.statusTone
                      )}
                    >
                      {display.status}
                    </span>
                  </div>

                  <p className="mt-4 text-2xl font-bold text-foreground-primary">
                    {candidate.priceLabel}
                    <span className="ml-1 text-sm font-medium text-foreground-muted">
                      {candidate.period}
                    </span>
                  </p>
                  <p className="mt-1 text-[10px] text-foreground-faint">
                    Proposed price · no payment taken
                  </p>

                  <dl className="mt-4 grid grid-cols-3 gap-2 border-y border-border py-3 text-center">
                    {[
                      { label: "AI/day", value: candidate.limits.aiDraftsPerDay },
                      { label: "Leads", value: candidate.limits.activeLeads },
                      {
                        label: "Threads",
                        value: candidate.limits.conversations,
                      },
                    ].map((metric) => (
                      <div key={metric.label}>
                        <dt className="text-[9px] uppercase tracking-wide text-foreground-faint">
                          {metric.label}
                        </dt>
                        <dd className="text-sm font-bold text-foreground-primary">
                          {metric.value.toLocaleString("en-IN")}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <ul className="mt-3 min-h-24 flex-1 space-y-1.5">
                    {Object.entries(candidate.features).map(
                      ([feature, enabled]) => {
                        const label = featureLabel(
                          feature as
                            | "modelSwitcher"
                            | "subAgents"
                            | "autoResponder"
                            | "advancedAnalytics"
                            | "multiBusiness",
                          enabled
                        );
                        return (
                          <li
                            key={feature}
                            className={cn(
                              "flex items-start gap-1.5 text-[11px] leading-relaxed",
                              label.tone
                            )}
                          >
                            {enabled ? (
                              <Check size={11} className="mt-1 shrink-0" />
                            ) : (
                              <X size={11} className="mt-1 shrink-0" />
                            )}
                            {label.label}
                          </li>
                        );
                      }
                    )}
                  </ul>

                  <button
                    type="button"
                    onClick={() => {
                      if (current) return;
                      setTier(tierId);
                      setPricingOpen(false);
                    }}
                    disabled={current}
                    className={cn(
                      "mt-4 w-full rounded-xl px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                      current
                        ? "cursor-default border border-border text-foreground-faint"
                        : "border border-border bg-surface text-foreground-primary hover:border-accent/40 hover:text-accent-text"
                    )}
                  >
                    {current ? "Current demo plan" : `Preview ${candidate.name}`}
                  </button>
                  <p className="mt-2 text-[10px] leading-relaxed text-foreground-faint">
                    {display.note}
                  </p>
                </section>
              );
            })}
          </div>

          <p className="mt-4 text-center text-[11px] leading-relaxed text-foreground-muted">
            Core workspace, Leads, Customers, Knowledge, Activity, Finance and
            Finance AI are local demo surfaces. External channels, billing and
            multi-business administration are not connected.
          </p>
        </div>
      </Modal>
    </>
  );
}
