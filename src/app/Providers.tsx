"use client";

import { AppProvider } from "@/app/context/AppContext";
import { AuthProvider } from "@/app/context/AuthContext";
import type { AuthMode } from "@/lib/auth/state";
import { WorkspaceProvider } from "@/lib/workspace/store";
import { FinanceAiProvider } from "@/app/context/FinanceAiContext";

/**
 * AuthProvider owns the server-verified account session and is independent of
 * the demo shell, so it sits outermost.
 *
 * AppProvider owns the Community shell (persona, onboarding, tier, view).
 * WorkspaceProvider owns the Business Inbox workspace (conversations, AI
 * drafts, approvals, leads, activity) and reads the Community shell through
 * `useApp`, so it must be mounted *inside* AppProvider — exactly once.
 */
export function Providers({
  children,
  authMode,
}: {
  children: React.ReactNode;
  authMode: AuthMode;
}) {
  return (
    <AuthProvider authMode={authMode}>
      <AppProvider>
        <WorkspaceProvider>
          <FinanceAiProvider>{children}</FinanceAiProvider>
        </WorkspaceProvider>
      </AppProvider>
    </AuthProvider>
  );
}
