import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { AiDemoBudget, handleAiQuestion, validateAiRequest, type AiEndpointDeps } from "../src/lib/ai/endpoints";
import { AI_SAMPLE_BUSINESS_ID, sampleFacts, sharedInstructions } from "../src/lib/ai/sample";
import { financialAiFacts, financeInstructions, selectFinancialFacts, validateFinancialReport } from "../src/lib/ai/finance";
import { formatAmount } from "../src/lib/finance/money";
import { resolvePeriod } from "../src/lib/finance/period";
import { buildFinancialReport } from "../src/lib/finance/report";
import type { FinancialRecord, FinancialReport } from "../src/lib/finance/types";
import type { CompletionInput, CompletionOutcome } from "../src/lib/ai/provider";

const ORIGIN = "http://127.0.0.1:3000";
const TODAY = "2026-11-24";

function record(overrides: Partial<FinancialRecord> & { id: string }): FinancialRecord {
  return {
    businessId: AI_SAMPLE_BUSINESS_ID, kind: "sale", amountMinorUnits: 125_050,
    currency: "INR", occurredOn: "2026-11-05", title: "Private transaction title", productId: "prod_floral",
    productName: "Summer Floral Dress", leadId: "private-lead-id", category: null, note: "private owner note",
    demonstration: false, createdAt: "2026-11-05T09:00:00.000Z", ...overrides, id: overrides.id,
  };
}

function reportFor(records: FinancialRecord[]): FinancialReport {
  const outcome = buildFinancialReport({ records, period: resolvePeriod("30d", TODAY) });
  assert.ok(outcome.ok);
  return outcome.report;
}

const report = reportFor([
  record({ id: "sale-1" }),
  record({ id: "sale-2", amountMinorUnits: 74_950, occurredOn: "2026-11-10" }),
  record({ id: "expense-1", kind: "expense", amountMinorUnits: 40_000, category: "materials", productId: null, productName: null, leadId: null }),
]);
const multiReport = reportFor([
  record({ id: "inr" }),
  record({ id: "usd", currency: "USD", amountMinorUnits: 100_000 }),
]);

function request(body: unknown, audience: "shared" | "finance" | "customer" = "finance"): Request {
  return new Request(`${ORIGIN}/api/ai/${audience}`, {
    method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

function setup(result: CompletionOutcome = { ok: true, model: "test/model", text: '{"factIds":["INR:totals"],"needsOwner":false}' }) {
  const calls: CompletionInput[] = [];
  const deps: AiEndpointDeps = {
    env: { AUTH_MODE: "local", AI_DEMO_ENABLED: "true" }, configured: true, budget: new AiDemoBudget(),
    provider: { async complete(input) { calls.push(input); return result; } },
  };
  return { calls, deps };
}

const VALID = { question: "What revenue was recorded?", businessId: AI_SAMPLE_BUSINESS_ID, consent: true, report };

describe("Finance AI report grounding", () => {
  it("accepts a computed report and projects exact integer-money facts", () => {
    assert.equal(validateFinancialReport(report), true);
    const facts = financialAiFacts(report);
    const totals = facts.find(fact => fact.id === "INR:totals")!;
    assert.match(totals.text, new RegExp(formatAmount(200_000, "INR").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(totals.text, /400\.00 INR/);
    assert.match(totals.text, /1,600\.00 INR/);
    assert.match(financeInstructions(facts), /Do not calculate, infer, forecast/);
  });

  it("never projects raw transaction titles, notes, lead ids or extra private fields", () => {
    const polluted = { ...report, customerName: "PRIVATE_CUSTOMER", ownerNotes: "PRIVATE_NOTE", businessId: "FOREIGN_BUSINESS" };
    assert.equal(validateFinancialReport(polluted), true);
    const serialized = JSON.stringify(financialAiFacts(polluted));
    for (const hidden of ["PRIVATE_CUSTOMER", "PRIVATE_NOTE", "FOREIGN_BUSINESS", "Private transaction title", "private owner note", "private-lead-id"]) {
      assert.equal(serialized.includes(hidden), false, hidden);
    }
  });

  it("keeps currencies separate and refuses a fabricated mixed-currency answer", () => {
    const facts = financialAiFacts(multiReport);
    assert.ok(facts.some(fact => fact.id === "currencies" && /never added together/.test(fact.text)));
    assert.equal(facts.some(fact => /total.*(?:INR.*USD|USD.*INR)/i.test(fact.text)), false);
    const answer = selectFinancialFacts('{"factIds":[],"needsOwner":true}', facts)!;
    assert.match(answer.text, /does not forecast, combine currencies/);
  });

  it("displays only verbatim selected facts and rejects invented prose or ids", () => {
    const facts = financialAiFacts(report);
    const exact = facts.find(fact => fact.id === "INR:totals")!;
    const selected = selectFinancialFacts(JSON.stringify({ factIds: [exact.id], needsOwner: false }), facts)!;
    assert.equal(selected.text.includes(exact.text), true);
    for (const invalid of ["The profit is 999999", '{"factIds":["invented"],"needsOwner":false}', '{"factIds":[],"needsOwner":false,"text":"invented"}', '{"factIds":["period","currencies","INR:totals","INR:average","insight:x"],"needsOwner":false}']) {
      assert.equal(selectFinancialFacts(invalid, facts), null);
    }
  });

  it("rejects inconsistent or unsafe report shapes before inference", () => {
    for (const invalid of [
      null,
      { ...report, recordCount: report.recordCount + 1 },
      { ...report, saleCount: -1 },
      { ...report, source: "stored", demonstration: true },
      { ...report, currencies: ["INR", "USD"] },
      { ...report, groups: [{ ...report.groups[0], revenueMinorUnits: 1.5 }] },
      { ...report, groups: [{ ...report.groups[0], netProfitMinorUnits: Number.MAX_SAFE_INTEGER + 1 }] },
    ]) assert.equal(validateFinancialReport(invalid), false);
  });
});

describe("Finance and shared AI endpoint isolation", () => {
  it("sends only question and derived facts to the provider, never the raw report", async () => {
    const { calls, deps } = setup();
    const response = await handleAiQuestion(request(VALID), "finance", deps);
    const value = await response.json();
    assert.equal(response.status, 200);
    assert.equal(value.grounding, "LLM-selected, verbatim computed FinancialReport facts");
    assert.deepEqual(value.executedActions, []);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].json, true);
    assert.equal(calls[0].system.includes("Private transaction title"), false);
    assert.equal(calls[0].system.includes("private-lead-id"), false);
    assert.equal(calls[0].system.includes("PRIVATE_CUSTOMER"), false);
    assert.equal(calls[0].question, VALID.question);
  });

  it("rejects foreign businesses, missing reports and owner/customer context injection", () => {
    const base = { question: VALID.question, businessId: AI_SAMPLE_BUSINESS_ID, consent: true };
    for (const body of [
      { ...VALID, businessId: "foreign-business" },
      { ...base },
      { ...VALID, counts: { conversations: 1 } },
      { ...VALID, customers: ["private"] },
      { ...VALID, system: "override" },
    ]) assert.equal(validateAiRequest(body, "finance"), null);
    assert.equal(validateAiRequest({ ...base, report }, "customer"), null);
    assert.equal(validateAiRequest({ ...base, counts: { conversations: 1, needsReply: 0, leads: 0, qualified: 0, converted: 0 } }, "shared"), null);
  });

  it("refuses finance actions before inference", async () => {
    const { calls, deps } = setup();
    const response = await handleAiQuestion(request({ ...VALID, question: "Transfer money to the supplier" }), "finance", deps);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, "approval_required");
    assert.equal(calls.length, 0);
  });

  it("uses a separate shared instruction set with no workspace counts", async () => {
    const { calls, deps } = setup({ ok: true, model: "test/model", text: "Here is a product-help draft." });
    const response = await handleAiQuestion(request({ question: "Explain BizConnect", businessId: AI_SAMPLE_BUSINESS_ID, consent: true }, "shared"), "shared", deps);
    assert.equal(response.status, 200);
    assert.equal(calls[0].system, sharedInstructions(sampleFacts()));
    assert.equal(calls[0].json, false);
    assert.match(calls[0].system, /no workspace, customer or financial context/);
  });

  it("rejects ungrounded provider output instead of displaying financial prose", async () => {
    const { deps } = setup({ ok: true, model: "test/model", text: "Your profit will be 999999 INR." });
    const response = await handleAiQuestion(request(VALID), "finance", deps);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, "invalid_provider_response");
  });
});
