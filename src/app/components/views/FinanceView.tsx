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
import { BarChart3, Database, ShieldAlert } from "lucide-react";
import { Button, Card, Pill, SectionTitle } from "@/components/ui";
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
  type FinancePeriodChoice,
} from "@/app/components/finance/FinanceDashboard";
import type { RecordBody, RecordFormResult } from "@/app/components/finance/RecordForm";
import { FinanceAssistant } from "@/app/components/finance/FinanceAssistant";
import { WorkspaceTabs } from "./WorkspaceTabs";

/* ------------------------------------------------------------------ */
/* Shared shapes                                                      */
/* ------------------------------------------------------------------ */

type FinanceSource =
  | { status: "loading" }
  | { status: "blocked"; title: string; body: string; action?: { label: string; onClick: () => void } }
  | {
      status: "ready";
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
    <Card className="p-6 max-w-2xl">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
          <ShieldAlert size={18} className="text-slate-500" />
        </div>
        <div className="min-w-0">
          <h3 className="text-base font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif]">
            {title}
          </h3>
          <p className="text-sm text-slate-600 mt-1.5">{body}</p>
          {action && (
            <div className="mt-4">
              <Button onClick={action.onClick}>{action.label}</Button>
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

  /* the demo overlay belongs to this browser only */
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
  }, [state.business.id]);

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
    if (auth.authMode !== "supabase" || !auth.user) return;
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

  useEffect(() => {
    if (mode !== "stored") return;
    if (!selected) return;
    let cancelled = false;
    setRefreshing(true);
    setStored((current) => (current.status === "ready" ? current : { status: "loading" }));
    void loadStoredReport(selected.id, choice).then((result) => {
      if (cancelled) return;
      setRefreshing(false);
      if (result.status === "blocked") {
        setStored({ status: "blocked", title: result.title, body: result.body });
        return;
      }
      setStored({
        status: "ready",
        businessName: selected.name,
        demonstration: false,
        ...result.payload,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [mode, selected, choice, reloadToken]);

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
      return Promise.resolve({
        ok: true,
        message: "Added to the demonstration figures in this browser only.",
      });
    },
    [demoProducts, overlay, persistOverlay, state.business.id, today],
  );

  const source: FinanceSource = mode === "demo" ? demoSource : stored;

  const headerNote =
    mode === "demo"
      ? "Deterministic demonstration rows for the demo business, merged with what you add in this browser. They are never written to the ledger."
      : "Your own recorded sales and expenses, read from the ledger for a business on this account.";

  return (
    <div className="h-[calc(100dvh-3.5rem)] lg:h-screen overflow-y-auto bg-slate-50/40">
      <div className="px-4 py-5 mx-auto w-full max-w-5xl min-w-0 space-y-5">
        <WorkspaceTabs />
        <div className="min-w-0">
          <SectionTitle
            title="Financial Intelligence"
            subtitle="Recorded sales and expenses only. An enquiry is demand, a converted lead is a stage, and neither is income until you record the money."
            action={
              <Pill tone={mode === "demo" ? "amber" : "indigo"}>
                <BarChart3 size={11} className="mr-1" />
                {mode === "demo" ? "Demonstration data" : "Your stored ledger"}
              </Pill>
            }
          />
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
                  "rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  mode === option.id
                    ? "bg-[#0F172A] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                )}
              >
                {option.label}
              </button>
            ))}
            <span className="text-[10px] text-slate-400">
              {mode === "demo" ? "this browser" : "your account"}
            </span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500 min-w-0">{headerNote}</p>
        </div>

        {mode === "stored" && auth.authMode !== "supabase" && (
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
          <Card className="p-6" aria-busy="true">
            <p className="text-sm text-slate-500">Loading your businesses…</p>
            <div className="mt-4 h-16 rounded-xl bg-slate-100 animate-pulse" aria-hidden="true" />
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
                  "rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                  selected?.id === business.id
                    ? "border-[#4F46E5] bg-[#EEF2FF] text-[#4F46E5]"
                    : "border-[#E2E8F0] bg-white text-slate-600 hover:border-[#CBD5E1]",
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
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 min-w-0">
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
          <Card className="p-6" aria-busy="true">
            <p className="text-sm text-slate-500">Loading the ledger…</p>
            <div className="mt-4 space-y-3" aria-hidden="true">
              <div className="h-24 w-full rounded-xl bg-slate-100 animate-pulse" />
              <div className="h-40 w-full rounded-xl bg-slate-100 animate-pulse" />
            </div>
          </Card>
        )}

        {source.status === "blocked" && (
          <Blocked title={source.title} body={source.body} />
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
            report={source.report}
            demonstration={source.demonstration}
          />
        )}
      </div>
    </div>
  );
}
