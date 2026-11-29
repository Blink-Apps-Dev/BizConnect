"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useApp } from "@/app/context/AppContext";
import { Sidebar } from "@/app/components/layout/Sidebar";
import { Header } from "@/app/components/layout/Header";
import { MobileNav } from "@/app/components/layout/MobileNav";
import { FeedView } from "@/app/components/views/FeedView";
import { PulseView } from "@/app/components/views/PulseView";
import { InboxView } from "@/app/components/views/InboxView";
import { LeadsView } from "@/app/components/views/LeadsView";
import { CustomersView } from "@/app/components/views/CustomersView";
import { ActivityView } from "@/app/components/views/ActivityView";
import { KnowledgeCentreView } from "@/app/components/views/KnowledgeCentreView";
import { FinanceView } from "@/app/components/views/FinanceView";
import { FinanceAIView } from "@/app/components/views/FinanceAIView";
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
  pulse: PulseView,
  feed: FeedView,
  inbox: InboxView,
  leads: LeadsView,
  customers: CustomersView,
  activity: ActivityView,
  knowledge: KnowledgeCentreView,
  finance: FinanceView,
  "finance-ai": FinanceAIView,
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
  const View = VIEWS[activeView] ?? FeedView;

  return (
    <div className="app-canvas flex min-h-screen">
      {/* App chrome */}
      <Sidebar />

      <div className="relative z-10 flex min-h-screen flex-1 min-w-0 flex-col">
        <Header />
        <main className="flex-1 overflow-y-auto pb-24 lg:pb-8">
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
