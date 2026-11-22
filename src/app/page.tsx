"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useApp, BG_THEMES } from "@/app/context/AppContext";
import { Sidebar } from "@/app/components/layout/Sidebar";
import { Header } from "@/app/components/layout/Header";
import { MobileNav } from "@/app/components/layout/MobileNav";
import { FeedView } from "@/app/components/views/FeedView";
import { InboxView } from "@/app/components/views/InboxView";
import { LeadsView } from "@/app/components/views/LeadsView";
import { CustomersView } from "@/app/components/views/CustomersView";
import { ActivityView } from "@/app/components/views/ActivityView";
import { KnowledgeCentreView } from "@/app/components/views/KnowledgeCentreView";
import { FinanceView } from "@/app/components/views/FinanceView";
import { ConnectionsView } from "@/app/components/views/ConnectionsView";
import { MarketplaceView } from "@/app/components/views/MarketplaceView";
import { AIHubView } from "@/app/components/views/AIHubView";
import { ChatView } from "@/app/components/views/ChatView";
import { BusinessView } from "@/app/components/views/BusinessView";
import { OrgsView } from "@/app/components/views/OrgsView";
import { ProfileSettingsView } from "@/app/components/views/ProfileSettingsView";
import { OnboardingModal } from "@/app/components/onboarding/OnboardingModal";
import { AuthModal } from "@/app/components/layout/AuthModal";

const VIEWS = {
  feed: FeedView,
  inbox: InboxView,
  leads: LeadsView,
  customers: CustomersView,
  activity: ActivityView,
  knowledge: KnowledgeCentreView,
  finance: FinanceView,
  social: ConnectionsView,
  marketplace: MarketplaceView,
  ai: AIHubView,
  chat: ChatView,
  business: BusinessView,
  orgs: OrgsView,
  profile: ProfileSettingsView,
} as const;

export default function BizConnectPage() {
  const { onboardingDone, activeView, authOpen, setAuthOpen } = useApp();
  const bgRef = useRef<HTMLDivElement>(null);

  /* Smoothly transition background gradient on tab change */
  useEffect(() => {
    if (bgRef.current) {
      bgRef.current.style.background = BG_THEMES[activeView];
      bgRef.current.style.transition = "background 0.8s ease-in-out";
    }
  }, [activeView]);

  const View = VIEWS[activeView] ?? FeedView;

  return (
    <div className="min-h-screen flex">
      {/* Animated ambient background — fixed, behind everything */}
      <div
        ref={bgRef}
        className="fixed inset-0 pointer-events-none z-0"
        style={{ background: BG_THEMES[activeView] }}
        aria-hidden="true"
      />

      {/* App chrome */}
      <Sidebar />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen relative z-10">
        <Header />
        <main className="flex-1 overflow-y-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              <View />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <MobileNav />

      {/* Modals */}
      {!onboardingDone && <OnboardingModal />}
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
