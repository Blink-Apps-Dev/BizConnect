"use client";

import { useState, useRef, useEffect } from "react";
import {
  Search,
  Bell,
  Phone,
  Mic,
  Sparkles,
  X,
  Check,
  ArrowUpRight,
  Video,
  PhoneIncoming,
  PhoneMissed,
} from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { PLANS, PLAN_ORDER, type Tier } from "@/lib/billing/plans";
import { useWorkspace } from "@/lib/workspace/store";
import { formatRelative } from "@/lib/domain/format";
import { PLATFORM_LABELS, type Platform } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { Avatar, Button, Modal } from "@/components/ui";

/* ------------------------------------------------------------------ */
/* Presentation styles only — prices, limits and features come from    */
/* the canonical plan ladder in src/lib/billing/plans.ts.              */
/* ------------------------------------------------------------------ */

const PLAN_STYLES: Record<
  Tier,
  { color: string; border: string; badge: string }
> = {
  free: {
    color: "from-slate-100 to-slate-50",
    border: "border-slate-200",
    badge: "bg-slate-200 text-slate-700",
  },
  pro: {
    color: "from-[#EEF2FF] to-[#E0E7FF]",
    border: "border-[#4F46E5]/30",
    badge: "bg-[#4F46E5] text-white",
  },
  premium: {
    color: "from-[#F5F3FF] to-[#EDE9FE]",
    border: "border-[#7C3AED]/30",
    badge: "bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] text-white",
  },
};

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

export function Header() {
  const {
    searchQuery,
    setSearchQuery,
    callHistory,
    tier,
    setTier,
    plan,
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
  const [callsOpen, setCallsOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const callsRef = useRef<HTMLDivElement>(null);

  const unreadCount = unreadNotifications;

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

  /* Close dropdowns on outside click */
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node))
        setNotifOpen(false);
      if (callsRef.current && !callsRef.current.contains(e.target as Node))
        setCallsOpen(false);
    };
    if (notifOpen || callsOpen) {
      document.addEventListener("mousedown", handler);
      return () => document.removeEventListener("mousedown", handler);
    }
  }, [notifOpen, callsOpen]);

  return (
    <>
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200">
        <div className="flex items-center h-14 px-4 gap-3">
          {/* Search */}
          <div className="flex-1 min-w-0 max-w-md relative">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search posts, apps, developers…"
              className="w-full pl-9 pr-10 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 focus:border-[#4F46E5]/50 transition-all"
            />
            <button
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-slate-100 transition-colors"
              title="Voice search"
            >
              <Mic size={14} className="text-slate-400" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Notification bell */}
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  setCallsOpen(false);
                }}
                className={cn(
                  "relative p-2 rounded-xl transition-all duration-150",
                  notifOpen
                    ? "bg-[#EEF2FF] text-[#4F46E5]"
                    : "hover:bg-slate-50 text-slate-500"
                )}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="fixed inset-x-3 top-[3.75rem] z-50 max-h-[70vh] overflow-hidden bg-white border border-slate-200 rounded-xl shadow-lg md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-80 md:max-h-none">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                    <p className="text-sm font-semibold text-[#0F172A]">
                      Notifications
                    </p>
                    <button
                      onClick={() => markAllNotificationsRead()}
                      className="text-xs text-[#4F46E5] font-medium hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-50">
                    {notifications.length === 0 && (
                      <p className="px-4 py-6 text-center text-xs text-slate-400">
                        Nothing yet. Notifications appear when something happens in your
                        workspace — an enquiry, a recorded reply, a lead change.
                      </p>
                    )}
                    {notifications.map((n) => {
                      const conversation = n.conversationId
                        ? state.conversations.find((c) => c.id === n.conversationId)
                        : null;
                      const platform = (conversation?.platform ?? "web") as Platform;
                      return (
                        <button
                          key={n.id}
                          onClick={() => {
                            openNotification(n.id);
                            setNotifOpen(false);
                          }}
                          className="w-full flex items-start gap-3 px-4 py-3 hover:bg-slate-50 transition-colors text-left"
                        >
                          <Avatar
                            name={conversation?.customer.name ?? state.business.name}
                            src={conversation?.customer.avatarUrl ?? null}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-[#0F172A] leading-snug">
                              <span className="font-semibold">{n.title}</span>
                            </p>
                            {n.detail && (
                              <p className="text-xs text-slate-500 mt-0.5 truncate">
                                {n.detail}
                              </p>
                            )}
                            <p className="text-[11px] text-slate-400 mt-1">
                              {formatRelative(n.at)} ·{" "}
                              {n.conversationId
                                ? PLATFORM_LABELS[platform]
                                : n.leadId
                                  ? "Lead"
                                  : "Workspace"}
                            </p>
                          </div>
                          {n.unread && (
                            <span className="mt-2 w-2 h-2 rounded-full bg-[#4F46E5] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    onClick={() => {
                      setNotifOpen(false);
                      setActiveView("activity");
                    }}
                    className="w-full px-4 py-2.5 text-sm font-medium text-[#4F46E5] hover:bg-[#EEF2FF] border-t border-slate-100 transition-colors"
                  >
                    View all activity
                  </button>
                </div>
              )}
            </div>

            {/* Calls drawer */}
            <div className="relative" ref={callsRef}>
              <button
                onClick={() => {
                  setCallsOpen(!callsOpen);
                  setNotifOpen(false);
                }}
                className={cn(
                  "p-2 rounded-xl transition-all duration-150",
                  callsOpen
                    ? "bg-[#EEF2FF] text-[#4F46E5]"
                    : "hover:bg-slate-50 text-slate-500"
                )}
              >
                <Phone size={18} />
              </button>
              {callsOpen && (
                <div className="fixed inset-x-3 top-[3.75rem] z-50 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-72">
                  <div className="px-4 py-3 border-b border-slate-100">
                    <p className="text-sm font-semibold text-[#0F172A]">
                      Recent Calls
                    </p>
                  </div>
                  <div className="max-h-60 overflow-y-auto divide-y divide-slate-50">
                    {callHistory.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center gap-3 px-4 py-3"
                      >
                        <Avatar
                          name={c.name}
                          src={c.avatar}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[#0F172A] truncate">
                            {c.name}
                          </p>
                          <p className="text-xs text-slate-500">{c.when}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          {c.missed ? (
                            <PhoneMissed
                              size={14}
                              className="text-[#EF4444]"
                            />
                          ) : c.type === "video" ? (
                            <Video size={14} className="text-slate-400" />
                          ) : (
                            <PhoneIncoming
                              size={14}
                              className="text-[#10B981]"
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Pro badge */}
            <button
              onClick={() => setPricingOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] text-white text-xs font-semibold shadow-sm hover:shadow-md transition-shadow"
            >
              <Sparkles size={13} />
              BizConnect {plan.name}
            </button>
          </div>
        </div>
      </header>

      {/* Pricing Modal */}
      <Modal
        isOpen={pricingOpen}
        onClose={() => setPricingOpen(false)}
        className="max-w-3xl"
      >
        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-['Plus_Jakarta_Sans',sans-serif] text-xl font-bold text-[#0F172A]">
                Choose your plan
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Unlock the full BizConnect experience
              </p>
            </div>
            <button
              onClick={() => setPricingOpen(false)}
              className="p-2 hover:bg-slate-100 rounded-xl transition-colors"
            >
              <X size={18} className="text-slate-400" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {PLAN_ORDER.map((tierId) => {
              const t = PLANS[tierId];
              const styles = PLAN_STYLES[t.id];
              const current = tier === t.id;
              return (
                <div
                  key={t.id}
                  className={cn(
                    "relative rounded-2xl border p-5 flex flex-col",
                    `bg-gradient-to-b ${styles.color}`,
                    styles.border,
                    t.highlight && "ring-2 ring-[#4F46E5]/30 shadow-lg"
                  )}
                >
                  {t.highlight && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-[#4F46E5] text-white text-[11px] font-semibold">
                      Most Popular
                    </span>
                  )}
                  <span
                    className={cn(
                      "inline-block w-fit px-2.5 py-0.5 rounded-full text-[11px] font-semibold mb-3",
                      styles.badge
                    )}
                  >
                    {t.name}
                  </span>
                  <p className="font-['Plus_Jakarta_Sans',sans-serif] text-3xl font-bold text-[#0F172A]">
                    {t.priceLabel}
                  </p>
                  <p className="text-xs text-slate-500 mb-4">
                    {t.period}
                    {t.yearlyLabel && (
                      <span className="ml-1 text-[#10B981] font-medium">
                        ({t.yearlyLabel})
                      </span>
                    )}
                  </p>
                  <ul className="space-y-2 flex-1 mb-4">
                    {t.highlights.map((f) => (
                      <li
                        key={f}
                        className="flex items-start gap-2 text-sm text-slate-700"
                      >
                        <Check
                          size={14}
                          className="mt-0.5 shrink-0 text-[#10B981]"
                        />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <button
                    onClick={() => {
                      if (current) return;
                      setTier(t.id);
                      setPricingOpen(false);
                    }}
                    disabled={current}
                    className={cn(
                      "w-full py-2.5 rounded-xl text-sm font-semibold transition-all",
                      current
                        ? "bg-white border border-slate-200 text-slate-400 cursor-default"
                        : t.highlight
                          ? "bg-[#4F46E5] text-white hover:bg-[#4338CA]"
                          : "bg-white border border-slate-200 text-[#0F172A] hover:bg-slate-50"
                    )}
                  >
                    {current ? "Current Plan" : `Switch to ${t.name}`}
                  </button>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400 mt-4 text-center">
            Plan changes are saved in this local demo only. No payment is taken
            and no subscription is activated.
          </p>
        </div>
      </Modal>
    </>
  );
}
