import { generateDeterministicReply, type ReplyEngineInput, type ReplyEngineOutput } from "./replyEngine";

export interface CompletionInput {
  system: string;
  question: string;
  json: boolean;
}

export type ModelTask = "text" | "json" | "vision";
export type FreeModelPolicy = "free-only" | "configured-paid";

export interface ModelRouteRequest extends CompletionInput {
  task?: ModelTask;
  imageDataUrl?: string;
}

export interface CompletionDiagnostics {
  task: ModelTask;
  freeOnly: boolean;
  attemptedModels: string[];
  usedFallback: boolean;
  catalogueStatus: "fresh" | "cached" | "unavailable";
}

export type CompletionOutcome =
  | { ok: true; text: string; model: string; diagnostics?: CompletionDiagnostics }
  | {
      ok: false;
      code: "provider_unavailable" | "rate_limited" | "invalid_provider_response" | "no_compatible_model";
      diagnostics?: CompletionDiagnostics;
    };

export interface CompletionProvider {
  complete(input: ModelRouteRequest): Promise<CompletionOutcome>;
}

export interface ReplyProvider {
  id: string;
  label: string;
  modelLabel: string;
  deterministic: boolean;
  generate(input: ReplyEngineInput): Promise<ReplyEngineOutput>;
}

export const templateProvider: ReplyProvider = {
  id: "deterministic-template",
  label: "BizConnect draft engine (template)",
  modelLabel: "deterministic-template",
  deterministic: true,
  async generate(input) {
    return generateDeterministicReply(input);
  },
};

export async function requestDraft(
  input: ReplyEngineInput,
  provider: ReplyProvider = templateProvider
): Promise<ReplyEngineOutput> {
  return provider.generate(input);
}
