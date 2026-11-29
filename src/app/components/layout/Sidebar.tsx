"use client";

import { useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  Home,
  Inbox,
  MessageCircle,
  Plug,
  Radar,
  Settings2,
  Store,
  Target,
  Users,
} from "lucide-react";
import { useApp, type ViewId } from "@/app/context/AppContext";
import { useAuth } from "@/app/context/AuthContext";
import { useWorkspace } from "@/lib/workspace/store";
import { activeLeadCount, inboxCounts } from "@/lib/workspace/selectors";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui";

type NavItem = {
  id: ViewId;
  label: string;
  icon: typeof Home;
  badge?: "needs_reply" | "leads" | "unread";
};

const NAV_SECTIONS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Business workspace",
    items: [
      { id: "pulse", label: "Pulse", icon: Radar },
      { id: "business", label: "Business", icon: Briefcase },
      { id: "inbox", label: "Inbox", icon: Inbox, badge: "needs_reply" },
      { id: "leads", label: "Leads", icon: Target, badge: "leads" },
      { id: "customers", label: "Customers", icon: Users },
      { id: "knowledge", label: "Knowledge", icon: BookOpen },
      { id: "activity", label: "Activity", icon: Activity, badge: "unread" },
      { id: "finance", label: "Finance", icon: BarChart3 },
      { id: "finance-ai", label: "Finance AI", icon: Bot },
    ],
  },
  {
    label: "Community",
    items: [
      { id: "feed", label: "Feed", icon: Home },
      { id: "marketplace", label: "Marketplace", icon: Store },
      { id: "chat", label: "Chat", icon: MessageCircle },
      { id: "orgs", label: "Organizations", icon: Users },
    ],
  },
  {
    label: "Account",
    items: [
      { id: "social", label: "Connections", icon: Plug },
      { id: "ai", label: "Shared AI", icon: Bot },
      { id: "profile", label: "Profile", icon: Settings2 },
    ],
  },
];

export function Sidebar() {
  const { activeView, setActiveView, currentPersona, isStoreAccount, setAuthOpen } =
    useApp();
  const { user, signOut, authMode } = useAuth();
  const router = useRouter();
  const { state, unreadNotifications } = useWorkspace();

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

  const badgeValue = (badge: NavItem["badge"]) => {
    if (badge === "needs_reply") return needsReply;
    if (badge === "leads") return activeLeads;
    if (badge === "unread") return unreadNotifications;
    return 0;
  };

  return (
    <aside className="hidden h-screen w-[240px] shrink-0 flex-col border-r border-border bg-surface/95 lg:flex xl:w-[264px]">
      <div className="border-b border-border px-5 py-5">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-accent/30 bg-accent-soft">
            <span className="font-display text-sm font-extrabold tracking-tight text-accent-text">
              B
            </span>
          </div>
          <div>
            <p className="font-display text-[17px] font-bold tracking-[-0.01em] text-foreground-primary">
              BizConnect
            </p>
            <p className="text-[10px] font-medium tracking-wide text-foreground-faint">
              Local demo workspace
            </p>
          </div>
        </div>
      </div>

      <nav
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
        aria-label="Main navigation"
      >
        {NAV_SECTIONS.map((section) => (
          <div key={section.label}>
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-foreground-faint">
              {section.label}
            </p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                const count = badgeValue(item.badge);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => setActiveView(item.id)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                      active
                        ? "bg-accent-soft text-accent-text"
                        : "text-foreground-muted hover:bg-surface-raised hover:text-foreground-primary"
                    )}
                  >
                    <Icon
                      size={17}
                      className={cn(
                        "shrink-0",
                        active ? "text-accent-text" : "text-foreground-faint"
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {count > 0 && (
                      <span
                        className={cn(
                          "min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold",
                          item.badge === "unread"
                            ? "bg-danger-soft text-danger-text"
                            : "bg-accent/15 text-accent-text"
                        )}
                        aria-label={`${count} needing attention`}
                      >
                        {count > 99 ? "99+" : count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-border px-3 py-3">
        <button
          type="button"
          onClick={() => setAuthOpen(true)}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          aria-label={user ? `Account for ${user.email ?? "signed-in user"}` : "Sign in"}
        >
          <Avatar
            name={user?.displayName ?? user?.email ?? currentPersona.name}
            src={user ? null : currentPersona.avatar ?? null}
            size="sm"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground-primary">
              {user?.displayName ?? user?.email ?? currentPersona.name}
            </p>
            <p className="truncate text-xs text-foreground-muted">
              {user
                ? "Signed in"
                : isStoreAccount
                  ? "Store account"
                  : currentPersona.roleLabel}
            </p>
          </div>
        </button>
        {user && (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="mt-1 w-full rounded-lg px-3 py-1.5 text-left text-xs font-semibold text-foreground-muted transition-colors hover:bg-surface-raised hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            Sign out
          </button>
        )}
      </div>
    </aside>
  );
}
