"use client";

import { useApp, type ViewId } from "@/app/context/AppContext";
import { useWorkspace } from "@/lib/workspace/store";
import { activeLeadCount, scopedConversations } from "@/lib/workspace/selectors";
import { cn } from "@/lib/utils";

const TABS: Array<{ id: ViewId; label: string }> = [
  { id: "inbox", label: "Inbox" },
  { id: "leads", label: "Leads" },
  { id: "customers", label: "Customers" },
  { id: "activity", label: "Activity" },
  { id: "knowledge", label: "Knowledge" },
  { id: "finance", label: "Finance" },
];

/**
 * The workspace surfaces are one area, so they share this strip: it is the
 * mobile route between them (the bottom nav keeps a single "Inbox" entry) and
 * stays narrow enough to lay out at a 390px viewport.
 */
export function WorkspaceTabs() {
  const { activeView, setActiveView } = useApp();
  const { state } = useWorkspace();

  const needsReply = scopedConversations(state).filter((c) => c.needsReply).length;
  const leads = activeLeadCount(state);

  const countFor = (id: ViewId) =>
    id === "inbox" ? needsReply : id === "leads" ? leads : null;

  return (
    <div className="flex gap-1 flex-wrap min-w-0">
      {TABS.map((tab) => {
        const active = activeView === tab.id;
        const count = countFor(tab.id);
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveView(tab.id)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors",
              active
                ? "bg-accent text-white"
                : "bg-surface-raised text-foreground-secondary hover:bg-surface-raised"
            )}
          >
            {tab.label}
            {count !== null && count > 0 && (
              <span className={cn("ml-1 opacity-75", active ? "text-white" : "text-foreground-muted")}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
