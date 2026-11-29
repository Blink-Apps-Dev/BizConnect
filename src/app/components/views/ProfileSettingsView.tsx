"use client";

import { useId, useState } from "react";
import {
  Activity,
  BookOpen,
  Briefcase,
  ChevronRight,
  Clock,
  Code2,
  Compass,
  CreditCard,
  Globe,
  Inbox,
  LineChart,
  Pencil,
  Plug,
  RotateCcw,
  Shield,
  Sparkles,
  Store,
  Target,
  UserRound,
} from "lucide-react";
import { useApp, type Role, formatHours } from "@/app/context/AppContext";
import { useWorkspace } from "@/lib/workspace/store";
import { cn } from "@/lib/utils";
import { Badge, Button, Card, Modal, Pill } from "@/components/ui";
import { AccountSettingsCard } from "@/app/components/account/AccountSettingsCard";
import { PLANS, PLAN_ORDER, type PlanFeatures } from "@/lib/billing/plans";
import { validateHours } from "@/lib/domain/hours";

const ROLES: { value: Role; label: string; icon: typeof Store; desc: string }[] = [
  { value: "Small Business / Retail", label: "Small Business / Retail", icon: Store, desc: "Sample retail workflow and store hours" },
  { value: "Startup Founder", label: "Startup Founder", icon: Briefcase, desc: "Sample founder workspace" },
  { value: "App Developer", label: "App Developer", icon: Code2, desc: "Sample developer workspace" },
  { value: "Explorer", label: "Explorer", icon: Compass, desc: "Browse the demo without selecting a business role" },
  { value: "Other", label: "Other (Custom)", icon: Pencil, desc: "Add a local custom role label" },
];

const WORKSPACE_LINKS = [
  { id: "inbox", label: "Business Inbox", desc: "Enquiries and owner-approved replies", icon: Inbox },
  { id: "leads", label: "Leads", desc: "Pipeline and follow-up notes", icon: Target },
  { id: "customers", label: "Customers", desc: "Canonical customer history", icon: UserRound },
  { id: "knowledge", label: "Knowledge", desc: "Records used to ground drafts", icon: BookOpen },
  { id: "activity", label: "Activity", desc: "Events recorded in this workspace", icon: Activity },
  { id: "finance", label: "Finance", desc: "Demonstration or stored ledger", icon: LineChart },
  { id: "ai", label: "AI surfaces", desc: "Shared, owner, customer and templates", icon: Sparkles },
  { id: "social", label: "Connections", desc: "Integration status without OAuth claims", icon: Plug },
  { id: "marketplace", label: "Marketplace", desc: "Local listings, inquiries and cart", icon: Store },
  { id: "business", label: "Businesses", desc: "Hosted account businesses when signed in", icon: Briefcase },
] as const;

const FEATURE_READINESS = [
  {
    label: "Business Inbox, leads, customers, knowledge and activity",
    status: "Available",
    tone: "emerald" as const,
    detail: "Operates on local workspace records. Replies are recorded internally and never sent externally.",
  },
  {
    label: "Financial Intelligence",
    status: "Available",
    tone: "emerald" as const,
    detail: "Demonstration and stored ledgers remain separate; lead estimates are never counted as income.",
  },
  {
    label: "Real AI assistant",
    status: "Beta",
    tone: "amber" as const,
    detail: "Available only through the explicitly enabled loopback demo, with consent and free-only routing controls.",
  },
  {
    label: "Instagram, WhatsApp and Facebook posting",
    status: "Requires connection",
    tone: "slate" as const,
    detail: "No OAuth session, publishing connection or external message delivery is active.",
  },
  {
    label: "Payments and subscription checkout",
    status: "Coming soon",
    tone: "slate" as const,
    detail: "The tier selector changes local demo entitlements only. No card is charged and no billing provider is connected.",
  },
  {
    label: "Background agents, video rendering and app generation",
    status: "Coming soon",
    tone: "slate" as const,
    detail: "Template responses provide outlines only; no files, deployments or scheduled jobs are created.",
  },
] as const;

const FEATURE_LABELS: Record<keyof PlanFeatures, string> = {
  modelSwitcher: "AI model selection",
  subAgents: "Background sub-agents",
  autoResponder: "Automation run history",
  advancedAnalytics: "Advanced analytics",
  multiBusiness: "Multi-business workspace",
};

function featureTone(feature: keyof PlanFeatures, allowed: boolean): "emerald" | "amber" | "slate" {
  if (feature === "modelSwitcher" || feature === "advancedAnalytics") return "amber";
  if (feature === "subAgents" || feature === "multiBusiness") return allowed ? "amber" : "slate";
  return allowed ? "emerald" : "slate";
}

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
  const [hoursError, setHoursError] = useState<ReturnType<typeof validateHours>>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const hoursErrorId = useId();

  const activePlan = PLANS[tier];
  const openTimeInvalid =
    hoursError?.field === "open" || hoursError?.field === "range";
  const closeTimeInvalid =
    hoursError?.field === "close" || hoursError?.field === "range";

  function saveHours() {
    const error = validateHours(openTime, closeTime, flexible);
    setHoursError(error);
    if (error) return;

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
    setResetConfirmOpen(false);
  }

  return (
    <div className="mx-auto w-full max-w-5xl min-w-0 space-y-4 px-3 py-4 pb-24 sm:px-4 lg:pb-6">
      <AccountSettingsCard />

      <Card className="min-w-0 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-raised">
              <img
                src={currentPersona.avatar ?? ""}
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight text-foreground-primary">
                {currentPersona.name}
              </h2>
              <p className="mt-0.5 truncate text-xs text-foreground-muted">
                {currentPersona.handle} · {accountMode === "store" ? "Store page" : "Personal mode"} · {activePlan.name} demo plan
              </p>
            </div>
          </div>
          <Pill tone="slate">{activeRole}</Pill>
        </div>

        <p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
          Demo workspace settings
        </p>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className="min-w-0 space-y-2">
            <h3 className="text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
              Demo persona role
            </h3>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {ROLES.map(item => {
                const Icon = item.icon;
                const active = activeRole === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveRole(item.value)}
                    className={cn(
                      "flex min-w-0 items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                      active
                        ? "border-accent/45 bg-accent-soft text-accent-text"
                        : "border-border bg-surface-sunken text-foreground-secondary hover:border-border-strong hover:text-foreground-primary"
                    )}
                  >
                    <Icon size={15} className="mt-0.5 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold">{item.label}</span>
                      <span className="mt-0.5 block text-[10px] leading-relaxed text-foreground-muted">
                        {item.desc}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            {activeRole === "Other" && (
              <label className="block text-[11px] font-semibold text-foreground-secondary">
                Custom role label
                <input
                  value={customRoleLabel}
                  onChange={event => setCustomRoleLabel(event.target.value)}
                  maxLength={60}
                  placeholder="Enter a local role label"
                  className="mt-1 w-full rounded-xl border border-border bg-surface-sunken px-3 py-2 text-sm text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
                />
              </label>
            )}

            {activeRole === "Small Business / Retail" && (
              <div className="rounded-xl border border-border-subtle bg-surface-sunken p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-foreground-primary">
                    Local store hours
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setOpenTime(storeHours.open);
                      setCloseTime(storeHours.close === "flexible" ? "20:00" : storeHours.close);
                      setFlexible(storeHours.close === "flexible");
                      setHoursError(null);
                      setHoursOpen(value => !value);
                    }}
                  >
                    {hoursOpen ? "Cancel" : "Edit"}
                  </Button>
                </div>
                <p className="mt-1 text-[10px] leading-relaxed text-foreground-muted">
                  Local workspace profile settings only; no autonomous or external replies are scheduled.
                </p>
                {hoursOpen ? (
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[10px] font-semibold text-foreground-muted">
                        Opening
                        <input
                          type="time"
                          value={openTime}
                          onChange={event => {
                            setOpenTime(event.target.value);
                            setHoursError(null);
                          }}
                          aria-invalid={openTimeInvalid ? true : undefined}
                          aria-describedby={hoursError ? hoursErrorId : undefined}
                          className={cn(
                            "mt-1 w-full rounded-lg border bg-surface px-2 py-1.5 text-sm text-foreground-primary focus:outline-none focus:ring-2 focus:ring-accent/30",
                            openTimeInvalid
                              ? "border-danger focus:border-danger focus:ring-danger/30"
                              : "border-border"
                          )}
                        />
                      </label>
                      <label className="text-[10px] font-semibold text-foreground-muted">
                        Closing
                        <input
                          type="time"
                          value={closeTime}
                          disabled={flexible}
                          onChange={event => {
                            setCloseTime(event.target.value);
                            setHoursError(null);
                          }}
                          aria-invalid={closeTimeInvalid ? true : undefined}
                          aria-describedby={hoursError ? hoursErrorId : undefined}
                          className={cn(
                            "mt-1 w-full rounded-lg border bg-surface px-2 py-1.5 text-sm text-foreground-primary disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-accent/30",
                            closeTimeInvalid
                              ? "border-danger focus:border-danger focus:ring-danger/30"
                              : "border-border"
                          )}
                        />
                      </label>
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-foreground-secondary">
                      <input
                        type="checkbox"
                        checked={flexible}
                        onChange={event => {
                          setFlexible(event.target.checked);
                          setHoursError(null);
                        }}
                        className="h-4 w-4 accent-accent"
                      />
                      Flexible / other hours
                    </label>
                    {hoursError && (
                      <p
                        id={hoursErrorId}
                        role="alert"
                        className="text-[11px] leading-relaxed text-danger-text"
                      >
                        {hoursError.message}
                      </p>
                    )}
                    <Button type="button" size="xs" onClick={saveHours}>
                      Save hours
                    </Button>
                  </div>
                ) : (
                  <p className="mt-2 flex items-center gap-2 text-xs text-foreground-secondary">
                    <Clock size={13} className="text-foreground-muted" />
                    {fmt(storeHours)}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                aria-pressed={accountMode === "personal"}
                onClick={() => switchStoreAccount(null)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  accountMode === "personal"
                    ? "border-accent/45 bg-accent-soft text-accent-text"
                    : "border-border bg-surface-sunken text-foreground-secondary hover:text-foreground-primary"
                )}
              >
                Personal mode
              </button>
              <button
                type="button"
                aria-pressed={accountMode === "store"}
                onClick={() => switchStoreAccount("store-boutique")}
                className={cn(
                  "rounded-xl border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  accountMode === "store"
                    ? "border-accent/45 bg-accent-soft text-accent-text"
                    : "border-border bg-surface-sunken text-foreground-secondary hover:text-foreground-primary"
                )}
              >
                Store page mode
              </button>
            </div>
          </section>

          <section className="min-w-0 space-y-2">
            <h3 className="text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
              Workspace
            </h3>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {WORKSPACE_LINKS.map(item => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === "social") setActiveView("social");
                      else setActiveView(item.id);
                    }}
                    className="group flex min-w-0 items-center gap-2 rounded-xl border border-border bg-surface-sunken px-2.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                  >
                    <Icon size={15} className="shrink-0 text-accent-text" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-foreground-primary">
                        {item.label}
                      </span>
                      <span className="block truncate text-[10px] text-foreground-muted">
                        {item.desc}
                      </span>
                    </span>
                    <ChevronRight size={14} className="shrink-0 text-border-strong transition-transform group-hover:translate-x-0.5" />
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] leading-relaxed text-foreground-muted">
              These controls navigate to screens already present in the demo. No hidden workspace or hosted data is created by selecting one.
            </p>
          </section>
        </div>
      </Card>

      <section className="min-w-0 space-y-3" aria-labelledby="profile-plan-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="profile-plan-heading" className="text-base font-bold text-foreground-primary">
              Subscription preview
            </h2>
            <p className="mt-1 text-xs text-foreground-muted">
              Local entitlements only — this is not a payment page and no plan purchase is possible.
            </p>
          </div>
          <Pill tone={tier === "free" ? "slate" : tier === "pro" ? "indigo" : "violet"}>
            {activePlan.name} selected
          </Pill>
        </div>

        <div className="grid min-w-0 gap-2 sm:grid-cols-3">
          {PLAN_ORDER.map(tierId => {
            const plan = PLANS[tierId];
            const current = tier === tierId;
            return (
              <button
                key={plan.id}
                type="button"
                aria-pressed={current}
                onClick={() => setTier(plan.id)}
                className={cn(
                  "flex min-w-0 flex-col rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  current
                    ? "border-accent/50 bg-accent-soft"
                    : "border-border bg-surface hover:border-border-strong hover:bg-surface-raised"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-bold text-foreground-primary">{plan.name}</p>
                  {plan.highlight && <Pill tone="indigo">Most used</Pill>}
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-foreground-primary">
                  {plan.priceLabel}
                  {plan.period !== "forever" && (
                    <span className="ml-1 text-[10px] font-semibold text-foreground-muted">
                      {plan.period}
                    </span>
                  )}
                </p>
                <p className="mt-1 text-[10px] leading-relaxed text-foreground-muted">
                  {plan.tagline}
                </p>
                <dl className="mt-3 space-y-1 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-foreground-muted">Shared AI/day</dt>
                    <dd className="font-semibold tabular-nums text-foreground-secondary">
                      {plan.limits.aiDraftsPerDay}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-foreground-muted">Active leads</dt>
                    <dd className="font-semibold tabular-nums text-foreground-secondary">
                      {plan.limits.activeLeads}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-foreground-muted">Conversations</dt>
                    <dd className="font-semibold tabular-nums text-foreground-secondary">
                      {plan.limits.conversations}
                    </dd>
                  </div>
                </dl>
              </button>
            );
          })}
        </div>

        <Card className="min-w-0 p-4">
          <h3 className="text-sm font-bold text-foreground-primary">Feature availability</h3>
          <div className="mt-3 grid gap-2">
            {FEATURE_READINESS.map(feature => (
              <div
                key={feature.label}
                className="flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-xl border border-border-subtle bg-surface-sunken p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-foreground-primary">{feature.label}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-foreground-muted">
                    {feature.detail}
                  </p>
                </div>
                <Pill tone={feature.tone}>{feature.status}</Pill>
              </div>
            ))}
          </div>

          <div className="mt-4 border-t border-border-subtle pt-3">
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
              Entitlement ladder
            </h4>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-[11px] border-collapse">
                <caption className="sr-only">
                  Feature entitlements represented by the local Free, Pro and Premium demo plans
                </caption>
                <thead>
                  <tr className="text-foreground-muted">
                    <th scope="col" className="border-b border-border py-1.5 pr-3 font-semibold">
                      Capability
                    </th>
                    {PLAN_ORDER.map(tierId => (
                      <th key={tierId} scope="col" className="border-b border-border px-2 py-1.5 font-semibold">
                        {PLANS[tierId].name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(Object.keys(FEATURE_LABELS) as (keyof PlanFeatures)[]).map(feature => (
                    <tr key={feature} className="border-b border-border-subtle">
                      <th scope="row" className="py-2 pr-3 text-left font-medium text-foreground-secondary">
                        {FEATURE_LABELS[feature]}
                      </th>
                      {PLAN_ORDER.map(tierId => {
                        const allowed = PLANS[tierId].features[feature];
                        return (
                          <td key={`${feature}-${tierId}`} className="px-2 py-2">
                            <Pill tone={allowed ? featureTone(feature, allowed) : "slate"}>
                              {allowed
                                ? feature === "modelSwitcher"
                                  ? "Template preview"
                                  : feature === "advancedAnalytics"
                                    ? "Finance beta"
                                    : feature === "subAgents"
                                      ? "Preview only"
                                      : feature === "multiBusiness"
                                        ? "Hosted beta"
                                        : "Enforced"
                                : "Not included"}
                            </Pill>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-foreground-muted">
              Quotas are enforced in this local workspace. Capability labels describe what the
              demo actually does, not a production subscription promise.
            </p>
          </div>
        </Card>
      </section>

      <Card className="min-w-0 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-foreground-primary">Local demo controls</h2>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-foreground-muted">
              Reset restores both the Community and Business Inbox workspace local stores in this
              browser. Replay changes only the local onboarding state.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setResetConfirmOpen(true)}
            >
              <RotateCcw size={14} />
              Reset demo
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={reOpenOnboarding}>
              <Sparkles size={14} />
              Replay onboarding
            </Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge variant="warning">
            <Shield size={10} />
            Local browser data
          </Badge>
          <Badge variant="outline">
            <CreditCard size={10} />
            No billing provider
          </Badge>
          <Badge variant="outline">
            <Globe size={10} />
            India / English sample formatting
          </Badge>
        </div>
      </Card>

      <Modal
        isOpen={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Reset both local stores?"
        className="max-w-md"
      >
        <div className="p-5 sm:p-6">
          <p className="text-sm leading-relaxed text-foreground-secondary">
            This resets both local browser stores: Community and the Business Inbox
            workspace. Their local changes are cleared and demo data is restored.
            Nothing hosted is deleted.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setResetConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={handleResetDemo}>
              <RotateCcw size={14} />
              Reset local demo
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
