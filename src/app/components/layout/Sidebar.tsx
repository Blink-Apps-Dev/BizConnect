"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  Home,
  Inbox,
  Store,
  Sparkles,
  MessageCircle,
  Users,
  User,
  Target,
  Activity,
  BookOpen,
  LineChart,
  Plug,
} from "lucide-react";
import { useApp, type ViewId } from "@/app/context/AppContext";
import { useAuth } from "@/app/context/AuthContext";
import { useWorkspace } from "@/lib/workspace/store";
import { activeLeadCount, inboxCounts } from "@/lib/workspace/selectors";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui";

const NAV: { id: ViewId; label: string; icon: typeof Home }[] = [
  { id: "feed", label: "Feed", icon: Home },
  { id: "business", label: "Business", icon: Briefcase },
  { id: "inbox", label: "Business Inbox", icon: Inbox },
  { id: "leads", label: "Leads", icon: Target },
  { id: "customers", label: "Customers", icon: Users },
  { id: "activity", label: "Activity", icon: Activity },
  { id: "knowledge", label: "Knowledge", icon: BookOpen },
  { id: "finance", label: "Finance", icon: LineChart },
  { id: "social", label: "Connections", icon: Plug },
  { id: "marketplace", label: "Marketplace", icon: Store },
  { id: "ai", label: "AI", icon: Sparkles },
  { id: "chat", label: "Chat", icon: MessageCircle },
  { id: "orgs", label: "Orgs", icon: Users },
  { id: "profile", label: "Profile", icon: User },
];

export function Sidebar() {
  const { activeView, setActiveView, currentPersona, isStoreAccount, setAuthOpen } =
    useApp();
  const { user, signOut, authMode } = useAuth();
  const router = useRouter();
  const { state, unreadNotifications } = useWorkspace();
  const [hovered, setHovered] = useState<string | null>(null);

  const needsReply = inboxCounts(state).needs_reply;
  const activeLeads = activeLeadCount(state);

  /**
   * Clears the client state only after the provider confirmed the sign-out, and
   * then leaves the private shell. Nothing is cleared when the provider failed,
   * so a transient outage cannot look like a successful logout.
   */
  const handleSignOut = async () => {
    const result = await signOut();
    if (result.ok && authMode === "supabase") {
      router.replace("/login");
      router.refresh();
    }
  };

  return (
    <aside className="hidden lg:flex flex-col w-[240px] xl:w-[260px] shrink-0 border-r border-slate-200 bg-white h-screen sticky top-0 z-30">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#7C3AED] flex items-center justify-center">
            <span className="text-white font-bold text-sm tracking-tight">B</span>
          </div>
          <span className="font-['Plus_Jakarta_Sans',sans-serif] text-[17px] font-bold text-[#0F172A] tracking-[-0.01em]">
            BizConnect
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-3 px-3 space-y-0.5 overflow-y-auto">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          const hov = hovered === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveView(item.id)}
              onMouseEnter={() => setHovered(item.id)}
              onMouseLeave={() => setHovered(null)}
              className={cn(
                "w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150",
                active
                  ? "bg-[#EEF2FF] text-[#4F46E5]"
                  : hov
                    ? "bg-slate-50 text-[#0F172A]"
                    : "text-slate-600"
              )}
            >
              <Icon
                size={20}
                className={cn(
                  "shrink-0 transition-colors duration-150",
                  active ? "text-[#4F46E5]" : "text-slate-400"
                )}
              />
              {item.label}
              {item.id === "inbox" && needsReply > 0 && (
                <span className="ml-auto px-1.5 py-0.5 rounded-full bg-[#EEF2FF] text-[#4F46E5] text-[10px] font-bold">
                  {needsReply}
                </span>
              )}
              {item.id === "leads" && activeLeads > 0 && (
                <span className="ml-auto px-1.5 py-0.5 rounded-full bg-[#EEF2FF] text-[#4F46E5] text-[10px] font-bold">
                  {activeLeads}
                </span>
              )}
              {item.id === "knowledge" && (
                <span className="ml-auto px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#ECFDF5] text-[#047857]">
                  KB
                </span>
              )}
              {item.id === "social" && (
                <span className="ml-auto px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#FEF3C7] text-[#B45309]">
                  Beta
                </span>
              )}
              {item.id === "activity" && unreadNotifications > 0 && (
                <span className="ml-auto px-1.5 py-0.5 rounded-full bg-[#FEF2F2] text-[#B91C1C] text-[10px] font-bold">
                  {unreadNotifications}
                </span>
              )}
              {item.id === "ai" && (
                <span className="ml-auto px-1.5 py-0.5 rounded text-[10px] font-semibold bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] text-white">
                  AI
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account: opens the auth dialog, and signs out a real session */}
      <div className="px-3 pb-4 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => setAuthOpen(true)}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-50 transition-colors text-left"
          aria-label={user ? `Account for ${user.email ?? "signed-in user"}` : "Sign in"}
        >
          <Avatar
            name={user?.displayName ?? user?.email ?? currentPersona.name}
            src={user ? null : currentPersona.avatar ?? null}
            size="sm"
          />
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#0F172A] truncate">
              {user?.displayName ?? user?.email ?? currentPersona.name}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {user
                ? "Signed in"
                : isStoreAccount
                  ? "Store Account"
                  : currentPersona.roleLabel}
            </p>
          </div>
        </button>
        {user && (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full mt-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-[#0F172A] transition-colors text-left"
          >
            Sign out
          </button>
        )}
      </div>
    </aside>
  );
}
