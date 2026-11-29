"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  Home,
  Inbox,
  Menu,
  MessageCircle,
  Plug,
  Radar,
  Store,
  Target,
  Users,
  X,
} from "lucide-react";
import { useApp, type ViewId } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui";

const PRIMARY_NAV: Array<{ id: ViewId; label: string; icon: typeof Home }> = [
  { id: "feed", label: "Feed", icon: Home },
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "marketplace", label: "Shop", icon: Store },
  { id: "ai", label: "AI", icon: Bot },
];

const MORE_SECTIONS: Array<{
  label: string;
  items: Array<{ id: ViewId; label: string; icon: typeof Home }>;
}> = [
  {
    label: "Business workspace",
    items: [
      { id: "business", label: "Business", icon: Briefcase },
      { id: "pulse", label: "Pulse", icon: Radar },
      { id: "leads", label: "Leads", icon: Target },
      { id: "customers", label: "Customers", icon: Users },
      { id: "knowledge", label: "Knowledge", icon: BookOpen },
      { id: "activity", label: "Activity", icon: Activity },
      { id: "finance", label: "Finance", icon: BarChart3 },
      { id: "finance-ai", label: "Finance AI", icon: Bot },
    ],
  },
  {
    label: "Community",
    items: [
      { id: "chat", label: "Chat", icon: MessageCircle },
      { id: "orgs", label: "Organizations", icon: Users },
    ],
  },
  {
    label: "Account",
    items: [
      { id: "social", label: "Connections", icon: Plug },
    ],
  },
];

const HIDDEN_BY_MORE = new Set<ViewId>(
  MORE_SECTIONS.flatMap((section) => section.items.map((item) => item.id))
);

const MORE_DIALOG_ID = "mobile-more-dialog";
const MORE_TITLE_ID = "mobile-more-title";

export function MobileNav() {
  const { activeView, setActiveView, currentPersona } = useApp();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const panel = panelRef.current;
    if (!panel) return;

    returnFocusRef.current =
      moreButtonRef.current ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const getFocusableElements = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, iframe, [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
        )
      ).filter(
        (element) =>
          !element.matches(":disabled") &&
          element.tabIndex >= 0 &&
          !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
          element.getClientRects().length > 0 &&
          window.getComputedStyle(element).display !== "none" &&
          window.getComputedStyle(element).visibility !== "hidden"
      );
    (closeButtonRef.current ?? getFocusableElements()[0] ?? panel).focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMoreOpen(false);
        return;
      }
      if (event.key !== "Tab") return;

      const focusableInPanel = getFocusableElements();
      if (focusableInPanel.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusableInPanel[0];
      const last = focusableInPanel[focusableInPanel.length - 1];
      const activeElement = document.activeElement;
      if (!panel.contains(activeElement) || !focusableInPanel.includes(activeElement as HTMLElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (returnFocusRef.current?.isConnected) returnFocusRef.current.focus();
    };
  }, [moreOpen]);

  const go = (id: ViewId) => {
    setActiveView(id);
    setMoreOpen(false);
  };

  return (
    <>
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-black/65"
          >
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMoreOpen(false)}
              className="absolute inset-0"
            />
            <motion.nav
              ref={panelRef}
              id={MORE_DIALOG_ID}
              role="dialog"
              aria-modal="true"
              aria-labelledby={MORE_TITLE_ID}
              tabIndex={-1}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              onClick={(event) => event.stopPropagation()}
              className="absolute inset-x-0 bottom-0 max-h-[70vh] overflow-y-auto rounded-t-3xl border-t border-border bg-surface pb-[calc(env(safe-area-inset-bottom)+5.25rem)] shadow-floating"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface/96 px-5 py-4 backdrop-blur">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-accent-text">
                    All sections
                  </p>
                  <h2 id={MORE_TITLE_ID} className="mt-0.5 text-sm font-semibold text-foreground-primary">
                    Navigate BizConnect
                  </h2>
                </div>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close menu"
                  className="rounded-xl p-2 text-foreground-muted hover:bg-surface-raised hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-5 px-5 py-4">
                {MORE_SECTIONS.map((section) => (
                  <div key={section.label}>
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-foreground-faint">
                      {section.label}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {section.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeView === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-current={active ? "page" : undefined}
                            onClick={() => go(item.id)}
                            className={cn(
                              "flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                              active
                                ? "border-accent/40 bg-accent-soft text-accent-text"
                                : "border-border bg-surface-raised text-foreground-muted hover:text-foreground-primary"
                            )}
                          >
                            <Icon size={16} aria-hidden="true" />
                            <span className="min-w-0 truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </motion.nav>
          </motion.div>
        )}
      </AnimatePresence>

      <nav
        className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-surface/96 pb-safe backdrop-blur-xl lg:hidden"
        aria-label="Primary navigation"
      >
        <div className="flex items-stretch justify-around px-1 py-1">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setActiveView(item.id)}
                className={cn(
                  "flex min-w-16 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  active
                    ? "bg-accent-soft text-accent-text"
                    : "text-foreground-faint hover:text-foreground-primary"
                )}
              >
                <Icon size={19} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}

          <button
            ref={moreButtonRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            aria-controls={moreOpen ? MORE_DIALOG_ID : undefined}
            onClick={() => setMoreOpen(true)}
            className={cn(
              "relative flex min-w-16 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
              HIDDEN_BY_MORE.has(activeView) || moreOpen
                ? "bg-accent-soft text-accent-text"
                : "text-foreground-faint hover:text-foreground-primary"
            )}
          >
            <Menu size={19} aria-hidden="true" />
            More
          </button>

          <button
            type="button"
            aria-label="You"
            aria-current={activeView === "profile" ? "page" : undefined}
            onClick={() => setActiveView("profile")}
            className={cn(
              "flex min-w-16 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
              activeView === "profile"
                ? "bg-accent-soft text-accent-text"
                : "text-foreground-faint hover:text-foreground-primary"
            )}
          >
            <Avatar
              name={currentPersona.name}
              src={currentPersona.avatar ?? null}
              size="xs"
              ring={activeView === "profile"}
            />
            You
          </button>
        </div>
      </nav>
    </>
  );
}
