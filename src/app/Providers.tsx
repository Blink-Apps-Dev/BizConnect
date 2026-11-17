"use client";

import { AppProvider } from "@/app/context/AppContext";
import { WorkspaceProvider } from "@/lib/workspace/store";

/**
 * AppProvider owns the Community shell (persona, onboarding, tier, view).
 * WorkspaceProvider owns the Business Inbox workspace (conversations, AI
 * drafts, approvals, leads, activity) and reads the Community shell through
 * `useApp`, so it must be mounted *inside* AppProvider — exactly once.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AppProvider>
      <WorkspaceProvider>{children}</WorkspaceProvider>
    </AppProvider>
  );
}
