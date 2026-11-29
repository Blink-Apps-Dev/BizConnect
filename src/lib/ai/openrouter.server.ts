import type { CompletionOutcome, CompletionProvider } from "./provider";
import {
  compatibleModels, fetchModelCatalogue, routingConfiguration,
} from "./models.server";

const RESPONSE_BYTE_LIMIT = 64 * 1024;
const CONTENT_CHARACTER_LIMIT = 8000;
const CHAT_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
type Environment = Record<string, string | undefined>;

function assertServerOnly(): void {
  if (typeof window !== "undefined") throw new Error("OpenRouter completion is server-only.");
}

export { isOpenRouterConfigured, routingStatus } from "./models.server";

class InvalidProviderResponse extends Error {
  constructor() { super("invalid_provider_response"); }
}

function withAbort<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener("abort", abort); reject(new Error("provider_unavailable")); };
    signal.addEventListener("abort", abort, { once: true });
    operation.then(value => { signal.removeEventListener("abort", abort); signal.aborted ? abort() : resolve(value); },
      () => { signal.removeEventListener("abort", abort); reject(new Error("provider_unavailable")); });
    if (signal.aborted) abort();
  });
}

async function readBoundedBody(response: Response, signal: AbortSignal): Promise<unknown> {
  if (!response.body) throw new InvalidProviderResponse();
  const reader = response.body.getReader();
  const bytes = new Uint8Array(RESPONSE_BYTE_LIMIT);
  let size = 0;
  let done = false;
  try {
    while (true) {
      const chunk = await withAbort(reader.read(), signal);
      if (chunk.done) { done = true; break; }
      if (chunk.value.byteLength > RESPONSE_BYTE_LIMIT - size) throw new InvalidProviderResponse();
      bytes.set(chunk.value, size);
      size += chunk.value.byteLength;
    }
  } finally {
    if (!done) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size))); }
  catch { throw new InvalidProviderResponse(); }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function responseResult(payload: unknown, key: string, models: string[]): { text: string; model: string } {
  if (!isObject(payload) || payload.error != null || !Array.isArray(payload.choices)) throw new InvalidProviderResponse();
  const choice = payload.choices[0];
  if (!isObject(choice) || !isObject(choice.message) || ["length", "tool_calls", "function_call"].includes(String(choice.finish_reason))) throw new InvalidProviderResponse();
  const { content, tool_calls, function_call } = choice.message;
  if (!isObject(payload) || typeof payload.model !== "string" || !models.includes(payload.model)) throw new InvalidProviderResponse();
  if (typeof content !== "string" || !content.trim() || content.length > CONTENT_CHARACTER_LIMIT || content.includes(key) || function_call != null || (tool_calls != null && (!Array.isArray(tool_calls) || tool_calls.length > 0))) throw new InvalidProviderResponse();
  return { text: content, model: payload.model };
}

export function createOpenRouterProvider(env: Environment, fetcher: typeof fetch = fetch, catalogueCache?: { at: number; models: import("./models.server").OpenRouterModel[] }): CompletionProvider {
  assertServerOnly();
  const config = routingConfiguration(env);
  return {
    async complete(input) {
      assertServerOnly();
      if (!config) return { ok: false, code: "provider_unavailable" };
      const catalogue = await fetchModelCatalogue(fetcher, Date.now(), catalogueCache);
      if (catalogue.status === "unavailable") return { ok: false, code: "provider_unavailable" };
      const route = compatibleModels(catalogue.models, config, input);
      const diagnostics = { task: input.task ?? (input.imageDataUrl ? "vision" : input.json ? "json" : "text"), freeOnly: config.freeOnly,
        attemptedModels: route.map(model => model.id), usedFallback: false, catalogueStatus: catalogue.status };
      if (!route.length) return { ok: false, code: "no_compatible_model", diagnostics };
      const models = route.map(model => model.id);
      try {
        const signal = AbortSignal.timeout(20_000);
        const response = await withAbort(fetcher(CHAT_ENDPOINT, {
          method: "POST", redirect: "error", signal,
          headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: models[0], models,
            messages: [{ role: "system", content: input.system }, { role: "user", content: input.imageDataUrl ? [
              { type: "text", text: input.question }, { type: "image_url", image_url: { url: input.imageDataUrl } },
            ] : input.question }],
            ...(input.json ? { response_format: { type: "json_object" } } : {}),
            max_tokens: 600, temperature: 0,
            provider: { allow_fallbacks: true, require_parameters: true, data_collection: "deny", max_price: config.freeOnly ? { prompt: 0, completion: 0 } : { prompt: config.maxPrice.prompt, completion: config.maxPrice.completion } },
          }),
        }), signal);
        if (!response.ok || response.redirected) {
          if (response.body) void response.body.cancel().catch(() => undefined);
          return { ok: false, code: response.status === 429 ? "rate_limited" : "provider_unavailable", diagnostics };
        }
        const result = responseResult(await readBoundedBody(response, signal), config.key, models);
        diagnostics.usedFallback = result.model !== models[0];
        return { ok: true, ...result, diagnostics };
      } catch (error) {
        return { ok: false, code: error instanceof InvalidProviderResponse ? "invalid_provider_response" : "provider_unavailable", diagnostics };
      }
    },
  };
}
