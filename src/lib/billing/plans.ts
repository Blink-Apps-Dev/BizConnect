/**
 * One canonical subscription ladder for the whole app.
 *
 * Prices follow the existing Header pricing (Free ₹0, Pro ₹499/mo,
 * Premium ₹1,299/mo) and replace the conflicting values that previously lived
 * in Header.tsx and ProfileSettingsView.tsx.
 *
 * Every limit here is enforced in application logic (see the workspace store),
 * not merely hidden in the UI.
 */

export type Tier = "free" | "pro" | "premium";

export const PLAN_ORDER: Tier[] = ["free", "pro", "premium"];

export interface PlanLimits {
  /**
   * AI requests allowed per local calendar day. Inbox reply drafts and AI Hub
   * assistant replies share this one allowance; there is no separate credit
   * counter.
   */
  aiDraftsPerDay: number;
  /** Leads in any stage other than WON/LOST. */
  activeLeads: number;
  /** Total conversations the workspace will hold. */
  conversations: number;
  monthlyPriceInr: number;
  yearlyPriceInr: number;
}

export interface PlanFeatures {
  modelSwitcher: boolean;
  subAgents: boolean;
  autoResponder: boolean;
  advancedAnalytics: boolean;
  multiBusiness: boolean;
}

export interface Plan {
  id: Tier;
  name: string;
  tagline: string;
  priceLabel: string;
  period: string;
  yearlyLabel?: string;
  highlight?: boolean;
  limits: PlanLimits;
  features: PlanFeatures;
  /** Only capabilities that actually exist in the product are listed. */
  highlights: string[];
}

export const PLANS: Record<Tier, Plan> = {
  free: {
    id: "free",
    name: "Free",
    tagline: "Run the inbox and never lose an enquiry.",
    priceLabel: "₹0",
    period: "forever",
    limits: {
      aiDraftsPerDay: 3,
      activeLeads: 15,
      conversations: 50,
      monthlyPriceInr: 0,
      yearlyPriceInr: 0,
    },
    features: {
      modelSwitcher: false,
      subAgents: false,
      autoResponder: false,
      advancedAnalytics: false,
      multiBusiness: false,
    },
    highlights: [
      "Business Inbox with simulated channels",
      "3 AI requests per day (Inbox + AI Hub)",
      "Up to 15 active leads",
      "Lead pipeline & activity history",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    tagline: "For shops replying to enquiries every day.",
    priceLabel: "₹499",
    period: "/month",
    yearlyLabel: "₹4,999/year",
    highlight: true,
    limits: {
      aiDraftsPerDay: 25,
      activeLeads: 150,
      conversations: 500,
      monthlyPriceInr: 499,
      yearlyPriceInr: 4999,
    },
    features: {
      modelSwitcher: true,
      subAgents: false,
      autoResponder: true,
      advancedAnalytics: false,
      multiBusiness: false,
    },
    highlights: [
      "Everything in Free",
      "25 AI requests per day (Inbox + AI Hub)",
      "Up to 150 active leads",
      "Model switcher in AI Hub",
      "Automation run history",
    ],
  },
  premium: {
    id: "premium",
    name: "Premium",
    tagline: "Higher limits for teams and busy stores.",
    priceLabel: "₹1,299",
    period: "/month",
    yearlyLabel: "₹11,999/year",
    limits: {
      aiDraftsPerDay: 100,
      activeLeads: 1000,
      conversations: 5000,
      monthlyPriceInr: 1299,
      yearlyPriceInr: 11999,
    },
    features: {
      modelSwitcher: true,
      subAgents: true,
      autoResponder: true,
      advancedAnalytics: true,
      multiBusiness: true,
    },
    highlights: [
      "Everything in Pro",
      "100 AI requests per day (Inbox + AI Hub)",
      "Up to 1,000 active leads",
      "Sub-agent capability in AI Hub",
      "Multi-business ready architecture",
    ],
  },
};

export function planFor(tier: Tier): Plan {
  return PLANS[tier] ?? PLANS.free;
}

/** Older builds stored `plus`; map it forward without losing the selection. */
export function migrateTier(value: unknown): Tier {
  if (value === "premium" || value === "pro" || value === "free") return value;
  if (value === "plus") return "pro";
  return "free";
}

export function isTier(value: unknown): value is Tier {
  return value === "free" || value === "pro" || value === "premium";
}

export function tierLabel(tier: Tier): string {
  return planFor(tier).name;
}

export function canUseFeature(tier: Tier, feature: keyof PlanFeatures): boolean {
  return planFor(tier).features[feature];
}

export function limitFor(
  tier: Tier,
  key: Exclude<keyof PlanLimits, "monthlyPriceInr" | "yearlyPriceInr">
): number {
  return planFor(tier).limits[key];
}

/** One calculation for both the Inbox and AI Hub counters. */
export function remainingAiRequests(tier: Tier, usedToday: number): number {
  return Math.max(0, limitFor(tier, "aiDraftsPerDay") - Math.max(0, usedToday));
}

/** The shared allowance message, so every surface explains the same quota. */
export function aiQuotaNotice(tier: Tier): string {
  const plan = planFor(tier);
  const upgrade =
    tier === "free"
      ? " Pro includes 25 per day."
      : tier === "pro"
        ? " Premium includes 100 per day."
        : "";
  return `${plan.name} plan includes ${plan.limits.aiDraftsPerDay} AI requests per day, shared by Inbox drafts and AI Hub replies.${upgrade}`;
}
