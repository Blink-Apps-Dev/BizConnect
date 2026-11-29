import { AiDemoBudget, type AiEndpointDeps } from "./endpoints";
import { createOpenRouterProvider, isOpenRouterConfigured, routingStatus } from "./openrouter.server";
import type { OpenRouterModel } from "./models.server";

if (typeof window !== "undefined") throw new Error("AI runtime is server-only.");

// Separate route bundles must share one process-wide demo budget.
const registry = globalThis as typeof globalThis & {
  __bizconnectAiBudget?: AiDemoBudget;
  __bizconnectAiCatalogue?: { at: number; models: OpenRouterModel[] };
};
const budget = registry.__bizconnectAiBudget ??= new AiDemoBudget();
const catalogue = registry.__bizconnectAiCatalogue ??= { at: 0, models: [] };

export function aiEndpointDeps(): AiEndpointDeps {
  return { env: process.env, configured: isOpenRouterConfigured(process.env), provider: createOpenRouterProvider(process.env, fetch, catalogue), budget, routing: routingStatus(process.env) };
}
export function aiRoutingStatus() {
  return routingStatus(process.env);
}
