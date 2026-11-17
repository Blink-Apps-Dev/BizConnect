"use client";

import { useState } from "react";
import {
  Home,
  Inbox,
  Store,
  Sparkles,
  MessageCircle,
  Users,
} from "lucide-react";
import { useApp, type ViewId } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui";

const NAV: { id: ViewId; label: string; icon: typeof Home }[] = [
  { id: "feed", label: "Feed", icon: Home },
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "marketplace", label: "Shop", icon: Store },
  { id: "ai", label: "AI", icon: Sparkles },
  { id: "chat", label: "Chat", icon: MessageCircle },
  { id: "orgs", label: "Orgs", icon: Users },
];

export function MobileNav() {
  const { activeView, setActiveView, currentPersona } = useApp();
  const [hovered, setHovered] = useState<string | null>(null);

  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 border-t border-slate-200 px-2 pb-safe">
      <div className="flex items-center justify-around py-1.5">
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
                "flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl transition-all duration-150",
                active
                  ? "text-[#4F46E5]"
                  : hov
                    ? "text-[#0F172A]"
                    : "text-slate-400"
              )}
            >
              <Icon size={20} />
              <span className="text-[10px] font-medium">{item.label}</span>
            </button>
          );
        })}
        {/* Profile avatar button */}
        <button
          onClick={() => setActiveView("profile")}
          onMouseEnter={() => setHovered("profile")}
          onMouseLeave={() => setHovered(null)}
          className={cn(
            "flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl transition-all duration-150",
            activeView === "profile"
              ? "text-[#4F46E5]"
              : hovered === "profile"
                ? "text-[#0F172A]"
                : "text-slate-400"
          )}
        >
          <Avatar
            name={currentPersona.name}
            src={currentPersona.avatar ?? null}
            size="xs"
            ring={activeView === "profile"}
          />
          <span className="text-[10px] font-medium">You</span>
        </button>
      </div>
    </nav>
  );
}
