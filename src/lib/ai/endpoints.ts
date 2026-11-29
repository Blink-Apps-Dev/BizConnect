import { requireJsonContentType, requireMethod, requireSameOrigin } from "../auth/request";
import { apiError, AUTH_UNAVAILABLE_MESSAGE, jsonResponse, UNAUTHENTICATED_MESSAGE } from "../auth/responses";
import { getVerifiedUser, type AuthClient } from "../auth/service";
import { loadBusinesses, type BusinessStore } from "../businesses/service";
import { inspectSupabaseConfig, type EnvLike } from "../supabase/config";
import type { CompletionProvider } from "./provider";
import { financeInstructions, financialAiFacts, selectFinancialFacts, validateFinancialReport } from "./finance";
import type { FinancialReport } from "../finance/types";
import {
  AI_QUESTION_LIMIT, AI_SAMPLE_BUSINESS_ID, AI_SAMPLE_LABEL, customerInstructions,
  ownerInstructions, sampleFacts, selectCustomerFacts, sharedInstructions, unsupportedCustomerQuestion, type WorkspaceCounts,
} from "./sample";

export type AssistantAudience = "owner" | "customer" | "shared" | "finance";
export interface AiEndpointDeps {
  env: EnvLike;
  configured: boolean;
  provider: CompletionProvider;
  budget: AiDemoBudget;
  routing?: { freeOnly: boolean; routeLimit: number };
  /**
   * Only the server bundle that can verify a Supabase session supplies this.
   * The loopback demo never reaches it; a hosted Finance AI request must, so a
   * report posted by a browser is never trusted as proof of ownership.
   */
  session?: () => Promise<{ auth: AuthClient; businesses: BusinessStore }>;
}

export class AiDemoBudget {
  private day = "";
  private used = 0;
  private minute: number[] = [];
  private busy = false;

  acquire(now = Date.now()): boolean {
    const day = new Date(now).toISOString().slice(0, 10);
    if (day !== this.day) { this.day = day; this.used = 0; }
    this.minute = this.minute.filter(t => t > now - 60_000);
    if (this.busy || this.used >= 30 || this.minute.length >= 6) return false;
    this.busy = true;
    this.used++;
    this.minute.push(now);
    return true;
  }

  release(): void { this.busy = false; }
}

export function isLocalAiDemo(request: Request, env: EnvLike): boolean {
  const url = new URL(request.url);
  const hosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const host = request.headers.get("host") ?? url.host;
  let reached: URL;
  try { reached = new URL(`${url.protocol}//${host}`); } catch { return false; }
  if (reached.host !== host || reached.port !== url.port || !hosts.has(reached.hostname)) return false;
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedFor = request.headers.get("x-forwarded-for");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  return env.AUTH_MODE === "local" && env.AI_DEMO_ENABLED === "true" &&
    hosts.has(url.hostname) &&
    (!forwardedHost || forwardedHost === host) &&
    (!forwardedFor || ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(forwardedFor)) &&
    (!forwardedProto || `${forwardedProto}:` === url.protocol);
}

function disabled(): Response {
  return apiError(403, "ai_demo_disabled", "Real AI is disabled. This feature requires explicit server opt-in on a loopback-only local demo; hosted AI access is not enabled.");
}

export function handleAiStatus(request: Request, deps: AiEndpointDeps): Response {
  const method = requireMethod(request, ["GET"]);
  if (method) return apiError(method.status, method.code, method.message);
  const routing = { freeOnly: deps.routing?.freeOnly ?? true, routeLimit: deps.routing?.routeLimit ?? 4 };
  if (!isLocalAiDemo(request, deps.env)) return jsonResponse({ configured: false, enabled: false, routing });
  return jsonResponse({ configured: deps.configured, enabled: true, label: AI_SAMPLE_LABEL, facts: sampleFacts(), limits: { perMinute: 6, perDay: 30, concurrent: 1 }, routing });
}

interface ValidRequest {
  question: string;
  counts?: WorkspaceCounts;
  report?: FinancialReport;
}

export function validateAiRequest(value: unknown, audience: AssistantAudience): ValidRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const allowed = audience === "owner" ? ["question", "businessId", "consent", "counts"] : audience === "finance" ? ["question", "businessId", "consent", "report"] : ["question", "businessId", "consent"];
  if (Object.keys(row).some(k => !allowed.includes(k))) return null;
  if (row.businessId !== AI_SAMPLE_BUSINESS_ID || row.consent !== true || typeof row.question !== "string") return null;
  const question = row.question.trim();
  if (!question || question.length > AI_QUESTION_LIMIT || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(question)) return null;
  let counts: WorkspaceCounts | undefined;
  if (row.counts !== undefined) {
    if (!row.counts || typeof row.counts !== "object" || Array.isArray(row.counts)) return null;
    const c = row.counts as Record<string, unknown>;
    const keys = ["conversations", "needsReply", "leads", "qualified", "converted"];
    if (Object.keys(c).length !== keys.length || !keys.every(k => Number.isSafeInteger(c[k]) && Number(c[k]) >= 0 && Number(c[k]) <= 100_000)) return null;
    if (Number(c.needsReply) > Number(c.conversations) || Number(c.qualified) + Number(c.converted) > Number(c.leads)) return null;
    counts = { conversations: Number(c.conversations), needsReply: Number(c.needsReply), leads: Number(c.leads), qualified: Number(c.qualified), converted: Number(c.converted) };
  }
  if (audience === "finance") {
    if (!validateFinancialReport(row.report) || financialAiFacts(row.report).length === 0) return null;
    return { question, report: row.report };
  }
  return { question, ...(counts ? { counts } : {}) };
}

async function boundedRequestBody(request: Request, maxBytes = 8192): Promise<unknown> {
  if (!request.body) throw new Error("invalid_input");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("input_timeout")), 5000); });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), deadline]);
      if (done) { finished = true; break; }
      size += value.length;
      if (size > maxBytes) throw new Error("payload_too_large");
      chunks.push(value);
    }
  } finally {
    if (timer) clearTimeout(timer);
    if (!finished) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

export async function handleAiQuestion(request: Request, audience: AssistantAudience, deps: AiEndpointDeps): Promise<Response> {
  const method = requireMethod(request, ["POST"]);
  if (method) return apiError(method.status, method.code, method.message);
  if (!isLocalAiDemo(request, deps.env)) return disabled();
  const origin = requireSameOrigin(request);
  if (origin) return apiError(origin.status, origin.code, origin.message);
  const content = requireJsonContentType(request);
  if (content) return apiError(content.status, content.code, content.message);
  let body: unknown;
  try { body = await boundedRequestBody(request, audience === "finance" ? 32 * 1024 : 8192); } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    const large = reason === "payload_too_large";
    const timeout = reason === "input_timeout";
    return apiError(timeout ? 408 : large ? 413 : 400, timeout ? "input_timeout" : large ? "payload_too_large" : "invalid_json", "Send a small valid JSON request within five seconds.");
  }
  const input = validateAiRequest(body, audience);
  if (!input) return apiError(422, "invalid_input", audience === "finance" ? "Use the sample business, a valid computed report, a question of 1–1200 characters, explicit sharing consent, and only permitted fields." : "Use the sample business, a question of 1–1200 characters, explicit sharing consent, and only permitted fields. Shared and customer requests cannot include owner data.");
  if (audience === "customer" && unsupportedCustomerQuestion(input.question)) {
    return apiError(422, "owner_confirmation_required", "That question is outside the approved sample knowledge or needs private/current information. Please contact Bloom Boutique's owner; no message or notification was sent.");
  }
  if (audience !== "customer" && /\b(send|publish|delete|transfer|change\s+(?:the\s+)?permissions|grant\s+access|revoke\s+access)\b/i.test(input.question) && !/\b(draft|explain|how|describe|plan|without|do not|not sending)\b/i.test(input.question)) {
    return apiError(409, "approval_required", "No action was performed. Copilot cannot send, publish, delete, transfer money or change permissions. Ask for a draft or plan, then review it; execution is unavailable here.");
  }
  if (!deps.configured) return apiError(503, "provider_unavailable", "OpenRouter is not configured. Set a server-only API key and model locally. No live inference was performed; there is no template fallback.");
  if (!deps.budget.acquire()) return apiError(429, "rate_limited", "The shared local demo limit is reached (6/minute, 30/day, one request at a time). No request was sent.", { headers: { "retry-after": "60" } });
  try {
    const facts = audience === "finance" ? financialAiFacts(input.report!) : sampleFacts();
    const grounded = audience === "customer" || audience === "finance";
    const result = await deps.provider.complete({
      system: audience === "owner" ? ownerInstructions(facts, input.counts) : audience === "shared" ? sharedInstructions(facts) : audience === "finance" ? financeInstructions(facts) : customerInstructions(facts),
      question: input.question,
      json: grounded,
      task: grounded ? "json" : "text",
    });
    if (!result.ok) return apiError(result.code === "rate_limited" ? 429 : result.code === "no_compatible_model" ? 422 : 503, result.code,
      result.code === "rate_limited" ? "OpenRouter rate-limited this request. Please try later." : result.code === "no_compatible_model" ? "No configured free model supports this task and context. No request was sent and no paid fallback was used." : "The AI provider did not return a usable answer. No action was performed and no template fallback was used.");
    if (grounded) {
      const answer = audience === "finance" ? selectFinancialFacts(result.text, facts) : selectCustomerFacts(result.text, facts);
      if (!answer) return apiError(503, "invalid_provider_response", "The provider returned an ungrounded answer, so it was not displayed. No financial figure was invented.");
      return jsonResponse({ ...answer, audience, provider: "OpenRouter", model: result.model, diagnostics: result.diagnostics, grounding: audience === "finance" ? "LLM-selected, verbatim computed FinancialReport facts" : "LLM-selected, verbatim approved sample facts", executedActions: [] });
    }
    return jsonResponse({ text: result.text, audience, provider: "OpenRouter", model: result.model, diagnostics: result.diagnostics, grounding: audience === "shared" ? "Approved sample knowledge and product help only; no workspace context" : "Sample catalogue and explicitly shared counts; suggestions require owner review", executedActions: [] });
  } catch {
    return apiError(503, "provider_unavailable", "The AI provider is unavailable. No action was performed and no template fallback was used.");
  } finally { deps.budget.release(); }
}
