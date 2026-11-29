"use client";

/**
 * M10.5 — Financial Intelligence.
 *
 * One dashboard, two record stores, kept visibly apart:
 *
 *   - **Demonstration dataset** — deterministic rows derived from the demo
 *     business id plus the calendar day, merged with the records the owner adds
 *     in this browser under `bizconnect.finance.demo.overlay.v1`. Nothing here
 *     touches the ledger table, and every figure carries the demonstration pill.
 *   - **Stored ledger** — `GET /api/businesses/{id}/finance/report`, which reads
 *     only the rows row level security lets this caller see, for a business on
 *     this account.
 *
 * A source cannot mix: the report builder itself refuses a request that contains
 * both demonstration and stored rows, so a fictional figure cannot be added into
 * a real total even by accident. Both sources feed the same `FinancialReport`
 * into the same `FinanceDashboard`, which is why the numbers, the charts and the
 * record list can never describe different periods.
 *
 * Lead estimates are not read here at all: the API returns lead references
 * without their value column, and the demo pipeline supplies counts only.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Database, ShieldAlert, Sparkles } from "lucide-react";
import { Button, Card, Pill } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useApp } from "@/app/context/AppContext";
import { useAuth } from "@/app/context/AuthContext";
import { useWorkspace } from "@/lib/workspace/store";
import { scopedConversations, scopedLeads } from "@/lib/workspace/selectors";
import type { BusinessView } from "@/lib/businesses/service";
import {
  DEMO_FINANCE_OVERLAY_KEY,
  demoFinancialRecords,
  demoOverlayRecord,
  isDuplicateDemoRecord,
  mergeDemoRecords,
  parseDemoOverlay,
} from "@/lib/finance/demo";
import { pipelineContexts, rowsInPeriod } from "@/lib/finance/service";
import { buildFinancialReport } from "@/lib/finance/report";
import { validatePeriodQuery, validateRecordInput } from "@/lib/finance/validation";
import type {
  FinanceEnquiryRef,
  FinanceLeadRef,
  FinanceProductOption,
} from "@/lib/finance/service";
import type { FinancialPeriod, FinancialRecord, FinancialReport } from "@/lib/finance/types";
import {
  CUSTOM_PERIOD,
  FinanceDashboard,
  PeriodPicker,
  type FinancePeriodChoice,
} from "@/app/components/finance/FinanceDashboard";
import type { RecordBody, RecordFormResult } from "@/app/components/finance/RecordForm";
import { FinanceAssistant } from "@/app/components/finance/FinanceAssistant";
import { WorkspaceTabs } from "./WorkspaceTabs";
import { useFinanceAi } from "@/app/context/FinanceAiContext";

/* ------------------------------------------------------------------ */
/* Shared shapes                                                      */
/* ------------------------------------------------------------------ */

type FinanceSource =
  | { status: "loading" }
  | { status: "blocked"; requestKey?: string; title: string; body: string; action?: { label: string; onClick: () => void } }
  | {
      status: "ready";
      requestKey?: string;
      businessId: string;
      businessName: string;
      demonstration: boolean;
      today: string;
      period: FinancialPeriod;
      report: FinancialReport;
      rows: FinancialRecord[];
      products: FinanceProductOption[];
      openLeads: FinanceLeadRef[];
    };

type ReadyPayload = {
  today: string;
  period: FinancialPeriod;
  report: FinancialReport;
  rows: FinancialRecord[];
  products: FinanceProductOption[];
  openLeads: FinanceLeadRef[];
};

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/** The query the endpoints expect, from what the person picked. */
function periodQuery(choice: FinancePeriodChoice): {
  preset: string | null;
  from: string | null;
  to: string | null;
  currency: string | null;
} {
  const custom = choice.preset === CUSTOM_PERIOD;
  return {
    preset: custom ? null : choice.preset,
    from: custom && choice.from.length > 0 ? choice.from : null,
    to: custom && choice.to.length > 0 ? choice.to : null,
    currency: choice.currency.length > 0 ? choice.currency : null,
  };
}

/* ------------------------------------------------------------------ */
/* The demonstration source                                           */
/* ------------------------------------------------------------------ */

function financeProductOptions(
  products: readonly { id: string; name: string }[],
): FinanceProductOption[] {
  // The catalogue price is deliberately not carried over: it lives in rupees as
  // a seeded number, and converting it here would put a float-derived amount on
  // a financial page. The form only needs the id and the name.
  return products.map((product) => ({
    id: product.id,
    name: product.name,
    priceMinorUnits: null,
    currency: "INR",
    archived: false,
  }));
}

function buildDemoSource(input: {
  businessId: string;
  businessName: string;
  today: string;
  choice: FinancePeriodChoice;
  overlay: readonly FinancialRecord[];
  products: FinanceProductOption[];
  enquiries: FinanceEnquiryRef[];
  leads: FinanceLeadRef[];
}): FinanceSource {
  const period = validatePeriodQuery(periodQuery(input.choice), input.today);
  if (!period.ok) {
    return {
      status: "blocked",
      title: "That period was refused",
      body: period.error,
    };
  }

  const seeded = demoFinancialRecords(input.businessId, input.today);
  const records = mergeDemoRecords(seeded, input.overlay);
  const outcome = buildFinancialReport({
    records,
    period: period.period,
    preferredCurrency: input.choice.currency.length > 0 ? input.choice.currency : null,
    pipeline: pipelineContexts(input.products, input.enquiries, input.leads),
  });

  if (!outcome.ok) {
    return {
      status: "blocked",
      title: "The demonstration figures could not be built",
      body: outcome.message,
    };
  }

  return {
    status: "ready",
    businessId: input.businessId,
    businessName: input.businessName,
    demonstration: true,
    today: input.today,
    period: period.period,
    report: outcome.report,
    rows: rowsInPeriod(records, period.period),
    products: input.products,
    // A demonstration sale is not filed against a workspace lead: those leads
    // belong to the demo CRM, and linking the two would imply a payment the
    // demonstration dataset never claims.
    openLeads: [],
  };
}

/* ------------------------------------------------------------------ */
/* The stored source                                                  */
/* ------------------------------------------------------------------ */

async function loadStoredReport(
  businessId: string,
  choice: FinancePeriodChoice,
): Promise<
  | { status: "ready"; payload: ReadyPayload }
  | { status: "blocked"; title: string; body: string }
> {
  // A local (non-UUID) business id can never be a ledger row's owner, and the
  // endpoint answers `business_not_found` for it. Refuse before the request so
  // the state on screen says "this browser's demo id" rather than looking like
  // a lost or empty ledger.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(businessId)) {
    return {
      status: "blocked",
      title: "The stored ledger needs an account-owned business",
      body: "This business is the seeded local demo identity, not a row on your account, so no ledger was requested and no figure is shown. Create or open a business on a signed-in account to read its recorded sales.",
    };
  }

  const params = new URLSearchParams();
  const query = periodQuery(choice);
  if (query.preset) params.set("preset", query.preset);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.currency) params.set("currency", query.currency);

  let response: Response;
  try {
    response = await fetch(
      `/api/businesses/${encodeURIComponent(businessId)}/finance/report?${params.toString()}`,
      {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
      },
    );
  } catch {
    return {
      status: "blocked",
      title: "The ledger could not be read",
      body: "The request did not complete, so no figure is shown and nothing was changed.",
    };
  }

  const payload: unknown = await response.json().catch(() => null);
  const envelope = (payload as { error?: { code?: string; message?: string } } | null)?.error;

  if (!response.ok) {
    const code = envelope?.code ?? "";
    if (code === "invalid_period") {
      return {
        status: "blocked",
        title: "That period was refused",
        body: envelope?.message ?? "Choose a shorter window.",
      };
    }
    if (response.status === 401) {
      return {
        status: "blocked",
        title: "Sign in to read your ledger",
        body: "Stored records belong to a business on your account.",
      };
    }
    if (response.status === 404) {
      return {
        status: "blocked",
        title: "That business is not yours",
        body: envelope?.message ?? "Only members of a business can read its records.",
      };
    }
    return {
      status: "blocked",
      title: "The ledger could not be read",
      body: envelope?.message ?? "The service did not return a report.",
    };
  }

  const body = payload as {
    today?: unknown;
    period?: unknown;
    report?: unknown;
    records?: unknown;
    products?: unknown;
    openLeads?: unknown;
  } | null;

  if (
    !body
    || typeof body.today !== "string"
    || !body.period
    || !body.report
    || !Array.isArray(body.records)
  ) {
    return {
      status: "blocked",
      title: "The ledger could not be read",
      body: "The report response was incomplete, so nothing is displayed.",
    };
  }

  return {
    status: "ready",
    payload: {
      today: body.today,
      period: body.period as FinancialPeriod,
      report: body.report as FinancialReport,
      rows: body.records as FinancialRecord[],
      products: Array.isArray(body.products) ? (body.products as FinanceProductOption[]) : [],
      openLeads: Array.isArray(body.openLeads) ? (body.openLeads as FinanceLeadRef[]) : [],
    },
  };
}

/* ------------------------------------------------------------------ */
/* Notice                                                             */
/* ------------------------------------------------------------------ */

function Blocked({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <Card className="max-w-2xl p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-sunken">
          <ShieldAlert size={17} className="text-foreground-muted" />
        </div>
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-foreground-primary">
            {title}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-foreground-secondary">{body}</p>
          {action && (
            <div className="mt-3">
              <Button size="sm" onClick={action.onClick}>
                {action.label}
              </Button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* View                                                               */
/* ------------------------------------------------------------------ */

export function FinanceView() {
  const auth = useAuth();
  const { setAuthOpen, setActiveView } = useApp();
  const { state } = useWorkspace();
  const { publish: publishFinanceAi } = useFinanceAi();

  const [mode, setMode] = useState<"demo" | "stored">("demo");
  const [choice, setChoice] = useState<FinancePeriodChoice>({
    preset: "90d",
    from: "",
    to: "",
    currency: "",
  });
  const [overlay, setOverlay] = useState<FinancialRecord[]>([]);
  const [portfolio, setPortfolio] = useState<
    { status: "loading" } | { status: "ready"; businesses: BusinessView[] } | { status: "unavailable" }
  >({ status: "loading" });
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [stored, setStored] = useState<FinanceSource>({ status: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const today = isoToday();
  const authLoading = mode === "stored" && auth.authMode === "supabase" && auth.status === "loading";
  /** True when this deployment has no account backend, so a ledger cannot exist. */
  const ledgerUnconfigured = mode === "stored" && auth.authMode !== "supabase";

  /**
   * The demonstration overlay is this browser's own record store, so it must be
   * re-read whenever the demo business changes. `reloadToken` is what the demo
   * write path bumps after a successful add: without it a newly filed row would
   * stay invisible until the period or business changed, because `overlay` is
   * only ever written by the effect below.
   */
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(DEMO_FINANCE_OVERLAY_KEY);
    } catch {
      raw = null;
    }
    let parsed: unknown = [];
    try {
      parsed = raw ? JSON.parse(raw) : [];
    } catch {
      parsed = [];
    }
    setOverlay(parseDemoOverlay(parsed, state.business.id));
  }, [state.business.id, reloadToken]);

  const persistOverlay = useCallback(
    (rows: FinancialRecord[]): boolean => {
      try {
        const raw = window.localStorage.getItem(DEMO_FINANCE_OVERLAY_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        const others = Array.isArray(parsed)
          ? parsed.filter(
              (entry) =>
                (entry as { businessId?: unknown } | null)?.businessId !== state.business.id,
            )
          : [];
        window.localStorage.setItem(
          DEMO_FINANCE_OVERLAY_KEY,
          JSON.stringify([...others, ...rows]),
        );
        return true;
      } catch {
        return false;
      }
    },
    [state.business.id],
  );

  const demoProducts = useMemo<FinanceProductOption[]>(
    () => financeProductOptions(state.products),
    [state.products],
  );

  const demoEnquiries = useMemo<FinanceEnquiryRef[]>(
    () =>
      scopedConversations(state).map((conversation) => ({
        id: conversation.id,
        productId: conversation.interestedProductId ?? null,
      })),
    [state],
  );

  const demoLeads = useMemo<FinanceLeadRef[]>(
    () =>
      scopedLeads(state).map((lead) => ({
        id: lead.id,
        enquiryId: lead.conversationId,
        // Only the stage name is needed for a count. The estimated value of a
        // lead is never read by this view.
        status: lead.status === "WON" ? "converted" : lead.status.toLowerCase(),
        productId: lead.interestedProductId ?? null,
        currency: "INR",
        convertedAt: null,
      })),
    [state],
  );

  const demoSource = useMemo<FinanceSource>(
    () =>
      buildDemoSource({
        businessId: state.business.id,
        businessName: state.business.name,
        today,
        choice,
        overlay,
        products: demoProducts,
        enquiries: demoEnquiries,
        leads: demoLeads,
      }),
    [state.business.id, state.business.name, today, choice, overlay, demoProducts, demoEnquiries, demoLeads],
  );

  /* the stored business list, exactly as the live Inbox reads it */
  const loadPortfolio = useCallback(async () => {
    setPortfolio({ status: "loading" });
    try {
      const response = await fetch("/api/businesses", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setPortfolio({ status: "unavailable" });
        return;
      }
      const businesses = (payload as { businesses?: unknown } | null)?.businesses;
      setPortfolio({
        status: "ready",
        businesses: Array.isArray(businesses)
          ? (businesses as BusinessView[]).filter(
              (business) => business && typeof business.id === "string",
            )
          : [],
      });
    } catch {
      setPortfolio({ status: "unavailable" });
    }
  }, []);

  useEffect(() => {
    if (mode !== "stored") return;
    // In the local browser demo there is no account and no server bundle that
    // can read a ledger, so `/api/businesses` answers 503 without telling us
    // anything. Promising a read that cannot happen is worse than not making
    // it: the unconfigured state below is reached directly, and no request is
    // issued at all.
    if (auth.authMode !== "supabase") return;
    if (!auth.user) return;
    if (portfolio.status !== "loading") return;
    void loadPortfolio();
  }, [mode, auth.authMode, auth.user?.id, portfolio.status, loadPortfolio]);

  const businesses = useMemo(
    () => (portfolio.status === "ready" ? portfolio.businesses : []),
    [portfolio],
  );

  const selected = useMemo(() => {
    if (businesses.length === 0) return null;
    return businesses.find((business) => business.id === businessId) ?? businesses[0];
  }, [businesses, businessId]);

  /**
   * A result belongs to one account, business and exact period choice. Comparing
   * this key during render hides an old result in the same commit that selects a
   * new business or period; the effect does not get a chance to paint it first.
   * Refresh deliberately keeps the key so the current report can stay readable
   * behind its loading indicator.
   */
  const storedRequestKey = selected && auth.user
    ? JSON.stringify([
        auth.user.id,
        selected.id,
        choice.preset,
        choice.from,
        choice.to,
        choice.currency,
      ])
    : null;

  useEffect(() => {
    if (mode !== "stored") return;
    // The unconfigured state above already explains why nothing can be read,
    // and a request in that state could only ever fail. Never start one.
    if (ledgerUnconfigured) return;
    if (!selected || !storedRequestKey) return;
    const requestKey = storedRequestKey;
    let cancelled = false;
    setRefreshing(true);
    setStored((current) => (
      current.status !== "loading" && current.requestKey === requestKey
        ? current
        : { status: "loading" }
    ));
    void loadStoredReport(selected.id, choice).then((result) => {
      if (cancelled) return;
      setRefreshing(false);
      if (result.status === "blocked") {
        setStored({ status: "blocked", requestKey, title: result.title, body: result.body });
        return;
      }
      setStored({
        status: "ready",
        requestKey,
        businessId: selected.id,
        businessName: selected.name,
        demonstration: false,
        ...result.payload,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [mode, ledgerUnconfigured, selected, choice, reloadToken, storedRequestKey]);

  const recordStored = useCallback(
    async (body: RecordBody): Promise<RecordFormResult> => {
      if (!selected) return { ok: false, message: "Choose a business first." };
      try {
        const response = await fetch(
          `/api/businesses/${encodeURIComponent(selected.id)}/finance/records`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify(body),
          },
        );
        const payload: unknown = await response.json().catch(() => null);
        const envelope = (payload as { error?: { message?: string; fields?: unknown } } | null)?.error;
        if (!response.ok) {
          return {
            ok: false,
            message: envelope?.message ?? "That record was not stored. Nothing was changed.",
            fields: Array.isArray(envelope?.fields)
              ? (envelope?.fields as RecordFormResult["fields"])
              : [],
          };
        }
        setReloadToken((token) => token + 1);
        return { ok: true, message: "Recorded for this business in BizConnect only." };
      } catch {
        return {
          ok: false,
          message: "The request did not complete, so nothing was recorded.",
        };
      }
    },
    [selected],
  );

  const recordDemo = useCallback(
    (body: RecordBody): Promise<RecordFormResult> => {
      const validation = validateRecordInput(body, { today });
      if (!validation.ok) {
        return Promise.resolve({
          ok: false,
          message: validation.message,
          fields: validation.errors,
        });
      }

      // A row outside the period on screen is accepted and stored — it is real
      // demonstration data — but it would not move a single figure, so the
      // owner is told where to look instead of being left to assume the add
      // silently did nothing.
      const outsidePeriod = !demoRowInPeriod(validation.value.occurredOn, demoPeriod);

      const product = demoProducts.find((entry) => entry.id === validation.value.productId);
      const record = demoOverlayRecord(state.business.id, validation.value, {
        productName: product?.name ?? null,
        createdAt: `${today}T00:00:00.000Z`,
      });
      if (isDuplicateDemoRecord(overlay, record)) {
        return Promise.resolve({
          ok: false,
          message: "That demonstration record is already in this browser.",
        });
      }
      const next = [...overlay, record];
      if (!persistOverlay(next)) {
        return Promise.resolve({
          ok: false,
          message: "This browser refused to store the record, so nothing was added.",
        });
      }
      setOverlay(next);
      // The same bump makes the overlay effect re-read what was just written,
      // so the new row is on the dashboard in this commit rather than after a
      // reload, and the report rebuilds from it.
      setReloadToken((token) => token + 1);
      return Promise.resolve({
        ok: true,
        message: outsidePeriod
          ? `Added in this browser only. It falls outside ${demoPeriod.label.toLowerCase()}, so choose a period that contains ${validation.value.occurredOn} to see it in the figures.`
          : "Added to the demonstration figures in this browser only.",
      });
    },
    [demoProducts, demoPeriod, overlay, persistOverlay, state.business.id, today],
  );

  const source: FinanceSource = mode === "demo"
    ? demoSource
    : stored.status !== "loading" && stored.requestKey === storedRequestKey
      ? stored
      : { status: "loading" };

  const financeAiReport = source.status === "ready" ? source.report : null;
  const financeAiBusinessId = source.status === "ready" ? source.businessId : "";
  const financeAiDemonstration = source.status === "ready" && source.demonstration;
  const financeAiBusinessName = source.status === "ready" ? source.businessName : "";

  useEffect(() => {
    publishFinanceAi(financeAiReport ? {
      businessId: financeAiBusinessId,
      report: financeAiReport,
      demonstration: financeAiDemonstration,
      businessName: financeAiBusinessName,
    } : null);
  }, [publishFinanceAi, financeAiReport, financeAiBusinessId, financeAiDemonstration, financeAiBusinessName]);

  const headerNote =
    mode === "demo"
      ? "Deterministic demonstration rows for the demo business, merged with what you add in this browser. They are never written to the ledger."
      : "Your own recorded sales and expenses, read from the ledger for a business on this account.";

  return (
    <div className="h-[calc(100dvh-3.5rem)] overflow-y-auto bg-canvas lg:h-screen">
      <div className="mx-auto w-full min-w-0 max-w-6xl space-y-4 px-3 py-4 sm:px-4 sm:py-5">
        <WorkspaceTabs />
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <BarChart3 size={18} className="text-accent-text" />
                <h1 className="text-base font-bold tracking-tight text-foreground-primary">
                  Financial Intelligence
                </h1>
              </div>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-foreground-muted">
                Recorded sales and expenses only. An enquiry is demand, a converted lead is a stage,
                and neither is income until you record the money.
              </p>
            </div>
            <Pill tone={mode === "demo" ? "amber" : "indigo"}>
              {mode === "demo" ? "Demonstration data" : "Your stored ledger"}
            </Pill>
          </div>
          <div
            className="mt-3 flex flex-wrap items-center gap-1.5 min-w-0"
            role="group"
            aria-label="Financial record source"
          >
            {(
              [
                { id: "demo" as const, label: "Demonstration dataset" },
                { id: "stored" as const, label: "Stored ledger" },
              ]
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={mode === option.id}
                onClick={() => setMode(option.id)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  mode === option.id
                    ? "border-accent bg-accent text-white"
                    : "border-border bg-surface-sunken text-foreground-secondary hover:border-border-strong hover:text-foreground-primary",
                )}
              >
                {option.label}
              </button>
            ))}
            <span className="text-[10px] text-foreground-muted">
              {mode === "demo" ? "this browser" : "your account"}
            </span>
            {source.status === "ready" && (
              <Button type="button" variant="ghost" size="xs" onClick={() => setActiveView("finance-ai")}>
                <Sparkles size={13} className="mr-1" />
                Open Finance AI
              </Button>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-foreground-muted min-w-0">{headerNote}</p>
        </div>

        {authLoading && (
          <Card className="p-4" aria-busy="true">
            <p className="text-sm text-foreground-muted">Checking your account…</p>
            <div className="mt-4 h-16 rounded-xl bg-surface-raised animate-pulse" aria-hidden="true" />
          </Card>
        )}

        {mode === "stored" && !authLoading && auth.authMode !== "supabase" && (
          <Blocked
            title="The stored ledger needs a BizConnect account"
            body="This build runs the local browser demo, so there is no account to own a business and no
              ledger to read. Set AUTH_MODE=supabase with a project to see recorded sales stored in
              Postgres. The demonstration dataset stays available either way."
            action={{ label: "Show the demonstration dataset", onClick: () => setMode("demo") }}
          />
        )}

        {mode === "stored" && auth.authMode === "supabase" && !auth.user && (
          <Blocked
            title="Sign in to read your ledger"
            body="Recorded sales belong to a business on your account, and row level security only returns
              rows for members of that business."
            action={{ label: "Sign in", onClick: () => setAuthOpen(true) }}
          />
        )}

        {mode === "stored"
          && auth.authMode === "supabase"
          && auth.user
          && portfolio.status === "loading" && (
          <Card className="p-4" aria-busy="true">
            <p className="text-sm text-foreground-muted">Loading your businesses…</p>
            <div className="mt-4 h-16 rounded-xl bg-surface-raised animate-pulse" aria-hidden="true" />
          </Card>
        )}

        {mode === "stored"
          && auth.authMode === "supabase"
          && auth.user
          && portfolio.status === "unavailable" && (
          <Blocked
            title="Your businesses could not be loaded"
            body="The account lookup failed, so no ledger was requested. Nothing was changed."
            action={{ label: "Try again", onClick: () => void loadPortfolio() }}
          />
        )}

        {mode === "stored"
          && auth.authMode === "supabase"
          && auth.user
          && portfolio.status === "ready"
          && businesses.length === 0 && (
          <Blocked
            title="You do not own a business yet"
            body="Create a business first — recorded sales are stored against it, and only its members can
              read them."
            action={{ label: "Open Business", onClick: () => setActiveView("business") }}
          />
        )}

        {mode === "stored"
          && auth.authMode === "supabase"
          && auth.user
          && businesses.length > 1 && (
          <div className="flex flex-wrap gap-1.5 min-w-0" role="group" aria-label="Choose a business">
            {businesses.map((business) => (
              <button
                key={business.id}
                type="button"
                aria-pressed={selected?.id === business.id}
                onClick={() => setBusinessId(business.id)}
                className={cn(
                  "rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  selected?.id === business.id
                    ? "border-accent bg-accent-soft text-accent-text"
                    : "border-border bg-surface text-foreground-secondary hover:border-border-strong",
                )}
              >
                {business.name}
              </button>
            ))}
          </div>
        )}

        {mode === "stored"
          && auth.authMode === "supabase"
          && auth.user
          && portfolio.status === "ready"
          && businesses.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-foreground-muted min-w-0">
            <Database size={11} className="shrink-0" />
            <span>
              Rows are written by the API. Only members of {selected?.name ?? "this business"} can read
              them, and a converted lead is never counted as income.
            </span>
          </div>
        )}

        {/* `selected` is null until a business is known, and the ledger is only ever requested for a
            selected business, so this card would otherwise promise a read that never starts. */}
        {source.status === "loading" && selected && (
          <Card className="p-4" aria-busy="true">
            <p className="text-sm text-foreground-muted">Loading the ledger…</p>
            <div className="mt-4 space-y-3" aria-hidden="true">
              <div className="h-24 w-full rounded-xl bg-surface-raised animate-pulse" />
              <div className="h-40 w-full rounded-xl bg-surface-raised animate-pulse" />
            </div>
          </Card>
        )}

        {source.status === "blocked" && (
          <Blocked title={source.title} body={source.body} action={source.action} />
        )}

        {source.status === "ready" && (
          <FinanceDashboard
            today={source.today}
            businessName={source.businessName}
            demonstration={source.demonstration}
            period={source.period}
            report={source.report}
            rows={source.rows}
            products={source.products}
            openLeads={source.openLeads}
            choice={choice}
            onChoice={setChoice}
            onRefresh={() => setReloadToken((token) => token + 1)}
            onRecord={mode === "demo" ? recordDemo : recordStored}
            loading={refreshing}
          />
        )}

        {source.status === "ready" && (
          <FinanceAssistant
            businessId={source.businessId}
            report={source.report}
            demonstration={source.demonstration}
            context={{
              businessId: source.businessId,
              businessName: source.businessName,
              periodLabel: source.period.label,
              source: source.demonstration ? "demo" : "stored",
            }}
          />
        )}
      </div>
    </div>
  );
}
