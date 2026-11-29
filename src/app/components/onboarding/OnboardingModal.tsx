"use client";

import React, { useId, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Sparkles,
  Store,
  Rocket,
  Code2,
  Compass,
  Clock,
  BadgeCheck,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button, TextInput } from "@/components/ui";
import {
  useApp,
  EMPTY_ANSWERS,
  formatHours,
  type OnboardingAnswers,
  type Role,
  type StoreHours,
} from "@/app/context/AppContext";
import { IMG } from "@/app/data/mockData";
import { cn } from "@/lib/utils";

const ROLES: {
  id: Role;
  label: string;
  description: string;
  icon: React.ElementType;
  avatar: string;
}[] = [
  {
    id: "Small Business / Retail",
    label: "Small Business / Retail",
    description: "Shops, cafés, salons & local stores",
    icon: Store,
    avatar: IMG.boutique,
  },
  {
    id: "Startup Founder",
    label: "Startup Founder",
    description: "Building a team & shipping fast",
    icon: Rocket,
    avatar: IMG.officeTeam,
  },
  {
    id: "App Developer",
    label: "App Developer",
    description: "Developers, designers & AI tinkerers",
    icon: Code2,
    avatar: IMG.codeDark,
  },
  {
    id: "Explorer",
    label: "Explorer",
    description: "Just browsing the ecosystem",
    icon: Compass,
    avatar: IMG.wellness,
  },
  {
    id: "Other",
    label: "Other (Custom)",
    description: "Agencies, freelancers, anything else",
    icon: Sparkles,
    avatar: IMG.bakery,
  },
];

const STORE_TYPES = ["Dressing / Apparel", "Electronics", "Food & Bakery", "Beauty & Salon", "Grocery"];
const SPECIALTIES = ["Web Apps", "Chatbots", "Mobile"];
const TEAM_SIZES = ["Just me", "2–5 people", "6–15 people", "15+ people"];

type Step = 1 | 2 | 3;

export function OnboardingModal() {
  const { onboardingDone, completeOnboarding } = useApp();
  const [step, setStep] = useState<Step>(1);
  const [role, setRole] = useState<Role | null>(null);
  const [customRole, setCustomRole] = useState("");
  const [branch1, setBranch1] = useState<string | null>(null);
  const [flexible, setFlexible] = useState(false);
  const [hours, setHours] = useState<StoreHours>({ open: "09:00", close: "20:00" });
  const [name, setName] = useState("");
  const customRoleId = useId();
  const displayNameId = useId();
  const hoursNoteId = useId();

  const reset = () => {
    setStep(1);
    setRole(null);
    setCustomRole("");
    setBranch1(null);
    setFlexible(false);
    setHours({ open: "09:00", close: "20:00" });
    setName("");
  };

  const branchQuestion = (() => {
    if (!role) return null;
    if (role === "Small Business / Retail")
      return { label: "What type of store do you run?", options: STORE_TYPES };
    if (role === "App Developer")
      return { label: "What's your building specialty?", options: SPECIALTIES };
    if (role === "Startup Founder")
      return { label: "How big is your team right now?", options: TEAM_SIZES };
    return null;
  })();

  const retailHoursQuestion = role === "Small Business / Retail";

  const handleFinish = () => {
    const answers: OnboardingAnswers = { ...EMPTY_ANSWERS, role };
    if (role === "Small Business / Retail") answers.storeType = branch1;
    else if (role === "App Developer") answers.builderSpecialty = branch1;
    else if (role === "Startup Founder") answers.teamSize = branch1;
    completeOnboarding(answers, {
      hours: retailHoursQuestion && !flexible ? hours : { open: "09:00", close: "flexible" },
      customRole: role === "Other" ? customRole.trim() : undefined,
      displayName: name,
    });
    reset();
  };

  const canNext =
    step === 1
      ? role !== null && (role !== "Other" || customRole.trim().length > 0)
      : step === 2
      ? branchQuestion
        ? branch1 !== null
        : true
      : true;

  return (
    <Modal isOpen={!onboardingDone} onClose={() => {}} hideClose className="max-w-xl">
      <div className="p-6 sm:p-8">
        {/* Progress */}
        <div className="flex items-center gap-2 mb-6">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors duration-300",
                s < step ? "bg-success" : s === step ? "bg-accent" : "bg-border-strong"
              )}
            />
          ))}
        </div>

        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.22 }}
            >
              <div className="flex items-center gap-2 mb-1">
                <Sparkles className="w-4 h-4 text-accent-text" />
                <p className="text-xs font-bold uppercase tracking-wider text-accent-text">
                  Welcome to BizConnect
                </p>
              </div>
              <h2 className="text-2xl font-bold text-foreground-primary tracking-tight mb-1">
                What brings you to BizConnect?
              </h2>
              <p className="text-sm text-foreground-muted mb-6">
                We&apos;ll tailor your dashboard, tools and feed to your role.
              </p>

              <div className="grid sm:grid-cols-2 gap-3">
                {ROLES.map((r) => {
                  const Icon = r.icon;
                  const selected = role === r.id;
                  return (
                    <button
                      key={r.id}
                      onClick={() => setRole(r.id)}
                      className={cn(
                        "text-left p-4 rounded-2xl border-2 transition-all duration-200",
                        selected
                          ? "border-accent bg-accent-soft shadow-sm"
                          : "border-border bg-surface hover:border-border-strong hover:shadow-sm"
                      )}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="w-10 h-10 rounded-xl overflow-hidden border border-border">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={r.avatar} alt="" className="w-full h-full object-cover" loading="lazy" />
                        </div>
                        {selected && (
                          <span className="w-5 h-5 rounded-full bg-accent flex items-center justify-center">
                            <Check className="w-3 h-3 text-white" />
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-foreground-primary flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 text-accent-text" />
                        {r.label}
                      </p>
                      <p className="text-xs text-foreground-muted mt-0.5">{r.description}</p>
                    </button>
                  );
                })}
              </div>

              {role === "Other" && (
                <div className="mt-4">
                  <label
                    htmlFor={customRoleId}
                    className="mb-1.5 block text-xs font-semibold text-foreground-secondary"
                  >
                    Describe your role
                  </label>
                  <TextInput
                    id={customRoleId}
                    value={customRole}
                    onChange={(e) => setCustomRole(e.target.value)}
                    placeholder="e.g. Marketing agency, freelancer…"
                  />
                </div>
              )}
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.22 }}
            >
              <p className="text-xs font-bold uppercase tracking-wider text-accent-text mb-1">
                {role === "Other" && customRole ? customRole : role}
              </p>
              <h2 className="text-2xl font-bold text-foreground-primary tracking-tight mb-6">
                {branchQuestion || retailHoursQuestion ? "A couple of quick questions" : "You're all set to roam"}
              </h2>

              {!branchQuestion && !retailHoursQuestion ? (
                <div className="rounded-2xl border border-border bg-surface-raised p-6 text-sm text-foreground-muted">
                  No extra questions needed — skip ahead and explore the platform.
                </div>
              ) : (
                <div className="space-y-6">
                  {branchQuestion && (
                    <div>
                      <p className="text-sm font-bold text-foreground-primary mb-3">{branchQuestion.label}</p>
                      <div className="flex flex-wrap gap-2">
                        {branchQuestion.options.map((opt) => (
                          <button
                            key={opt}
                            onClick={() => setBranch1(opt)}
                            className={cn(
                              "px-4 py-2 rounded-xl border text-sm font-semibold transition-all",
                              branch1 === opt
                                ? "border-accent bg-accent-soft text-accent-text"
                                : "border-border bg-surface text-foreground-secondary hover:border-border-strong"
                            )}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {retailHoursQuestion && (
                    <div>
                      <p className="text-sm font-bold text-foreground-primary mb-2 flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-accent-text" />
                        Store operating hours
                      </p>
                      <p
                        id={hoursNoteId}
                        className="mb-3 text-xs leading-relaxed text-foreground-muted"
                      >
                        Saved in this browser as local workspace profile settings.
                        They do not schedule an autonomous or external responder.
                      </p>
                      {flexible ? (
                        <div className="rounded-xl border border-success-border bg-success-soft px-4 py-3 text-sm font-semibold text-success-text flex items-center justify-between">
                          Other / Flexible hours
                          <button
                            onClick={() => setFlexible(false)}
                            className="text-xs font-bold text-accent-text hover:underline"
                          >
                            Set times
                          </button>
                        </div>
                      ) : (
                        <>
                          <div
                            className="flex items-center gap-2"
                            role="group"
                            aria-label="Store operating hours"
                            aria-describedby={hoursNoteId}
                          >
                            <input
                              type="time"
                              value={hours.open}
                              onChange={(e) => setHours((h) => ({ ...h, open: e.target.value }))}
                              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground-primary focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
                              aria-label="Opening time"
                            />
                            <span className="text-sm text-foreground-muted">–</span>
                            <input
                              type="time"
                              value={hours.close}
                              onChange={(e) => setHours((h) => ({ ...h, close: e.target.value }))}
                              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground-primary focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
                              aria-label="Closing time"
                            />
                          </div>
                          <button
                            onClick={() => setFlexible(true)}
                            className="mt-2 text-xs font-bold text-foreground-muted hover:text-accent-text transition-colors"
                          >
                            Other / Flexible hours
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step3"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.22 }}
            >
              <h2 className="text-2xl font-bold text-foreground-primary tracking-tight mb-1">
                Finish your profile
              </h2>
              <p className="text-sm text-foreground-muted mb-6">
                Your dashboard is being customized for{" "}
                <span className="font-bold text-accent-text">
                  {role === "Other" && customRole ? customRole : role}
                </span>
                .
              </p>

              <div className="rounded-2xl border border-border bg-surface-raised p-5 space-y-3 mb-6">
                <div>
                  <label
                    htmlFor={displayNameId}
                    className="mb-1.5 block text-xs font-semibold text-foreground-secondary"
                  >
                    Display name <span className="font-normal text-foreground-muted">(optional)</span>
                  </label>
                  <TextInput
                    id={displayNameId}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={60}
                    autoComplete="name"
                    placeholder="e.g. Alex Retail"
                  />
                </div>
                <ul className="space-y-2 pt-1">
                  {[
                    retailHoursQuestion &&
                      (flexible
                        ? "Local workspace profile: flexible hours"
                        : `Local workspace profile hours: ${formatHours(hours)}`),
                    role === "Small Business / Retail" &&
                      `Marketplace tuned for ${branch1 ?? "your store type"}`,
                    role === "App Developer" && `${branch1 ?? "Builder"} workspace unlocked`,
                    role === "Startup Founder" &&
                      `Matchmaker primed for a ${branch1?.toLowerCase() ?? "growing"} team`,
                    "Feed, Marketplace, AI Hub, Chat & Profile unlocked",
                  ]
                    .filter(Boolean)
                    .map((line, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-foreground-secondary">
                        <BadgeCheck className="w-4 h-4 text-success-text mt-0.5 shrink-0" />
                        {line}
                      </li>
                    ))}
                </ul>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Controls */}
        <div className="flex items-center justify-between mt-8">
          <Button
            variant="ghost"
            onClick={() => (step === 1 ? reset() : setStep((step - 1) as Step))}
          >
            <ArrowLeft className="w-4 h-4" />
            {step === 1 ? "Reset" : "Back"}
          </Button>
          {step < 3 ? (
            <Button onClick={() => canNext && setStep((step + 1) as Step)} disabled={!canNext}>
              Continue <ArrowRight className="w-4 h-4" />
            </Button>
          ) : (
            <Button variant="emerald" onClick={handleFinish}>
              Enter BizConnect <Check className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
