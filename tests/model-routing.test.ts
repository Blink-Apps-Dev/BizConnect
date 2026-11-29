import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { createOpenRouterProvider } from "../src/lib/ai/openrouter.server";
import {
  compatibleModels,
  estimateInputTokens,
  fetchModelCatalogue,
  parseModelCatalogue,
  publicCatalogue,
  routingConfiguration,
  routingStatus,
} from "../src/lib/ai/models.server";
import type { CompletionDiagnostics, CompletionOutcome, ModelRouteRequest } from "../src/lib/ai/provider";

const CATALOGUE_URL = "https://openrouter.ai/api/v1/models";
const CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const KEY = "sk-or-model-routing-test-secret-never-display";
const PRIMARY = "vendor/primary:free";
const COMMON = "vendor/common:free";
const TEXT = "vendor/text:free";
const VISION = "vendor/vision:free";
const JSON_MODEL = "vendor/json:free";
const BASE_ENV = {
  OPENROUTER_API_KEY: KEY,
  OPENROUTER_MODEL: PRIMARY,
  OPENROUTER_FALLBACK_MODELS: COMMON,
  OPENROUTER_TEXT_FALLBACK_MODELS: TEXT,
  OPENROUTER_VISION_FALLBACK_MODELS: VISION,
};
const INPUT: ModelRouteRequest = { system: "Use supplied facts.", question: "What is recorded?", json: false };
const IMAGE = "data:image/png;base64,iVBORw0KGgo=";

type CatalogueRowOverrides = Record<string, unknown>;

function catalogueRow(id: string, overrides: CatalogueRowOverrides = {}): Record<string, unknown> {
  return {
    id,
    name: `Display name for ${id}`,
    context_length: 128_000,
    architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    supported_parameters: [],
    pricing: { prompt: "0", completion: "0", request: "0" },
    endpoints: [{ path: "/api/v1/chat/completions" }],
    ...overrides,
  };
}

function catalogue(rows: unknown[] = [PRIMARY, COMMON, TEXT, VISION, JSON_MODEL].map(id => catalogueRow(id))): Response {
  return new Response(JSON.stringify({ data: rows }), { headers: { "Content-Type": "application/json" } });
}

function chatPayload(model = PRIMARY, content: unknown = "A grounded answer."): Record<string, unknown> {
  return { model, choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }] };
}

function chatResponse(value: unknown = chatPayload(), status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}

function requestBody(init: RequestInit | undefined): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

interface Call {
  url: RequestInfo | URL | undefined;
  init: RequestInit | undefined;
}

function mockTransport(options: {
  rows?: unknown[];
  chatStatus?: number;
  responder?: string;
  content?: unknown;
  catalogueStatus?: number;
  catalogueError?: Error;
} = {}) {
  const calls: Call[] = [];
  const chatCalls: Call[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    calls.push({ url, init });
    if (String(url) === CATALOGUE_URL) {
      if (options.catalogueError) throw options.catalogueError;
      if (options.catalogueStatus) return new Response(JSON.stringify({ error: "catalogue unavailable" }), { status: options.catalogueStatus });
      return catalogue(options.rows ?? [PRIMARY, COMMON, TEXT, VISION, JSON_MODEL].map(id => catalogueRow(id)));
    }
    assert.equal(String(url), CHAT_URL);
    chatCalls.push(calls[calls.length - 1]);
    return chatResponse(chatPayload(options.responder ?? PRIMARY, options.content), options.chatStatus ?? 200);
  };
  return { fetcher, calls, chatCalls };
}

function assertSanitized(value: unknown): void {
  const serialized = JSON.stringify(value);
  assert.equal(serialized.includes(KEY), false);
}

function diagnostics(outcome: CompletionOutcome): CompletionDiagnostics {
  assert.ok(outcome.diagnostics);
  return outcome.diagnostics;
}

async function complete(options: Parameters<typeof mockTransport>[0] = {}, input: ModelRouteRequest = INPUT) {
  const transport = mockTransport(options);
  const provider = createOpenRouterProvider(BASE_ENV, transport.fetcher, { at: 0, models: [] });
  const outcome = await provider.complete(input);
  assertSanitized(outcome);
  return { ...transport, outcome };
}

function withCache(): CatalogueCache {
  return { at: 0, models: [] };
}

interface CatalogueCache {
  at: number;
  models: ReturnType<typeof parseModelCatalogue>;
}

describe("model catalogue metadata and route compatibility", () => {
  it("parses the real OpenRouter metadata shape into the current routing shape", () => {
    const models = parseModelCatalogue({ data: [
      catalogueRow("vendor/text-model:free", {
        name: "Text model",
        context_length: 32_000,
        architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
        supported_parameters: ["temperature", "response_format"],
      }),
      catalogueRow("vendor/paid-model", {
        pricing: { prompt: "0.000001", completion: "0.000002", request: "0.0001" },
      }),
    ] });
    assert.deepEqual(models, [
      {
        id: "vendor/text-model:free", name: "Text model", contextLength: 32_000,
        inputModalities: ["text", "image"], supportedParameters: ["temperature", "response_format"],
        promptPrice: 0, completionPrice: 0, supportsJson: true, free: true, chatCompletions: true,
      },
      {
        id: "vendor/paid-model", name: "Display name for vendor/paid-model", contextLength: 128_000,
        inputModalities: ["text"], supportedParameters: [], promptPrice: 0.000001, completionPrice: 0.000002,
        supportsJson: false, free: false, chatCompletions: true,
      },
    ]);
  });

  it("requires a :free id and zero prices for every catalogue pricing field", () => {
    const rows = [
      catalogueRow("vendor/no-suffix"),
      catalogueRow("vendor/no-suffix:free", { pricing: { prompt: "0.000001", completion: "0", request: "0" } }),
      catalogueRow("vendor/hidden-cost:free", { pricing: { prompt: "0", completion: "0", request: "0", image: "0.000001" } }),
      catalogueRow("vendor/missing-price:free", { pricing: { prompt: "0", completion: "0" } }),
      catalogueRow("vendor/all-zero:free", { pricing: { prompt: "0.0", completion: ".0", request: "0.000", image: "0" } }),
    ];
    const models = parseModelCatalogue({ data: rows });
    assert.deepEqual(models.filter(model => model.free).map(model => model.id), ["vendor/all-zero:free"]);
    assert.equal(models.find(model => model.id === "vendor/hidden-cost:free")?.free, false);
    assert.equal(models.some(model => model.id === "vendor/missing-price:free"), false);
    const freeModel = models.find(model => model.free)!;
    assert.equal(freeModel.promptPrice, 0);
    assert.equal(freeModel.completionPrice, 0);
  });

  it("fails closed for malformed, unsafe, duplicate or incomplete catalogue rows", () => {
    for (const value of [null, [], {}, { data: {} }, { data: Array(1001).fill(null) }]) {
      assert.throws(() => parseModelCatalogue(value), /invalid_catalogue/);
    }
    for (const value of [
      { data: [null] },
      { data: [catalogueRow("unsafe/model?query=secret")] },
      { data: [catalogueRow("vendor/no-context", { context_length: "128000" })] },
      { data: [catalogueRow("vendor/zero-context", { context_length: 0 })] },
      { data: [catalogueRow("vendor/no-image-metadata", { architecture: undefined })] },
      { data: [catalogueRow("vendor/no-text-output", { architecture: { input_modalities: ["text"], output_modalities: [] } })] },
      { data: [catalogueRow("vendor/no-chat", { endpoints: [{ path: "/api/v1/completions" }] })] },
    ]) {
      assert.deepEqual(parseModelCatalogue(value), []);
    }
    assert.equal(parseModelCatalogue({ data: [catalogueRow(PRIMARY), catalogueRow(PRIMARY)] }).length, 1);
    assert.equal(parseModelCatalogue({ data: [catalogueRow(PRIMARY, { endpoints: ["/api/v1/chat/completions"] })] }).length, 1);
    assert.equal(parseModelCatalogue({ data: [catalogueRow(PRIMARY, { endpoints: undefined })] }).length, 1);
  });

  it("selects at most four unique models, ordered primary, common, then task-specific", () => {
    const config = routingConfiguration(BASE_ENV)!;
    const rows = [PRIMARY, COMMON, TEXT, VISION, JSON_MODEL, "vendor/fifth:free"].map(id => catalogueRow(id,
      [PRIMARY, COMMON, VISION].includes(id) ? { architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] } } : {},
    ));
    const models = parseModelCatalogue({ data: rows });
    assert.deepEqual(compatibleModels(models, config, INPUT).map(model => model.id), [PRIMARY, COMMON, TEXT]);
    assert.deepEqual(compatibleModels(models, config, { ...INPUT, imageDataUrl: IMAGE }).map(model => model.id), [PRIMARY, COMMON, VISION]);
    assert.deepEqual(compatibleModels(models, {
      ...config,
      fallbacks: [COMMON, TEXT, VISION, JSON_MODEL],
      textFallbacks: [],
    }, INPUT).map(model => model.id), [PRIMARY, COMMON, TEXT, VISION]);
    assert.equal(compatibleModels(models, config, { ...INPUT, question: "x".repeat(400_000) }).length, 0);
  });

  it("requires image modality and a valid data URL for vision", () => {
    const config = routingConfiguration(BASE_ENV)!;
    const models = parseModelCatalogue({ data: [catalogueRow(PRIMARY), catalogueRow(VISION, {
      architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
    })] });
    assert.deepEqual(compatibleModels(models, config, { ...INPUT, task: "vision", imageDataUrl: IMAGE }).map(model => model.id), [VISION]);
    assert.deepEqual(compatibleModels(models, config, { ...INPUT, task: "text", imageDataUrl: IMAGE }), []);
    for (const imageDataUrl of [
      "https://attacker.test/image.png", "data:text/plain;base64,SGVsbG8=", "data:image/png,not-base64",
      "data:image/svg+xml;base64,PHN2Zz4=", "data:image/png;base64,***", IMAGE + IMAGE,
    ]) {
      assert.deepEqual(compatibleModels(models, config, { ...INPUT, task: "vision", imageDataUrl }), []);
    }
    assert.deepEqual(compatibleModels(models, config, { ...INPUT, task: "vision" }), []);
    assert.deepEqual(compatibleModels(models, config, { ...INPUT, task: "text", imageDataUrl: "https://attacker.test/image.png" }), []);
    assert.deepEqual(compatibleModels(models, config, { ...INPUT, imageDataUrl: IMAGE }).map(model => model.id), [VISION]);
  });

  it("requires structured/JSON metadata for JSON tasks and estimates image context", () => {
    const config = routingConfiguration(BASE_ENV)!;
    const models = parseModelCatalogue({ data: [
      catalogueRow(PRIMARY),
      catalogueRow(JSON_MODEL, { supported_parameters: ["structured_outputs"] }),
    ] });
    const jsonConfig = { ...config, fallbacks: [COMMON, JSON_MODEL] };
    assert.deepEqual(compatibleModels(models, jsonConfig, { ...INPUT, task: "json", json: false }), []);
    assert.deepEqual(compatibleModels(models, jsonConfig, { ...INPUT, json: true }).map(model => model.id), [JSON_MODEL]);
    assert.deepEqual(compatibleModels(models, jsonConfig, { ...INPUT, json: true, task: "json" }).map(model => model.id), [JSON_MODEL]);
    assert.deepEqual(compatibleModels(models, config, { ...INPUT, json: true, task: "text" }), []);
    const imageModel = parseModelCatalogue({ data: [catalogueRow(VISION, {
      context_length: 100_000,
      architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
    })] })[0];
    assert.ok(estimateInputTokens({ ...INPUT, imageDataUrl: IMAGE }, imageModel) > estimateInputTokens(INPUT, imageModel));
    assert.equal(estimateInputTokens({ ...INPUT, imageDataUrl: "not-a-data-url" }, imageModel), Number.MAX_SAFE_INTEGER);
    assert.equal(routingStatus(BASE_ENV).freeOnly, true);
    assert.equal(routingStatus({ OPENROUTER_API_KEY: KEY, OPENROUTER_MODEL: PRIMARY, OPENROUTER_FREE_ONLY: "false" }).freeOnly, false);
    assert.equal(routingStatus({ OPENROUTER_API_KEY: KEY, OPENROUTER_MODEL: PRIMARY, OPENROUTER_FREE_ONLY: "FALSE" }).freeOnly, true);
  });
});

describe("routed OpenRouter completion", () => {
  it("uses the primary after fetching the catalogue before chat", async () => {
    const { outcome, calls, chatCalls } = await complete();
    assert.deepEqual(calls.map(call => String(call.url)), [CATALOGUE_URL, CHAT_URL]);
    assert.equal(chatCalls.length, 1);
    assert.deepEqual(outcome, {
      ok: true, text: "A grounded answer.", model: PRIMARY,
      diagnostics: { task: "text", freeOnly: true, attemptedModels: [PRIMARY, COMMON, TEXT], usedFallback: false, catalogueStatus: "fresh" },
    });
    const body = requestBody(chatCalls[0].init);
    assert.equal(body.model, PRIMARY);
    assert.deepEqual(body.models, [PRIMARY, COMMON, TEXT]);
    assert.equal(new Headers(chatCalls[0].init?.headers).get("Authorization"), `Bearer ${KEY}`);
    assert.equal(new Headers(calls[0].init?.headers).get("Authorization"), null);
    assert.deepEqual(body.provider, {
      allow_fallbacks: true, require_parameters: true, data_collection: "deny",
      max_price: { prompt: 0, completion: 0 },
    });
    assert.deepEqual(body.messages, [
      { role: "system", content: INPUT.system }, { role: "user", content: INPUT.question },
    ]);
  });

  it("represents provider failover with one models array and accepts the actual fallback responder", async () => {
    const { outcome, chatCalls } = await complete({ responder: TEXT });
    assert.equal(outcome.ok, true);
    if (outcome.ok) {
      assert.equal(outcome.model, TEXT);
      assert.equal(diagnostics(outcome).usedFallback, true);
      assert.deepEqual(diagnostics(outcome).attemptedModels, [PRIMARY, COMMON, TEXT]);
    }
    assert.deepEqual(requestBody(chatCalls[0].init).models, [PRIMARY, COMMON, TEXT]);
  });

  it("rejects a responding model outside the allowlisted route", async () => {
    const { outcome, chatCalls } = await complete({ responder: "attacker/not-allowlisted" });
    assert.equal(outcome.ok, false);
    if (!outcome.ok) assert.equal(outcome.code, "invalid_provider_response");
    assert.equal(chatCalls.length, 1);
  });

  it("skips a primary that cannot fit the context and still sends only compatible models", async () => {
    const rows = [
      catalogueRow(PRIMARY, { context_length: 601 }),
      catalogueRow(COMMON, { context_length: 65_000 }),
      catalogueRow(TEXT),
      catalogueRow(VISION),
      catalogueRow(JSON_MODEL),
    ];
    const { outcome, chatCalls } = await complete({ rows, responder: COMMON });
    assert.equal(outcome.ok, true);
    if (outcome.ok) assert.equal(diagnostics(outcome).attemptedModels[0], COMMON);
    const body = requestBody(chatCalls[0].init);
    assert.equal(body.model, COMMON);
    assert.deepEqual(body.models, [COMMON, TEXT]);
  });

  it("skips paid models in free mode and allows them only with explicit paid caps", async () => {
    const paidPrimary = await complete({ rows: [
      catalogueRow(PRIMARY, { pricing: { prompt: "0.000001", completion: "0.000002", request: "0" } }),
      catalogueRow(COMMON),
    ], responder: COMMON });
    assert.equal(paidPrimary.outcome.ok, true);
    if (paidPrimary.outcome.ok) assert.deepEqual(diagnostics(paidPrimary.outcome).attemptedModels, [COMMON]);
    assert.deepEqual(requestBody(paidPrimary.chatCalls[0].init).models, [COMMON]);

    const transport = mockTransport({ rows: [
      catalogueRow(PRIMARY),
      catalogueRow(COMMON, { pricing: { prompt: "0.000001", completion: "0.000002", request: "0" } }),
      catalogueRow(TEXT),
    ] });
    const outcome = await createOpenRouterProvider(BASE_ENV, transport.fetcher, { at: 0, models: [] }).complete(INPUT);
    assert.equal(outcome.ok, true);
    if (outcome.ok) assert.deepEqual(diagnostics(outcome).attemptedModels, [PRIMARY, TEXT]);
    assert.deepEqual(requestBody(transport.chatCalls[0].init).models, [PRIMARY, TEXT]);

    const paidTransport = mockTransport({ rows: [
      catalogueRow(PRIMARY, { pricing: { prompt: "0.1", completion: "0.2", request: "0" } }),
      catalogueRow(COMMON, { pricing: { prompt: "0.01", completion: "0.02", request: "0" } }),
    ] });
    const paid = await createOpenRouterProvider({
      ...BASE_ENV, OPENROUTER_FREE_ONLY: "false",
      OPENROUTER_MAX_PROMPT_PRICE: "0.1", OPENROUTER_MAX_COMPLETION_PRICE: "0.2",
    }, paidTransport.fetcher, { at: 0, models: [] }).complete(INPUT);
    assert.equal(paid.ok, true);
    if (paid.ok) assert.equal(diagnostics(paid).freeOnly, false);
    assert.deepEqual(requestBody(paidTransport.chatCalls[0].init).provider, {
      allow_fallbacks: true, require_parameters: true, data_collection: "deny",
      max_price: { prompt: 0.1, completion: 0.2 },
    });
  });

  it("makes no request when every configured model is paid in free mode", async () => {
    const transport = mockTransport({ rows: [
      catalogueRow(PRIMARY, { pricing: { prompt: "0.1", completion: "0.2", request: "0" } }),
      catalogueRow(COMMON, { pricing: { prompt: "0.1", completion: "0.2", request: "0" } }),
    ] });
    const outcome = await createOpenRouterProvider(BASE_ENV, transport.fetcher, { at: 0, models: [] }).complete(INPUT);
    assert.equal(outcome.ok, false);
    if (!outcome.ok) {
      assert.equal(outcome.code, "no_compatible_model");
      assert.deepEqual(diagnostics(outcome).attemptedModels, []);
      assert.equal(diagnostics(outcome).freeOnly, true);
    }
    assert.equal(transport.chatCalls.length, 0);
  });

  it("does not let the exact false string opt out of zero max_price accidentally", async () => {
    const transport = mockTransport({ responder: COMMON, rows: [
      catalogueRow(PRIMARY, { pricing: { prompt: "0.1", completion: "0.2", request: "0" } }),
      catalogueRow(COMMON),
    ] });
    const outcome = await createOpenRouterProvider({ ...BASE_ENV, OPENROUTER_FREE_ONLY: "false" }, transport.fetcher, { at: 0, models: [] }).complete(INPUT);
    assert.equal(outcome.ok, true);
    if (outcome.ok) assert.deepEqual(diagnostics(outcome).attemptedModels, [COMMON]);
    assert.deepEqual(requestBody(transport.chatCalls[0].init).provider, {
      allow_fallbacks: true, require_parameters: true, data_collection: "deny",
      max_price: { prompt: 0, completion: 0 },
    });
  });

  it("uses explicit vision and JSON task routes and their request encodings", async () => {
    const rows = [
      catalogueRow(PRIMARY),
      catalogueRow(COMMON),
      catalogueRow(TEXT),
      catalogueRow(VISION, { architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] } }),
      catalogueRow(JSON_MODEL, { supported_parameters: ["json_schema"] }),
    ];
    const vision = await complete({ rows, responder: VISION }, { ...INPUT, task: "vision", imageDataUrl: IMAGE });
    assert.equal(vision.outcome.ok, true, JSON.stringify(vision.outcome));
    if (vision.outcome.ok) assert.deepEqual(diagnostics(vision.outcome).attemptedModels, [VISION]);
    assert.deepEqual(requestBody(vision.chatCalls[0].init).messages, [
      { role: "system", content: INPUT.system },
      { role: "user", content: [{ type: "text", text: INPUT.question }, { type: "image_url", image_url: { url: IMAGE } }] },
    ]);

    const jsonTransport = mockTransport({ responder: JSON_MODEL, rows: [
      catalogueRow(PRIMARY),
      catalogueRow(JSON_MODEL, { supported_parameters: ["response_format"] }),
    ] });
    const inferredJson = await createOpenRouterProvider({
      ...BASE_ENV,
      OPENROUTER_MODEL: PRIMARY,
      OPENROUTER_FALLBACK_MODELS: JSON_MODEL,
      OPENROUTER_TEXT_FALLBACK_MODELS: "",
      OPENROUTER_VISION_FALLBACK_MODELS: "",
    }, jsonTransport.fetcher, { at: 0, models: [] }).complete({ ...INPUT, json: true });
    assert.equal(inferredJson.ok, true, JSON.stringify(inferredJson));
    if (inferredJson.ok) {
      assert.equal(diagnostics(inferredJson).task, "json");
      assert.deepEqual(diagnostics(inferredJson).attemptedModels, [JSON_MODEL]);
    }
    assert.deepEqual(requestBody(jsonTransport.chatCalls[0].init).response_format, { type: "json_object" });

    const explicitTransport = mockTransport({ rows, responder: JSON_MODEL });
    const json = await createOpenRouterProvider({
      ...BASE_ENV, OPENROUTER_MODEL: JSON_MODEL, OPENROUTER_FALLBACK_MODELS: "",
      OPENROUTER_TEXT_FALLBACK_MODELS: "", OPENROUTER_VISION_FALLBACK_MODELS: "",
    }, explicitTransport.fetcher, { at: 0, models: [] }).complete({ ...INPUT, task: "json", json: true });
    assert.equal(json.ok, true, JSON.stringify(json));
    if (json.ok) assert.deepEqual(diagnostics(json).attemptedModels, [JSON_MODEL]);
    assert.deepEqual(requestBody(explicitTransport.chatCalls[0].init).response_format, { type: "json_object" });
  });

  it("fails closed when vision data or image modality metadata is missing", async () => {
    for (const input of [
      { ...INPUT, task: "vision" as const },
      { ...INPUT, task: "vision" as const, imageDataUrl: "https://attacker.test/image.png" },
    ]) {
      const { outcome, chatCalls } = await complete({}, input);
      assert.equal(outcome.ok, false);
      if (!outcome.ok) assert.equal(outcome.code, "no_compatible_model");
      assert.equal(chatCalls.length, 0);
    }
  });

  it("does no inference when the catalogue is unavailable or malformed", async () => {
    for (const options of [
      { catalogueStatus: 503 },
      { catalogueError: new Error(`network failure ${KEY}`) },
      { rows: [catalogueRow(PRIMARY, { architecture: undefined })] },
    ]) {
      const { outcome, chatCalls } = await complete(options);
      assert.equal(outcome.ok, false);
      if (!outcome.ok) assert.equal(outcome.code, options.rows ? "no_compatible_model" : "provider_unavailable");
      assert.equal(chatCalls.length, 0);
    }
  });

  it("reports an empty route with no inference when catalogue metadata omits JSON support", async () => {
    const { outcome, chatCalls } = await complete({}, { ...INPUT, task: "json", json: true });
    assert.equal(outcome.ok, false);
    if (!outcome.ok) {
      assert.equal(outcome.code, "no_compatible_model");
      assert.deepEqual(diagnostics(outcome).attemptedModels, []);
    }
    assert.equal(chatCalls.length, 0);
  });

  it("bounds retries to one chat POST per completion and preserves diagnostics on provider errors", async () => {
    for (const status of [429, 500, 502, 503]) {
      const { outcome, chatCalls } = await complete({ chatStatus: status });
      assert.equal(chatCalls.length, 1);
      assert.equal(outcome.ok, false);
      if (!outcome.ok) {
        assert.equal(outcome.code, status === 429 ? "rate_limited" : "provider_unavailable");
        assert.deepEqual(diagnostics(outcome).attemptedModels, [PRIMARY, COMMON, TEXT]);
      }
    }
    const transport = mockTransport();
    const provider = createOpenRouterProvider(BASE_ENV, transport.fetcher, { at: 0, models: [] });
    assert.equal((await provider.complete(INPUT)).ok, true);
    assert.equal((await provider.complete(INPUT)).ok, true);
    assert.equal(transport.chatCalls.length, 2);
    assert.deepEqual(transport.calls.map(call => String(call.url)), [CATALOGUE_URL, CHAT_URL, CHAT_URL]);
  });

  it("never leaks the key through diagnostics, errors or upstream content", async () => {
    for (const options of [
      { content: KEY }, { content: `prefix ${KEY} suffix` }, { responder: KEY },
      { catalogueError: new Error(KEY) }, { chatStatus: 500 },
    ]) {
      const { outcome } = await complete(options);
      assert.equal(JSON.stringify(outcome).includes(KEY), false);
      if (!outcome.ok && outcome.diagnostics) {
        assert.deepEqual(Object.keys(diagnostics(outcome)).sort(), ["attemptedModels", "catalogueStatus", "freeOnly", "task", "usedFallback"]);
      }
    }
    const transport = mockTransport();
    const outcome = await createOpenRouterProvider({ ...BASE_ENV, OPENROUTER_MODEL: `vendor/${KEY}` }, transport.fetcher, { at: 0, models: [] }).complete(INPUT);
    assert.equal(outcome.ok, false);
    assertSanitized(outcome);
    assert.equal(transport.calls.length, 0);
  });
});

describe("model catalogue caching and bounds", () => {
  it("caches a successful catalogue for five minutes and refetches after expiry", async () => {
    let calls = 0;
    const cache = withCache();
    const fetcher: typeof fetch = async url => {
      assert.equal(String(url), CATALOGUE_URL);
      calls++;
      return catalogue([catalogueRow(PRIMARY)]);
    };
    const first = await fetchModelCatalogue(fetcher, 300_000, cache);
    const fresh = await fetchModelCatalogue(fetcher, 599_999, cache);
    assert.equal(calls, 1);
    assert.equal(first.status, "fresh");
    assert.equal(fresh.status, "fresh");
    const expired = await fetchModelCatalogue(fetcher, 600_000, cache);
    assert.equal(calls, 2);
    assert.equal(expired.status, "fresh");
  });

  it("serves a stale cache after refresh failure but expires it after 24 hours", async () => {
    const cache = { at: 0, models: parseModelCatalogue({ data: [catalogueRow(PRIMARY)] }) };
    let fail = false;
    const fetcher: typeof fetch = async () => {
      if (fail) throw new Error("catalogue offline");
      return catalogue([catalogueRow(PRIMARY)]);
    };
    await fetchModelCatalogue(fetcher, 300_000, cache);
    fail = true;
    assert.deepEqual(await fetchModelCatalogue(fetcher, 600_000, cache), { models: cache.models, status: "cached" });
    assert.deepEqual(await fetchModelCatalogue(fetcher, 86_700_000, cache), { models: [], status: "unavailable" });
  });

  it("times out catalogue fetches at five seconds without waiting for cancellation", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let signal: AbortSignal | undefined;
    const fetcher: typeof fetch = async (_url, init) => {
      signal = init?.signal ?? undefined;
      assert.ok(signal instanceof AbortSignal);
      return new Response(new ReadableStream<Uint8Array>({
        pull() { return new Promise<void>(() => undefined); },
        cancel() { return new Promise<void>(() => undefined); },
      }, { highWaterMark: 0 }));
    };
    const pending = fetchModelCatalogue(fetcher);
    t.mock.timers.tick(5_000);
    assert.deepEqual(await pending, { models: [], status: "unavailable" });
    assert.equal(signal?.aborted, true);
  });

  it("bounds a catalogue fetch that ignores its abort signal", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const pending = fetchModelCatalogue(async () => new Promise<Response>(() => undefined));
    t.mock.timers.tick(5_000);
    assert.deepEqual(await pending, { models: [], status: "unavailable" });
  });

  it("bounds catalogue models, accumulated bytes and invalid UTF-8", async () => {
    const many = { data: Array.from({ length: 1001 }, (_, index) => catalogueRow(`vendor/model-${index}:free`)) };
    assert.throws(() => parseModelCatalogue(many), /invalid_catalogue/);
    assert.equal(parseModelCatalogue({ data: many.data.slice(0, 1000) }).length, 1000);

    let pulls = 0;
    let cancelled = false;
    const oversized = new Response(new ReadableStream<Uint8Array>({
      pull(controller) { pulls++; controller.enqueue(new Uint8Array(2 * 1024 * 1024 + 1)); },
      cancel() { cancelled = true; return new Promise<void>(() => undefined); },
    }, { highWaterMark: 0 }));
    assert.deepEqual(await fetchModelCatalogue(async () => oversized), { models: [], status: "unavailable" });
    assert.equal(pulls, 1);
    assert.equal(cancelled, true);
    assert.deepEqual(await fetchModelCatalogue(async () => new Response(new Uint8Array([0xff, 0xfe]))), { models: [], status: "unavailable" });
  });

  it("rejects redirects, non-OK responses and absent catalogue bodies", async () => {
    const redirected = catalogue();
    Object.defineProperty(redirected, "redirected", { value: true });
    for (const response of [new Response(null, { status: 503 }), new Response(null), redirected]) {
      assert.deepEqual(await fetchModelCatalogue(async () => response), { models: [], status: "unavailable" });
    }
  });

  it("shares a fresh catalogue cache across completions", async () => {
    let catalogues = 0;
    let chatCalls = 0;
    const fetcher: typeof fetch = async url => {
      if (String(url) === CATALOGUE_URL) {
        catalogues++;
        return catalogue([catalogueRow(PRIMARY)]);
      }
      chatCalls++;
      return chatResponse();
    };
    const provider = createOpenRouterProvider({ OPENROUTER_API_KEY: KEY, OPENROUTER_MODEL: PRIMARY }, fetcher, { at: 0, models: [] });
    assert.equal((await provider.complete({ ...INPUT, json: true })).ok, false);
    assert.equal((await provider.complete(INPUT)).ok, true);
    assert.equal((await provider.complete(INPUT)).ok, true);
    assert.equal(catalogues, 1);
    assert.equal(chatCalls, 2);
  });

  it("uses a stale route after refresh failure, then expires the cache after 24 hours", async t => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    let catalogues = 0;
    let chats = 0;
    const fetcher: typeof fetch = async url => {
      if (String(url) === CHAT_URL) { chats++; return chatResponse(); }
      catalogues++;
      if (catalogues > 1) return new Response(null, { status: 503 });
      return catalogue([catalogueRow(PRIMARY)]);
    };
    const provider = createOpenRouterProvider({ OPENROUTER_API_KEY: KEY, OPENROUTER_MODEL: PRIMARY }, fetcher, { at: 0, models: [] });
    assert.equal((await provider.complete(INPUT)).ok, true);
    t.mock.timers.tick(300_001);
    const second = await provider.complete(INPUT);
    assert.equal(second.ok, true);
    if (second.ok) assert.equal(diagnostics(second).catalogueStatus, "cached");
    assert.equal(chats, 2);
    t.mock.timers.tick(86_100_000);
    const third = await provider.complete(INPUT);
    assert.equal(third.ok, false);
    if (!third.ok) assert.equal(third.code, "provider_unavailable");
    assert.equal(chats, 2);
    assertSanitized(third);
  });

  it("rejects malformed route configuration without making a request", async () => {
    const invalidEnvironments = [
      { ...BASE_ENV, OPENROUTER_FALLBACK_MODELS: "unsafe/model?x=1" },
      { ...BASE_ENV, OPENROUTER_TEXT_FALLBACK_MODELS: Array.from({ length: 13 }, (_, index) => `vendor/text-${index}:free`).join(",") },
      { ...BASE_ENV, OPENROUTER_VISION_FALLBACK_MODELS: `vendor/${KEY}:free` },
      { ...BASE_ENV, OPENROUTER_MAX_PROMPT_PRICE: "-1" },
      { ...BASE_ENV, OPENROUTER_MAX_COMPLETION_PRICE: "NaN" },
    ];
    for (const env of invalidEnvironments) {
      const transport = mockTransport();
      const outcome = await createOpenRouterProvider(env, transport.fetcher, { at: 0, models: [] }).complete(INPUT);
      assert.equal(outcome.ok, false);
      assert.equal(transport.calls.length, 0);
      assertSanitized(outcome);
    }
  });

  it("exposes only compatible public metadata and no credentials or raw prices", () => {
    const config = routingConfiguration(BASE_ENV)!;
    const models = parseModelCatalogue({ data: [catalogueRow(PRIMARY), catalogueRow(TEXT, {
      architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
      supported_parameters: ["json_mode"],
    })] });
    assert.equal(JSON.stringify(publicCatalogue(models, config)).includes(KEY), false);
    assert.deepEqual(publicCatalogue(models, config), [
      {
        id: PRIMARY, name: `Display name for ${PRIMARY}`, contextLength: 128_000,
        inputModalities: ["text"], supportsJson: false,
      },
      {
        id: TEXT, name: `Display name for ${TEXT}`, contextLength: 128_000,
        inputModalities: ["text", "image"], supportsJson: true,
      },
    ]);
    const source = fs.readFileSync(path.resolve(__dirname, "../../src/lib/ai/models.server.ts"), "utf8");
    assert.doesNotMatch(source, /console\s*\./);
  });
});
