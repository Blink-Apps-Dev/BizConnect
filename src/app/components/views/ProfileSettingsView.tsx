"use client";

import { useState } from "react";
import {
  Store,
  Briefcase,
  Code2,
  Compass,
  Pencil,
  Clock,
  CreditCard,
  Shield,
  Inbox,
  Target,
  Activity,
  BookOpen,
  RotateCcw,
  Check,
  Sparkles,
  ChevronRight,
  Smartphone,
  Globe,
  Plug,
  LineChart,
} from "lucide-react";
import { useApp, type Role, formatHours } from "@/app/context/AppContext";
import { useWorkspace } from "@/lib/workspace/store";
import { cn } from "@/lib/utils";
import { Card, Button, Badge } from "@/components/ui";
import { AccountSettingsCard } from "@/app/components/account/AccountSettingsCard";
import { PLANS, PLAN_ORDER } from "@/lib/billing/plans";

const ROLES: { value: Role; label: string; icon: typeof Store; desc: string }[] = [
  { value: "Small Business / Retail", label: "Small Business / Retail", icon: Store, desc: "Store hours, inventory tools, offline AI agent" },
  { value: "Startup Founder", label: "Startup Founder", icon: Briefcase, desc: "Team management, hiring tools, investor outreach" },
  { value: "App Developer", label: "App Developer", icon: Code2, desc: "Portfolio showcase, marketplace submissions, dev tools" },
  { value: "Explorer", label: "Explorer", icon: Compass, desc: "Browse, discover, and upgrade when ready" },
  { value: "Other", label: "Other (Custom)", icon: Pencil, desc: "Set a custom role label" },
];

const PAYMENT_METHODS = [
  { id: "pm1", type: "UPI", label: "Google Pay · 98765****12", icon: Smartphone, primary: true },
  { id: "pm2", type: "Card", label: "Visa · ****4521", icon: CreditCard, primary: false },
];

export function ProfileSettingsView() {
  const {
    currentPersona,
    activeRole,
    setActiveRole,
    customRoleLabel,
    setCustomRoleLabel,
    storeHours,
    setStoreHours,
    tier,
    setTier,
    accountMode,
    switchStoreAccount,
    resetDemo,
    formatHours: fmt,
    reOpenOnboarding,
    setActiveView,
  } = useApp();
  const { resetWorkspace } = useWorkspace();

  const [hoursOpen, setHoursOpen] = useState(false);
  const [openTime, setOpenTime] = useState(storeHours.open);
  const [closeTime, setCloseTime] = useState(storeHours.close);
  const [flexible, setFlexible] = useState(storeHours.close === "flexible");

  const activeRoleData = ROLES.find((r) => r.value === activeRole);

  function saveHours() {
    setStoreHours({
      open: openTime,
      close: flexible ? "flexible" : closeTime,
    });
    setHoursOpen(false);
  }

  function handleResetDemo() {
    // The Community shell and the workspace use separate storage keys, so a
    // complete demo reset must clear/reseed both.
    resetDemo();
    resetWorkspace();
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      {/* Real personal account. Renders a clear demo notice in local mode. */}
      <AccountSettingsCard />

      {/* Boundary between account data and demo-only workspace settings */}
      <div className="pt-1">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
            Demo workspace settings
          </p>
          <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
        </div>
        <p className="text-[11px] text-slate-500 mt-1">
          The role, hours, tier and payment controls below are demo previews.
          They stay in this browser and never change your account.
        </p>
      </div>

      {/* Profile Card */}
      <Card className="p-6">
        <div className="flex items-start gap-4 mb-5">
          <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-100 shrink-0">
            <img
              src={currentPersona.avatar ?? ""}
              alt={currentPersona.name}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif]">
              {currentPersona.name}
            </h2>
            <p className="text-sm text-slate-500">{currentPersona.handle}</p>
            <Badge variant="outline" className="mt-1.5">
              {activeRole}
            </Badge>
          </div>
        </div>

        {/* Role switcher */}
        <div className="mb-5">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
            Your Role
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ROLES.map((r) => {
              const Icon = r.icon;
              const active = activeRole === r.value;
              return (
                <button
                  key={r.value}
                  onClick={() => setActiveRole(r.value)}
                  className={cn(
                    "flex items-start gap-3 p-3 rounded-xl border text-left transition-all",
                    active
                      ? "bg-[#EEF2FF] border-[#4F46E5]/30 ring-1 ring-[#4F46E5]/20"
                      : "bg-white border-slate-200 hover:bg-slate-50"
                  )}
                >
                  <div
                    className={cn(
                      "w-9 h-9 rounded-lg flex items-center justify-center shrink-0",
                      active ? "bg-[#4F46E5]/10" : "bg-slate-100"
                    )}
                  >
                    <Icon
                      size={16}
                      className={active ? "text-[#4F46E5]" : "text-slate-400"}
                    />
                  </div>
                  <div className="min-w-0">
                    <p
                      className={cn(
                        "text-sm font-medium",
                        active ? "text-[#4F46E5]" : "text-[#0F172A]"
                      )}
                    >
                      {r.label}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {r.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {activeRole === "Other" && (
            <input
              value={customRoleLabel}
              onChange={(e) => setCustomRoleLabel(e.target.value)}
              placeholder="Enter your custom role"
              className="w-full mt-3 px-3 py-2 text-sm border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400"
            />
          )}
        </div>

        {/* Store hours (visible for retail) */}
        {activeRole === "Small Business / Retail" && (
          <div className="mb-5">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Store Operating Hours
              </p>
              <button
                onClick={() => setHoursOpen(!hoursOpen)}
                className="text-xs text-[#4F46E5] font-medium hover:underline"
              >
                {hoursOpen ? "Cancel" : "Edit"}
              </button>
            </div>
            {hoursOpen ? (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <label className="text-[10px] text-slate-500 mb-1 block">
                      Opening time
                    </label>
                    <input
                      type="time"
                      value={openTime}
                      onChange={(e) => setOpenTime(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-[#0F172A]"
                    />
                  </div>
                  <div className="flex-1">
                    <label className="text-[10px] text-slate-500 mb-1 block">
                      Closing time
                    </label>
                    <input
                      type="time"
                      value={closeTime}
                      onChange={(e) => setCloseTime(e.target.value)}
                      disabled={flexible}
                      className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-[#0F172A] disabled:opacity-40"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={flexible}
                    onChange={(e) => setFlexible(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span className="text-xs text-slate-600">
                    Flexible / Other hours
                  </span>
                </label>
                <Button variant="primary" onClick={saveHours} className="w-full">
                  Save Hours
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl">
                <Clock size={14} className="text-slate-400" />
                <span className="text-sm text-[#0F172A]">
                  {fmt(storeHours)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Account switcher */}
        <div className="mb-5">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
            Account Mode
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => switchStoreAccount(null)}
              className={cn(
                "flex-1 py-2.5 rounded-xl text-sm font-medium border transition-all",
                accountMode === "personal"
                  ? "bg-[#EEF2FF] border-[#4F46E5]/30 text-[#4F46E5]"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
              )}
            >
              Personal Account
            </button>
            <button
              onClick={() => switchStoreAccount("store-boutique")}
              className={cn(
                "flex-1 py-2.5 rounded-xl text-sm font-medium border transition-all",
                accountMode === "store"
                  ? "bg-[#EEF2FF] border-[#4F46E5]/30 text-[#4F46E5]"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
              )}
            >
              Store / Company Page
            </button>
          </div>
        </div>
      </Card>

      {/* Tier Selection */}
      <Card className="p-6">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
          Subscription Tier
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {PLAN_ORDER.map((tierId) => {
            const t = PLANS[tierId];
            const current = tier === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTier(t.id)}
                className={cn(
                  "p-4 rounded-xl border text-left transition-all",
                  current
                    ? "bg-[#EEF2FF] border-[#4F46E5]/30 ring-1 ring-[#4F46E5]/20"
                    : "bg-white border-slate-200 hover:bg-slate-50"
                )}
              >
                <div className="flex items-center justify-between mb-2">
                  <p
                    className={cn(
                      "text-sm font-semibold",
                      current ? "text-[#4F46E5]" : "text-[#0F172A]"
                    )}
                  >
                    {t.name}
                  </p>
                  {current && (
                    <Check size={14} className="text-[#4F46E5]" />
                  )}
                </div>
                <p className="text-lg font-bold text-[#0F172A] mb-2">
                  {t.priceLabel}
                  {t.period !== "forever" && (
                    <span className="text-xs font-medium text-slate-400">
                      {t.period}
                    </span>
                  )}
                </p>
                <ul className="space-y-1">
                  {t.highlights.map((f) => (
                    <li
                      key={f}
                      className="text-[11px] text-slate-500 flex items-start gap-1"
                    >
                      <Check
                        size={10}
                        className="mt-0.5 shrink-0 text-[#10B981]"
                      />
                      {f}
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-400 mt-3">
          Prices, limits and features come from the one plan ladder in
          <code className="mx-1">src/lib/billing/plans.ts</code>. Changes apply to
          this local demo only — no payment is taken.
        </p>
      </Card>

      {/* Quick Access: Calendar, Notes, Reminders, Payments */}
      <Card className="p-6">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
          Workspace
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {[
            { icon: Inbox, label: "Business Inbox", desc: "Enquiries awaiting a reply", color: "bg-[#EEF2FF] text-[#4F46E5]", onSelect: () => setActiveView("inbox") },
            { icon: Target, label: "Leads & Notes", desc: "Pipeline and follow-up notes", color: "bg-[#F0FDF4] text-[#059669]", onSelect: () => setActiveView("leads") },
            { icon: Activity, label: "Activity Timeline", desc: "Recorded workspace events", color: "bg-[#FEF3C7] text-[#D97706]", onSelect: () => setActiveView("activity") },
            { icon: BookOpen, label: "Knowledge Centre", desc: "Products, services, policies & FAQs", color: "bg-[#ECFDF5] text-[#047857]", onSelect: () => setActiveView("knowledge") },
            { icon: Plug, label: "Social Connections", desc: "Platforms BizConnect can talk to", color: "bg-[#FEF3C7] text-[#B45309]", onSelect: () => setActiveView("social") },
            { icon: LineChart, label: "Financial Intelligence", desc: "Recorded sales, expenses and profit", color: "bg-[#F0FDF4] text-[#059669]", onSelect: () => setActiveView("finance") },
            { icon: CreditCard, label: "Payment Methods", desc: "Saved demo payment methods", color: "bg-[#F5F3FF] text-[#7C3AED]", onSelect: () => document.getElementById("payment-methods")?.scrollIntoView({ behavior: "smooth", block: "start" }) },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                onClick={item.onSelect}
                className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition-colors text-left"
              >
                <div
                  className={cn(
                    "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                    item.color
                  )}
                >
                  <Icon size={18} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#0F172A]">
                    {item.label}
                  </p>
                  <p className="text-[10px] text-slate-500">{item.desc}</p>
                </div>
                <ChevronRight size={14} className="text-slate-300 shrink-0 ml-auto" />
              </button>
            );
          })}
        </div>
      </Card>

      {/* Payment Methods */}
      <div id="payment-methods" className="scroll-mt-20">
        <Card className="p-6">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Payment Methods
            </p>
            <span className="text-[10px] text-slate-400">
              Demo cards only — no real payments
            </span>
          </div>
          <div className="space-y-2">
            {PAYMENT_METHODS.map((pm) => {
            const Icon = pm.icon;
            return (
              <div
                key={pm.id}
                className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-white"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center">
                  <Icon size={18} className="text-slate-500" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[#0F172A]">{pm.label}</p>
                  <p className="text-[10px] text-slate-500">{pm.type}</p>
                </div>
                {pm.primary && (
                  <Badge variant="outline" className="text-[10px]">
                    <Shield size={10} className="mr-1" />
                    Protected
                  </Badge>
                )}
              </div>
            );
            })}
          </div>
        </Card>
      </div>

      {/* Localization */}
      <Card className="p-6">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
          Region & Language
        </p>
        <div className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-white">
          <Globe size={18} className="text-slate-400" />
          <div>
            <p className="text-sm font-medium text-[#0F172A]">India (IN)</p>
            <p className="text-[10px] text-slate-500">
              INR (₹) pricing · English · Protected Payment
            </p>
          </div>
        </div>
      </Card>

      {/* Reset Demo */}
      <div className="flex gap-3">
        <button
          onClick={handleResetDemo}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 transition-colors"
        >
          <RotateCcw size={14} />
          Reset Demo
        </button>
        <button
          onClick={reOpenOnboarding}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 transition-colors"
        >
          <Sparkles size={14} />
          Replay Onboarding
        </button>
      </div>
    </div>
  );
}
