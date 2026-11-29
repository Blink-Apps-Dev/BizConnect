import type { ModelRouteRequest, ModelTask } from "./provider";

const MODELS_ENDPOINT = "https://openrouter.ai/api/v1/models";
const MAX_CATALOGUE_BYTES = 2 * 1024 * 1024;
const MAX_CATALOGUE_MODELS = 1000;
const CACHE_MS = 5 * 60_000;
const STALE_CACHE_MS = 24 * 60 * 60_000;
const MAX_ROUTE_MODELS = 4;
const CATALOGUE_TIMEOUT_MS = 5000;
const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const ZERO_PRICE = /^(?:0+(?:\.0*)?|\.0+)$/;
const REQUIRED_PRICES = ["prompt", "completion", "request"] as const;

type Environment = Record<string, string | undefined>;

export interface OpenRouterModel {
  id: string;
  name: string;
  contextLength: number;
  inputModalities: string[];
  supportedParameters: string[];
  promptPrice: number;
  completionPrice: number;
  supportsJson: boolean;
  free: boolean;
  chatCompletions: boolean;
}

export interface ModelCatalogue {
  models: OpenRouterModel[];
  status: "fresh" | "cached" | "unavailable";
}

export interface ModelRoutingConfig {
  key: string;
  primary: string;
  fallbacks: string[];
  textFallbacks: string[];
  visionFallbacks: string[];
  freeOnly: boolean;
  maxPrice: { prompt: number; completion: number };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertServerOnly(): void {
  if (typeof window !== "undefined") throw new Error("AI model routing is server-only.");
}

export function safeModelId(value: unknown): value is string {
  return typeof value === "string" && value.length <= 100 && MODEL_PATTERN.test(value);
}

function modelList(value: string | undefined): string[] | undefined {
  if (!value?.trim()) return [];
  const ids = value.split(",").map(id => id.trim()).filter(Boolean);
  if (!ids.length || ids.length > 12 || ids.some(id => !safeModelId(id))) return undefined;
  return [...new Set(ids)];
}

function numericLimit(value: string | undefined): number | undefined {
  if (!value?.trim()) return undefined;
  if (!/^\d+(?:\.\d+)?$/.test(value.trim())) return -1;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : -1;
}

export function routingConfiguration(env: Environment): ModelRoutingConfig | undefined {
  const key = env.OPENROUTER_API_KEY?.trim();
  const primary = env.OPENROUTER_MODEL?.trim();
  if (!key || !/^[\x21-\x7e]+$/.test(key) || /[<>]/.test(key)) return undefined;
  if (!safeModelId(primary) || primary.includes(key)) return undefined;
  const maxPrompt = numericLimit(env.OPENROUTER_MAX_PROMPT_PRICE);
  const maxCompletion = numericLimit(env.OPENROUTER_MAX_COMPLETION_PRICE);
  if (maxPrompt === -1 || maxCompletion === -1) return undefined;
  const freeOnly = env.OPENROUTER_FREE_ONLY !== "false";
  const fallbacks = modelList(env.OPENROUTER_FALLBACK_MODELS);
  const textFallbacks = modelList(env.OPENROUTER_TEXT_FALLBACK_MODELS);
  const visionFallbacks = modelList(env.OPENROUTER_VISION_FALLBACK_MODELS);
  if (!fallbacks || !textFallbacks || !visionFallbacks) return undefined;
  const all = [primary, ...fallbacks, ...textFallbacks, ...visionFallbacks];
  if (all.some(id => id.includes(key))) return undefined;
  return {
    key, primary, fallbacks, textFallbacks, visionFallbacks, freeOnly,
    maxPrice: { prompt: maxPrompt ?? 0, completion: maxCompletion ?? 0 },
  };
}

export function isOpenRouterConfigured(env: Environment): boolean {
  assertServerOnly();
  return routingConfiguration(env) !== undefined;
}

export function routingStatus(env: Environment): { configured: boolean; freeOnly: boolean; routeLimit: number } {
  const config = routingConfiguration(env);
  return { configured: config !== undefined, freeOnly: config?.freeOnly ?? true, routeLimit: MAX_ROUTE_MODELS };
}

function isZeroPrice(value: unknown): boolean {
  return typeof value === "string" && ZERO_PRICE.test(value);
}

export function parseModelCatalogue(value: unknown): OpenRouterModel[] {
  if (!isObject(value) || !Array.isArray(value.data) || value.data.length > MAX_CATALOGUE_MODELS) {
    throw new Error("invalid_catalogue");
  }
  const models: OpenRouterModel[] = [];
  const ids = new Set<string>();
  for (const row of value.data) {
    if (!isObject(row) || !safeModelId(row.id) || !Number.isSafeInteger(row.context_length) || Number(row.context_length) <= 0) continue;
    if (!isObject(row.architecture) || !Array.isArray(row.architecture.input_modalities) || !Array.isArray(row.architecture.output_modalities)) continue;
    if (!row.architecture.input_modalities.every(item => typeof item === "string") || !row.architecture.output_modalities.includes("text")) continue;
    if (!isObject(row.pricing)) continue;
    const pricing = row.pricing;
    if (!REQUIRED_PRICES.every(key => isZeroPrice(pricing[key]) || (typeof pricing[key] === "string" && /^\d+(?:\.\d+)?$/.test(pricing[key] as string)))) continue;
    const endpointEntries = Array.isArray(row.endpoints) ? row.endpoints : ["/api/v1/chat/completions"];
    const endpoints = endpointEntries.map(entry => typeof entry === "string" ? entry : isObject(entry) && typeof entry.path === "string" ? entry.path : "");
    if (!endpoints.includes("/api/v1/chat/completions")) continue;
    if (ids.has(row.id)) continue;
    ids.add(row.id);
    const parameters = Array.isArray(row.supported_parameters) ? row.supported_parameters.filter((item): item is string => typeof item === "string") : [];
    models.push({
      id: row.id,
      name: typeof row.name === "string" && row.name.length <= 150 ? row.name : row.id,
      contextLength: Number(row.context_length),
      inputModalities: row.architecture.input_modalities as string[],
      supportedParameters: parameters,
      promptPrice: Number(pricing.prompt),
      completionPrice: Number(pricing.completion),
      supportsJson: parameters.some(parameter => /json|structured|response_format/i.test(parameter)),
      free: row.id.endsWith(":free") && REQUIRED_PRICES.every(key => isZeroPrice(pricing[key])) && Object.entries(pricing).every(([, price]) => price === 0 || price === "0" || isZeroPrice(price)),
      chatCompletions: true,
    });
  }
  return models;
}

async function readCatalogue(response: Response, signal: AbortSignal): Promise<unknown> {
  if (!response.ok || response.redirected || !response.body) throw new Error("catalogue_unavailable");
  if (signal.aborted) throw new Error("catalogue_timeout");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let done = false;
  let onAbort: () => void = () => undefined;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new Error("catalogue_timeout"));
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    while (true) {
      const chunk = await Promise.race([reader.read(), aborted]);
      if (chunk.done) { done = true; break; }
      size += chunk.value.byteLength;
      if (size > MAX_CATALOGUE_BYTES) throw new Error("catalogue_too_large");
      chunks.push(chunk.value);
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
    if (!done) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

export async function fetchModelCatalogue(
  fetcher: typeof fetch = fetch,
  now = Date.now(),
  cache?: { at: number; models: OpenRouterModel[] },
): Promise<ModelCatalogue> {
  assertServerOnly();
  if (cache?.models.length && now - cache.at < CACHE_MS) return { models: cache.models, status: "fresh" };
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("catalogue_timeout"));
    }, CATALOGUE_TIMEOUT_MS);
  });
  try {
    const response = await Promise.race([
      fetcher(MODELS_ENDPOINT, { method: "GET", redirect: "error", signal: controller.signal, headers: { Accept: "application/json" } }),
      timedOut,
    ]);
    const models = parseModelCatalogue(await Promise.race([readCatalogue(response, controller.signal), timedOut]));
    if (cache) { cache.at = now; cache.models = models; }
    return { models, status: "fresh" };
  } catch {
    if (cache?.models.length && now - cache.at < STALE_CACHE_MS) return { models: cache.models, status: "cached" };
    return { models: [], status: "unavailable" };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function estimateInputTokens(input: ModelRouteRequest, model: OpenRouterModel): number {
  const base = Math.ceil((input.system.length + input.question.length) / 3) + 600;
  if (!input.imageDataUrl) return base;
  const match = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(input.imageDataUrl);
  if (!match) return Number.MAX_SAFE_INTEGER;
  return base + Math.ceil((match[1].length * 3) / 4 / 750) + 512;
}

export function compatibleModels(
  catalogue: OpenRouterModel[],
  config: ModelRoutingConfig,
  input: ModelRouteRequest,
): OpenRouterModel[] {
  const task: ModelTask = input.task ?? (input.imageDataUrl ? "vision" : input.json ? "json" : "text");
  if ((task === "vision") !== Boolean(input.imageDataUrl) || (task === "json") !== input.json) return [];
  const ids = [...new Set([config.primary, ...config.fallbacks, ...(task === "vision" ? config.visionFallbacks : config.textFallbacks)])];
  const compatible: OpenRouterModel[] = [];
  for (const id of ids) {
    const model = catalogue.find(candidate => candidate.id === id);
    if (!model || !model.chatCompletions || !model.inputModalities.includes("text")) continue;
    if (config.freeOnly && !model.free) continue;
    const prompt = model.promptPrice;
    const completion = model.completionPrice;
    if (prompt > config.maxPrice.prompt || completion > config.maxPrice.completion) continue;
    if (task === "vision" && !model.inputModalities.includes("image")) continue;
    if (task === "json" && !model.supportsJson) continue;
    if (estimateInputTokens(input, model) >= model.contextLength) continue;
    compatible.push(model);
    if (compatible.length === MAX_ROUTE_MODELS) break;
  }
  return compatible;
}

export function publicCatalogue(models: OpenRouterModel[], config: ModelRoutingConfig): unknown[] {
  return compatibleModels(models, config, { system: "", question: "x", json: false }).map(model => ({
    id: model.id, name: model.name, contextLength: model.contextLength,
    inputModalities: model.inputModalities, supportsJson: model.supportsJson,
  }));
}

export function isCompatibleProvider(
  env: Environment,
  fetcher: typeof fetch,
  catalogueCache?: { at: number; models: OpenRouterModel[] },
): Promise<{ configured: boolean; compatible: boolean; freeOnly: boolean; catalogueStatus: ModelCatalogue["status"] }> {
  const config = routingConfiguration(env);
  if (!config) return Promise.resolve({ configured: false, compatible: false, freeOnly: true, catalogueStatus: "unavailable" });
  return fetchModelCatalogue(fetcher, Date.now(), catalogueCache).then(catalogue => ({
    configured: true, compatible: compatibleModels(catalogue.models, config, { system: "", question: "x", json: false }).length > 0,
    freeOnly: config.freeOnly, catalogueStatus: catalogue.status,
  }));
}
