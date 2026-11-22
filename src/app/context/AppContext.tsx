"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  canUseFeature,
  migrateTier,
  planFor,
  type Plan,
  type Tier,
} from "@/lib/billing/plans";
import type { MarketplaceItem } from "@/app/data/mockData";
import {
  createFeedComment,
  type FeedCommentRecord,
} from "@/lib/community/feed";
import {
  addItemToCart,
  buildLocalListing,
  createMarketplaceInquiry,
  isOwnMarketplaceItem,
  removeCartLine,
  type LocalMarketplaceListing,
  type MarketplaceCartLine,
  type MarketplaceInquiry,
  type MarketplaceListingDraft,
  type PublishListingResult,
} from "@/lib/community/marketplace";
import { normaliseCommunityRecords } from "@/lib/community/storage";
import { createId, nowIso } from "@/lib/domain/ids";

/* ------------------------------------------------------------------ */
/* Types                                                              */
/* ------------------------------------------------------------------ */

export type Role =
  | "Small Business / Retail"
  | "Startup Founder"
  | "App Developer"
  | "Explorer"
  | "Other";

export type { Tier };

export type BillingCycle = "monthly" | "yearly";

export type StoreHours = {
  open: string;
  close: string;
};

export type AccountMode = "personal" | "store";

export function formatHours(h: StoreHours): string {
  const fmt = (t: string) => {
    if (!t) return "—";
    const [hh, mm] = t.split(":");
    const d = new Date(2000, 0, 1, Number(hh), Number(mm || 0));
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  };
  return `${fmt(h.open)} – ${h.close === "flexible" ? "Flexible" : fmt(h.close)}`;
}

export type OnboardingAnswers = {
  role: Role | null;
  storeType: string | null;
  builderSpecialty: string | null;
  portfolioUrl: string | null;
  teamSize: string | null;
  hiringNeeds: string | null;
};

export type Persona = {
  id: string;
  name: string;
  handle: string;
  roleLabel: string;
  role: Role;
  avatar?: string | null;
  color: string;
};

export type ViewId =
  | "feed"
  | "inbox"
  | "leads"
  | "customers"
  | "activity"
  | "knowledge"
  | "finance"
  | "social"
  | "marketplace"
  | "ai"
  | "chat"
  | "business"
  | "orgs"
  | "profile";

export type CallRecord = {
  id: string;
  name: string;
  avatar: string;
  type: "voice" | "video";
  when: string;
  missed?: boolean;
};

/* ------------------------------------------------------------------ */
/* Background themes per tab                                           */
/* ------------------------------------------------------------------ */

export const BG_THEMES: Record<ViewId, string> = {
  feed: "radial-gradient(ellipse at 20% 10%, rgba(79,70,229,0.14) 0%, transparent 55%), radial-gradient(ellipse at 80% 0%, rgba(16,185,129,0.10) 0%, transparent 50%), radial-gradient(ellipse at 50% 100%, rgba(37,99,235,0.12) 0%, transparent 55%)",
  inbox: "radial-gradient(ellipse at 25% 15%, rgba(14,165,233,0.14) 0%, transparent 55%), radial-gradient(ellipse at 75% 20%, rgba(79,70,229,0.12) 0%, transparent 50%), radial-gradient(ellipse at 55% 100%, rgba(16,185,129,0.10) 0%, transparent 55%)",
  leads: "radial-gradient(ellipse at 30% 12%, rgba(245,158,11,0.13) 0%, transparent 55%), radial-gradient(ellipse at 72% 25%, rgba(79,70,229,0.11) 0%, transparent 50%), radial-gradient(ellipse at 45% 100%, rgba(16,185,129,0.10) 0%, transparent 55%)",
  customers: "radial-gradient(ellipse at 22% 18%, rgba(16,185,129,0.13) 0%, transparent 55%), radial-gradient(ellipse at 78% 12%, rgba(14,165,233,0.11) 0%, transparent 50%), radial-gradient(ellipse at 50% 95%, rgba(79,70,229,0.10) 0%, transparent 55%)",
  activity: "radial-gradient(ellipse at 35% 15%, rgba(124,58,237,0.12) 0%, transparent 55%), radial-gradient(ellipse at 70% 30%, rgba(14,165,233,0.11) 0%, transparent 50%), radial-gradient(ellipse at 50% 100%, rgba(245,158,11,0.09) 0%, transparent 55%)",
  knowledge: "radial-gradient(ellipse at 30% 10%, rgba(16,185,129,0.12) 0%, transparent 55%), radial-gradient(ellipse at 75% 25%, rgba(79,70,229,0.11) 0%, transparent 50%), radial-gradient(ellipse at 45% 100%, rgba(14,165,233,0.09) 0%, transparent 55%)",
  finance: "radial-gradient(ellipse at 28% 12%, rgba(5,150,105,0.13) 0%, transparent 55%), radial-gradient(ellipse at 76% 22%, rgba(79,70,229,0.11) 0%, transparent 50%), radial-gradient(ellipse at 45% 95%, rgba(245,158,11,0.10) 0%, transparent 55%)",
  social: "radial-gradient(ellipse at 28% 14%, rgba(124,58,237,0.13) 0%, transparent 55%), radial-gradient(ellipse at 78% 18%, rgba(14,165,233,0.11) 0%, transparent 50%), radial-gradient(ellipse at 40% 95%, rgba(236,72,153,0.09) 0%, transparent 55%)",
  marketplace: "radial-gradient(ellipse at 30% 20%, rgba(16,185,129,0.14) 0%, transparent 55%), radial-gradient(ellipse at 70% 80%, rgba(79,70,229,0.10) 0%, transparent 50%), radial-gradient(ellipse at 10% 90%, rgba(37,99,235,0.10) 0%, transparent 55%)",
  ai: "radial-gradient(ellipse at 50% 20%, rgba(124,58,237,0.16) 0%, transparent 55%), radial-gradient(ellipse at 20% 80%, rgba(79,70,229,0.12) 0%, transparent 50%), radial-gradient(ellipse at 80% 60%, rgba(217,70,239,0.10) 0%, transparent 55%)",
  chat: "radial-gradient(ellipse at 60% 10%, rgba(14,165,233,0.12) 0%, transparent 55%), radial-gradient(ellipse at 30% 70%, rgba(79,70,229,0.10) 0%, transparent 50%), radial-gradient(ellipse at 80% 90%, rgba(16,185,129,0.08) 0%, transparent 55%)",
  business: "radial-gradient(ellipse at 35% 12%, rgba(79,70,229,0.12) 0%, transparent 55%), radial-gradient(ellipse at 75% 30%, rgba(16,185,129,0.10) 0%, transparent 50%), radial-gradient(ellipse at 20% 90%, rgba(124,58,237,0.09) 0%, transparent 55%)",
  orgs: "radial-gradient(ellipse at 40% 15%, rgba(245,158,11,0.12) 0%, transparent 55%), radial-gradient(ellipse at 70% 75%, rgba(79,70,229,0.10) 0%, transparent 50%), radial-gradient(ellipse at 20% 85%, rgba(16,185,129,0.10) 0%, transparent 55%)",
  profile: "radial-gradient(ellipse at 50% 30%, rgba(79,70,229,0.12) 0%, transparent 55%), radial-gradient(ellipse at 80% 70%, rgba(124,58,237,0.10) 0%, transparent 50%), radial-gradient(ellipse at 20% 80%, rgba(16,185,129,0.08) 0%, transparent 55%)",
};

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = "bizconnect.state.v1";

type PersistedState = {
  currentPersonaId: string;
  onboardingDone: boolean;
  answers: OnboardingAnswers;
  tier: Tier;
  billingCycle: BillingCycle;
  accountMode: AccountMode;
  switchedStoreId: string | null;
  activeRole: Role;
  customRoleLabel: string;
  storeHours: StoreHours;
  feedComments: FeedCommentRecord[];
  marketplaceListings: LocalMarketplaceListing[];
  marketplaceInquiries: MarketplaceInquiry[];
  marketplaceCart: MarketplaceCartLine[];
};

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

export const EMPTY_ANSWERS: OnboardingAnswers = {
  role: null,
  storeType: null,
  builderSpecialty: null,
  portfolioUrl: null,
  teamSize: null,
  hiringNeeds: null,
};

export const PERSONAS: Persona[] = [
  {
    id: "alex-retail",
    name: "Alex Retail",
    handle: "@alex.dressing",
    roleLabel: "Small Business Owner",
    role: "Small Business / Retail",
    avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&h=120&fit=crop&crop=face&q=80",
    color: "bg-[#EEF2FF]",
  },
  {
    id: "sam-founder",
    name: "Sam Founder",
    handle: "@sam.builds",
    roleLabel: "Startup Founder",
    role: "Startup Founder",
    avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120&h=120&fit=crop&crop=face&q=80",
    color: "bg-[#ECFDF5]",
  },
  {
    id: "maya-dev",
    name: "Maya Codes",
    handle: "@maya.dev",
    roleLabel: "App Developer",
    role: "App Developer",
    avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&h=120&fit=crop&crop=face&q=80",
    color: "bg-[#F5F3FF]",
  },
  {
    id: "guest-explorer",
    name: "Guest Explorer",
    handle: "@you",
    roleLabel: "Explorer",
    role: "Explorer",
    avatar: "https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=120&h=120&fit=crop&crop=face&q=80",
    color: "bg-[#F1F5F9]",
  },
];

export const STORE_PERSONAS: Persona[] = [
  {
    id: "store-boutique",
    name: "Bloom Boutique",
    handle: "@bloom.boutique",
    roleLabel: "Store Page · Apparel",
    role: "Small Business / Retail",
    avatar: "https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=120&h=120&fit=crop&crop=face&q=80",
    color: "bg-[#FFF1F2]",
  },
  {
    id: "store-works",
    name: "BuildWorks Co",
    handle: "@buildworks",
    roleLabel: "Store Page · Dev Shop",
    role: "App Developer",
    avatar: "https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=120&h=120&fit=crop&crop=face&q=80",
    color: "bg-[#F5F3FF]",
  },
];

/* ------------------------------------------------------------------ */
/* Context                                                             */
/* ------------------------------------------------------------------ */

type AppState = {
  currentPersona: Persona;
  onboardingDone: boolean;
  answers: OnboardingAnswers;
  activeView: ViewId;
  searchQuery: string;
  shopBotEnabled: boolean;
  tier: Tier;
  billingCycle: BillingCycle;
  accountMode: AccountMode;
  switchedStoreId: string | null;
  activeRole: Role;
  customRoleLabel: string;
  storeHours: StoreHours;
  callHistory: CallRecord[];
  plan: Plan;
  /** Account the local Community records belong to. */
  communityScopeId: string;
  feedComments: FeedCommentRecord[];
  marketplaceListings: LocalMarketplaceListing[];
  marketplaceInquiries: MarketplaceInquiry[];
  marketplaceCart: MarketplaceCartLine[];
  addFeedComment: (postId: string, body: string) => boolean;
  publishMarketplaceListing: (
    draft: MarketplaceListingDraft
  ) => PublishListingResult;
  recordMarketplaceInquiry: (item: MarketplaceItem) => MarketplaceInquiry | null;
  addMarketplaceItemToCart: (item: MarketplaceItem) => void;
  removeMarketplaceCartLine: (lineId: string) => void;
  setAnswers: (a: OnboardingAnswers) => void;
  completeOnboarding: (
    a: OnboardingAnswers,
    opts?: {
      hours?: StoreHours;
      customRole?: string;
      accountMode?: AccountMode;
    }
  ) => void;
  reOpenOnboarding: () => void;
  setActiveView: (v: ViewId) => void;
  setSearchQuery: (q: string) => void;
  switchPersona: (id: string) => void;
  switchStoreAccount: (id: string | null) => void;
  toggleShopBot: () => void;
  setTier: (t: Tier) => void;
  setBillingCycle: (c: BillingCycle) => void;
  setActiveRole: (r: Role) => void;
  setCustomRoleLabel: (s: string) => void;
  setStoreHours: (h: StoreHours) => void;
  isPersonalAccount: boolean;
  isStoreAccount: boolean;
  authOpen: boolean;
  setAuthOpen: (v: boolean) => void;
  resetDemo: () => void;
  isFree: boolean;
  isPlus: boolean;
  isPro: boolean;
  canChangeModel: boolean;
  canRunSubAgents: boolean;
  canUseAutoResponder: boolean;
  formatHours: (h: StoreHours) => string;
  activeStorePersona: Persona | null;
};

const AppContext = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [currentPersona, setCurrentPersona] = useState<Persona>(PERSONAS[0]);
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [answers, setAnswersState] = useState<OnboardingAnswers>(EMPTY_ANSWERS);
  const [activeView, setActiveView] = useState<ViewId>("feed");
  const [searchQuery, setSearchQuery] = useState("");
  const [shopBotEnabled, setShopBotEnabled] = useState(true);
  const [tier, setTier] = useState<Tier>("free");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
  const [accountMode, setAccountMode] = useState<AccountMode>("personal");
  const [switchedStoreId, setSwitchedStoreId] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<Role>("Small Business / Retail");
  const [customRoleLabel, setCustomRoleLabel] = useState("");
  const [storeHours, setStoreHoursState] = useState<StoreHours>({
    open: "09:00",
    close: "20:00",
  });
  const [feedComments, setFeedComments] = useState<FeedCommentRecord[]>([]);
  const [marketplaceListings, setMarketplaceListings] = useState<
    LocalMarketplaceListing[]
  >([]);
  const [marketplaceInquiries, setMarketplaceInquiries] = useState<
    MarketplaceInquiry[]
  >([]);
  const [marketplaceCart, setMarketplaceCart] = useState<
    MarketplaceCartLine[]
  >([]);
  const [authOpen, setAuthOpen] = useState(false);
  const hydratedRef = useRef(false);

  /* Notifications come from the workspace event log (M9.3), not a seed. */
  const [callHistory] = useState<CallRecord[]>([
    { id: "ch1", name: "Maya Codes", avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=96&h=96&fit=crop&crop=face&q=80", type: "video", when: "Yesterday, 6:32 PM" },
    { id: "ch2", name: "Sam Founder", avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=96&h=96&fit=crop&crop=face&q=80", type: "voice", when: "Tue, 11:15 AM", missed: true },
    { id: "ch3", name: "UrbanCart Electronics", avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=96&h=96&fit=crop&crop=face&q=80", type: "voice", when: "Mon, 2:04 PM" },
  ]);

  /* Restore session once on mount */
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as Partial<PersistedState>;
        if (s.currentPersonaId) {
          const p = PERSONAS.find((x) => x.id === s.currentPersonaId);
          if (p) setCurrentPersona(p);
        }
        if (typeof s.onboardingDone === "boolean") setOnboardingDone(s.onboardingDone);
        if (s.answers) setAnswersState({ ...EMPTY_ANSWERS, ...s.answers });
        // Older builds stored `plus`; the canonical ladder maps it forward.
        if (s.tier) setTier(migrateTier(s.tier));
        if (s.billingCycle) setBillingCycle(s.billingCycle);
        if (s.accountMode) setAccountMode(s.accountMode);
        if (s.switchedStoreId !== undefined && s.switchedStoreId !== null) setSwitchedStoreId(s.switchedStoreId);
        if (s.activeRole) setActiveRole(s.activeRole);
        if (typeof s.customRoleLabel === "string") setCustomRoleLabel(s.customRoleLabel);
        if (s.storeHours) setStoreHoursState(s.storeHours);
        const community = normaliseCommunityRecords(s);
        setFeedComments(community.feedComments);
        setMarketplaceListings(community.marketplaceListings);
        setMarketplaceInquiries(community.marketplaceInquiries);
        setMarketplaceCart(community.marketplaceCart);
      }
    } catch {
      /* corrupted storage — start fresh */
    }
    hydratedRef.current = true;
  }, []);

  /* Save whenever anything meaningful changes */
  useEffect(() => {
    if (!hydratedRef.current) return;
    const s: PersistedState = {
      currentPersonaId: currentPersona.id,
      onboardingDone,
      answers,
      tier,
      billingCycle,
      accountMode,
      switchedStoreId,
      activeRole,
      customRoleLabel,
      storeHours,
      feedComments,
      marketplaceListings,
      marketplaceInquiries,
      marketplaceCart,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch {
      /* storage full/blocked */
    }
  }, [
    currentPersona,
    onboardingDone,
    answers,
    tier,
    billingCycle,
    accountMode,
    switchedStoreId,
    activeRole,
    customRoleLabel,
    storeHours,
    feedComments,
    marketplaceListings,
    marketplaceInquiries,
    marketplaceCart,
  ]);

  const completeOnboarding = useCallback(
    (
      a: OnboardingAnswers,
      opts?: {
        hours?: StoreHours;
        customRole?: string;
        accountMode?: AccountMode;
      }
    ) => {
      setAnswersState(a);
      if (a.role) setActiveRole(a.role);
      if (opts?.customRole) setCustomRoleLabel(opts.customRole);
      if (opts?.hours) setStoreHoursState(opts.hours);
      const match = PERSONAS.find((x) => x.role === a.role);
      if (match) setCurrentPersona(match);
      if (opts?.accountMode) setAccountMode(opts.accountMode);
      setOnboardingDone(true);
    },
    [setActiveRole]
  );

  const switchPersona = useCallback(
    (id: string) => {
      const p = PERSONAS.find((x) => x.id === id);
      if (p) {
        setCurrentPersona(p);
        setActiveRole(p.role);
        setAccountMode("personal");
        setSwitchedStoreId(null);
      }
    },
    [setActiveRole, setAccountMode]
  );

  const switchStoreAccount = useCallback((id: string | null) => {
    if (id === null) {
      setSwitchedStoreId(null);
      setAccountMode("personal");
      return;
    }
    setSwitchedStoreId(id);
    setAccountMode("store");
  }, []);

  const resetDemo = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setCurrentPersona(PERSONAS[0]);
    setOnboardingDone(false);
    setAnswersState(EMPTY_ANSWERS);
    setActiveView("feed");
    setSearchQuery("");
    setTier("free");
    setBillingCycle("monthly");
    setAccountMode("personal");
    setSwitchedStoreId(null);
    setActiveRole("Small Business / Retail");
    setCustomRoleLabel("");
    setStoreHoursState({ open: "09:00", close: "20:00" });
    setFeedComments([]);
    setMarketplaceListings([]);
    setMarketplaceInquiries([]);
    setMarketplaceCart([]);
  }, []);

  const activeStorePersona =
    accountMode === "store"
      ? STORE_PERSONAS.find((x) => x.id === switchedStoreId) ?? null
      : null;
  const communityScopeId = activeStorePersona
    ? `store:${activeStorePersona.id}`
    : `persona:${currentPersona.id}`;
  const plan = planFor(tier);

  const addFeedComment = useCallback(
    (postId: string, body: string) => {
      const author = activeStorePersona ?? currentPersona;
      const comment = createFeedComment({
        id: createId("cmt"),
        postId,
        ownerId: communityScopeId,
        author: author.name,
        avatar: author.avatar ?? "",
        body,
        createdAt: nowIso(),
      });
      if (!comment) return false;
      setFeedComments((prev) => [...prev, comment]);
      return true;
    },
    [activeStorePersona, communityScopeId, currentPersona]
  );

  const publishMarketplaceListing = useCallback(
    (draft: MarketplaceListingDraft): PublishListingResult => {
      const seller = activeStorePersona ?? currentPersona;
      const result = buildLocalListing(draft, {
        id: createId("lst"),
        ownerId: communityScopeId,
        sellerName: seller.name,
        sellerAvatar: seller.avatar ?? "",
        createdAt: nowIso(),
      });
      if (result.ok) {
        setMarketplaceListings((prev) => [result.listing, ...prev]);
      }
      return result;
    },
    [activeStorePersona, communityScopeId, currentPersona]
  );

  const recordMarketplaceInquiry = useCallback(
    (item: MarketplaceItem) => {
      // Never let an owner inquire about their own local listing, even if a
      // stale UI still calls this action.
      if (
        isOwnMarketplaceItem(marketplaceListings, communityScopeId, item.id)
      ) {
        return null;
      }
      const inquiry = createMarketplaceInquiry(item, {
        id: createId("inq"),
        ownerId: communityScopeId,
        createdAt: nowIso(),
      });
      setMarketplaceInquiries((prev) => [inquiry, ...prev]);
      return inquiry;
    },
    [communityScopeId, marketplaceListings]
  );

  const addMarketplaceItemToCart = useCallback(
    (item: MarketplaceItem) => {
      setMarketplaceCart((prev) =>
        addItemToCart(prev, item, {
          id: createId("cart"),
          ownerId: communityScopeId,
          at: nowIso(),
        })
      );
    },
    [communityScopeId]
  );

  const removeMarketplaceCartLine = useCallback(
    (lineId: string) => {
      setMarketplaceCart((prev) =>
        removeCartLine(prev, communityScopeId, lineId)
      );
    },
    [communityScopeId]
  );

  const value = useMemo<AppState>(
    () => ({
      currentPersona,
      onboardingDone,
      answers,
      activeView,
      searchQuery,
      shopBotEnabled,
      tier,
      billingCycle,
      accountMode,
      switchedStoreId,
      activeRole,
      customRoleLabel,
      storeHours,
      callHistory,
      plan,
      communityScopeId,
      feedComments,
      marketplaceListings,
      marketplaceInquiries,
      marketplaceCart,
      addFeedComment,
      publishMarketplaceListing,
      recordMarketplaceInquiry,
      addMarketplaceItemToCart,
      removeMarketplaceCartLine,
      setAnswers: setAnswersState,
      completeOnboarding,
      reOpenOnboarding: () => setOnboardingDone(false),
      setActiveView,
      setSearchQuery,
      switchPersona,
      switchStoreAccount,
      toggleShopBot: () => setShopBotEnabled((v) => !v),
      setTier,
      setBillingCycle,
      setActiveRole,
      setCustomRoleLabel,
      setStoreHours: setStoreHoursState,
      isPersonalAccount: accountMode === "personal",
      isStoreAccount: accountMode === "store",
      authOpen,
      setAuthOpen,
      resetDemo,
      isFree: tier === "free",
      // `plus` was the old Pro tier; keep the flag working for older callers.
      isPlus: tier === "pro",
      isPro: tier === "pro",
      canChangeModel: canUseFeature(tier, "modelSwitcher"),
      canRunSubAgents: canUseFeature(tier, "subAgents"),
      canUseAutoResponder: canUseFeature(tier, "autoResponder"),
      formatHours,
      activeStorePersona,
    }),
    [
      currentPersona,
      onboardingDone,
      answers,
      activeView,
      searchQuery,
      shopBotEnabled,
      tier,
      billingCycle,
      accountMode,
      switchedStoreId,
      activeRole,
      customRoleLabel,
      storeHours,
      callHistory,
      plan,
      communityScopeId,
      feedComments,
      marketplaceListings,
      marketplaceInquiries,
      marketplaceCart,
      addFeedComment,
      publishMarketplaceListing,
      recordMarketplaceInquiry,
      addMarketplaceItemToCart,
      removeMarketplaceCartLine,
      activeStorePersona,
      authOpen,
      completeOnboarding,
      switchPersona,
      switchStoreAccount,
    ],
  );

  return (
    <AppContext.Provider value={value}>{children}</AppContext.Provider>
  );
}

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
