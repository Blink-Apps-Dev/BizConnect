"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { FinancialReport } from "@/lib/finance/types";

export interface FinanceAiSnapshot {
  businessId: string;
  report: FinancialReport;
  demonstration: boolean;
  businessName: string;
}

interface FinanceAiState {
  snapshot: FinanceAiSnapshot | null;
  publish: (snapshot: FinanceAiSnapshot | null) => void;
}

const FinanceAiContext = createContext<FinanceAiState | null>(null);

export function FinanceAiProvider({ children }: { children: React.ReactNode }) {
  const [snapshot, setSnapshot] = useState<FinanceAiSnapshot | null>(null);
  const publish = useCallback((next: FinanceAiSnapshot | null) => setSnapshot(next), []);
  const value = useMemo(() => ({ snapshot, publish }), [snapshot, publish]);
  return <FinanceAiContext.Provider value={value}>{children}</FinanceAiContext.Provider>;
}

export function useFinanceAi(): FinanceAiState {
  const value = useContext(FinanceAiContext);
  if (!value) throw new Error("useFinanceAi must be used within FinanceAiProvider");
  return value;
}
