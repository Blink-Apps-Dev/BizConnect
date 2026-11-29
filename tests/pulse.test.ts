import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { BUSINESS_ID, createSeedWorkspace } from "../src/lib/domain/seed";
import type { WorkspaceState } from "../src/lib/domain/types";
import type { FinancialRecord, FinancialReport } from "../src/lib/finance/types";
import { buildFinancialReport } from "../src/lib/finance/report";
import {
  deriveBizConnectPulse,
  type PulseFinanceSnapshot,
} from "../src/lib/workspace/pulse";

const BIZ = BUSINESS_ID;
const PERIOD = {
  from: "2026-11-01",
  to: "2026-11-30",
  preset: "30d" as const,
  label: "01–30 Nov 2026",
};

function financialRecord(
  overrides: Partial<FinancialRecord> & Pick<FinancialRecord, "id" | "kind">
): FinancialRecord {
  return {
    businessId: BIZ,
    amountMinorUnits: 100_000,
    currency: "INR",
    occurredOn: "2026-11-10",
    title: "Recorded item",
    productId: null,
    productName: null,
    leadId: null,
    category: null,
    note: null,
    demonstration: false,
    createdAt: null,
    ...overrides,
  };
}

function storedReport(records?: FinancialRecord[]): FinancialReport {
  const result = buildFinancialReport({
    records:
      records ??
      [
        financialRecord({
          id: "fin_sale",
          kind: "sale",
          productId: "prod_floral",
          productName: "Summer Floral Dress",
        }),
        financialRecord({
          id: "fin_expense",
          kind: "expense",
          amountMinorUnits: 200_000,
          category: "materials",
        }),
        financialRecord({
          id: "fin_usd",
          kind: "sale",
          amountMinorUnits: 500_000,
          currency: "USD",
          productId: "prod_floral",
          productName: "Summer Floral Dress",
        }),
        financialRecord({ id: "fin_bad", kind: "expense", amountMinorUnits: -1 }),
      ],
    period: PERIOD,
    preferredCurrency: "INR",
  });
  assert.ok(result.ok);
  return result.report;
}

function snapshot(report = storedReport()): PulseFinanceSnapshot {
  return {
    businessId: BIZ,
    report,
    demonstration: false,
    businessName: "Bloom Boutique",
  };
}

function emptyWorkspace(): WorkspaceState {
  const state = createSeedWorkspace();
  return {
    ...state,
    conversations: state.conversations.map((conversation) => ({
      ...conversation,
      needsReply: false,
    })),
    leads: state.leads.map((lead) => ({ ...lead, notes: [] })),
    activity: [],
  };
}

describe("BizConnect Pulse — evidence and scope", () => {
  it("reports unavailable instead of inventing priorities before workspace data exists", () => {
    const pulse = deriveBizConnectPulse({ workspace: null, financeSnapshot: null });
    assert.equal(pulse.status, "unavailable");
    assert.equal(pulse.businessId, null);
    assert.deepEqual(pulse.priorities, []);
    assert.deepEqual(pulse.counts, { needsReply: 0, followUpLeads: 0 });
    assert.equal(pulse.finance.status, "unavailable");
  });

  it("derives the two seeded owner priorities without a loaded finance report", () => {
    const state = createSeedWorkspace();
    const pulse = deriveBizConnectPulse({ workspace: state, financeSnapshot: null });
    assert.equal(pulse.status, "ready");
    assert.deepEqual(pulse.counts, { needsReply: 2, followUpLeads: 2 });
    assert.deepEqual(pulse.priorities.map((priority) => priority.kind), ["enquiries", "leads"]);
    assert.equal(pulse.priorities[0].action.targetId, "conv_neha");
    assert.equal(pulse.priorities[1].action.targetId, "lead_rohit");
    assert.equal(pulse.finance.status, "unavailable");
    assert.equal(pulse.finance.reason, "not-loaded");
  });

  it("shows an honest empty state when the available records establish no priority", () => {
    const pulse = deriveBizConnectPulse({
      workspace: emptyWorkspace(),
      financeSnapshot: null,
    });
    assert.equal(pulse.status, "empty");
    assert.deepEqual(pulse.priorities, []);
    assert.deepEqual(pulse.counts, { needsReply: 0, followUpLeads: 0 });
  });

  it("does not treat lead age or potential value as proof that follow-up is needed", () => {
    const state = emptyWorkspace();
    state.leads = state.leads.map((lead) => ({
      ...lead,
      status: lead.status === "WON" ? "QUALIFIED" : lead.status,
      lastInteractionAt: "2020-01-01T00:00:00.000Z",
      potentialValueInr: 999_999,
    }));
    const pulse = deriveBizConnectPulse({ workspace: state, financeSnapshot: null });
    assert.equal(pulse.counts.followUpLeads, 0);
    assert.equal(pulse.priorities.some((priority) => priority.kind === "leads"), false);
  });

  it("excludes foreign conversations, leads and activity from every count and target", () => {
    const state = createSeedWorkspace();
    const foreignConversation = {
      ...state.conversations[0],
      id: "conv_foreign",
      businessId: "biz_other",
      needsReply: true,
      lastMessageAt: "2099-01-01T00:00:00.000Z",
    };
    const foreignLead = {
      ...state.leads[0],
      id: "lead_foreign",
      businessId: "biz_other",
      notes: [{ id: "note_foreign", body: "Call now", author: "Other", at: "2099-01-01T00:00:00.000Z" }],
    };
    const pulse = deriveBizConnectPulse({
      workspace: {
        ...state,
        conversations: [foreignConversation, ...state.conversations],
        leads: [foreignLead, ...state.leads],
        activity: [
          {
            id: "act_foreign",
            businessId: "biz_other",
            at: "2099-01-01T00:00:00.000Z",
            type: "lead_note_added",
            title: "Foreign note",
            detail: "Foreign detail",
            actor: "owner",
            leadId: "lead_foreign",
          },
          ...state.activity,
        ],
      },
      financeSnapshot: null,
    });
    assert.deepEqual(pulse.counts, { needsReply: 2, followUpLeads: 2 });
    assert.equal(pulse.priorities[0].records.some((record) => record.id === "conv_foreign"), false);
    assert.equal(pulse.priorities[1].records.some((record) => record.id === "lead_foreign"), false);
  });

  it("uses explicit follow-up evidence without turning its wording into a deadline", () => {
    const state = emptyWorkspace();
    state.leads = state.leads.map((lead) =>
      lead.id === "lead_rohit"
        ? {
            ...lead,
            notes: [
              {
                id: "note_delivery",
                body: "Asked for delivery before Friday.",
                author: "Owner",
                at: "2026-11-20T10:00:00.000Z",
              },
            ],
          }
        : lead
    );
    const priority = deriveBizConnectPulse({ workspace: state, financeSnapshot: null })
      .priorities.find((item) => item.kind === "leads");
    assert.ok(priority);
    assert.match(priority.summary, /before Friday/);
    assert.match(priority.reason, /no due date or urgency is inferred/);
    assert.equal(priority.action.targetId, "lead_rohit");
  });

  it("is deterministic, does not mutate inputs and supports a finance priority", () => {
    const state = createSeedWorkspace();
    const financeSnapshot = snapshot();
    const before = JSON.stringify({ state, financeSnapshot });
    const first = deriveBizConnectPulse({ workspace: state, financeSnapshot });
    const second = deriveBizConnectPulse({ workspace: state, financeSnapshot });
    assert.deepEqual(first, second);
    assert.equal(JSON.stringify({ state, financeSnapshot }), before);
    assert.deepEqual(first.priorities.map((priority) => priority.kind), [
      "enquiries",
      "leads",
      "finance",
    ]);
    const finance = first.priorities[2];
    assert.equal(finance.action.view, "finance");
    assert.match(finance.summary, /recorded revenue|expenses|outflow|shortfall/i);
    assert.ok(finance.evidence.some((item) => item.includes("USD")));
    assert.ok(finance.evidence.some((item) => item.includes("1 additional record was excluded")));
  });
});

describe("BizConnect Pulse — selected finance report integrity", () => {
  it("excludes a demonstration snapshot even when its business id matches", () => {
    const state = createSeedWorkspace();
    const pulse = deriveBizConnectPulse({
      workspace: state,
      financeSnapshot: { ...snapshot(), demonstration: true },
    });
    assert.equal(pulse.finance.status, "unavailable");
    assert.equal(pulse.finance.reason, "demonstration");
    assert.equal(pulse.priorities.some((priority) => priority.kind === "finance"), false);
  });

  it("excludes a last-loaded report that belongs to another business", () => {
    const pulse = deriveBizConnectPulse({
      workspace: createSeedWorkspace(),
      financeSnapshot: { ...snapshot(), businessId: "biz_other", businessName: "Other" },
    });
    assert.equal(pulse.finance.status, "unavailable");
    assert.equal(pulse.finance.reason, "different-business");
  });

  it("never turns an empty stored period into a real zero-rupee result", () => {
    const result = buildFinancialReport({ records: [], period: PERIOD });
    assert.ok(result.ok);
    const pulse = deriveBizConnectPulse({
      workspace: createSeedWorkspace(),
      financeSnapshot: snapshot(result.report),
    });
    assert.equal(pulse.finance.status, "unavailable");
    assert.equal(pulse.finance.reason, "no-records");
    assert.equal(pulse.priorities.some((priority) => priority.kind === "finance"), false);
  });

  it("requires a stored source and a nonempty primary group", () => {
    const report = storedReport();
    for (const patched of [
      { ...report, source: "none" as const },
      { ...report, primary: null },
      { ...report, primary: { ...report.primary!, recordCount: 0, empty: true } },
    ]) {
      const pulse = deriveBizConnectPulse({
        workspace: createSeedWorkspace(),
        financeSnapshot: snapshot(patched),
      });
      assert.equal(pulse.finance.status, "unavailable");
      assert.equal(pulse.finance.reason, "no-records");
    }
  });

  it("does not display a finance priority when the selected report has no usable insight", () => {
    const report = { ...storedReport(), insights: [] };
    const pulse = deriveBizConnectPulse({
      workspace: createSeedWorkspace(),
      financeSnapshot: snapshot(report),
    });
    assert.equal(pulse.finance.status, "ready");
    assert.equal(pulse.priorities.some((priority) => priority.kind === "finance"), false);
  });
});

describe("BizConnect Pulse — first-screen registration and boundaries", () => {
  const root = path.resolve(__dirname, "..", "..");
  const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

  it("registers Pulse in the complete desktop, mobile and view navigation model", () => {
    assert.match(read("src/app/page.tsx"), /pulse: PulseView,/);
    assert.match(read("src/app/components/layout/Sidebar.tsx"), /id: "pulse", label: "Pulse"/);
    assert.match(read("src/app/components/layout/MobileNav.tsx"), /id: "pulse", label: "Pulse"/);
    assert.match(read("src/app/context/AppContext.tsx"), /\| "pulse"/);
    assert.match(read("src/app/context/AppContext.tsx"), /pulse: "radial-gradient/);
    assert.match(read("src/app/context/AppContext.tsx"), /useState<ViewId>\("pulse"\)/);
    assert.match(read("src/app/context/AppContext.tsx"), /setOnboardingDone\(true\);\s*setActiveView\("pulse"\)/);
  });

  it("shows every finance disclosure instead of truncating evidence in the card", () => {
    const source = read("src/app/components/views/PulseView.tsx");
    assert.match(source, /priority\.evidence\.map\(/);
    assert.doesNotMatch(source, /priority\.evidence\.slice/);
  });

  it("keeps the pure derivation free of clocks, network, storage and mutation actions", () => {
    const source = read("src/lib/workspace/pulse.ts");
    assert.doesNotMatch(source, /Date\.now|new Date|fetch\(|localStorage|sessionStorage|XMLHttpRequest/);
    assert.doesNotMatch(source, /setActiveView|selectConversation|selectLead|dispatch\(/);
  });
});
