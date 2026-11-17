import { generateDeterministicReply, type ReplyEngineInput, type ReplyEngineOutput } from "./replyEngine";

/**
 * Provider abstraction.
 *
 * The product ships with a deterministic template provider so demos are
 * reproducible and never invent facts. A real LLM can be connected later by
 * implementing the same interface — the UI, store and approval flow do not
 * change, and drafts remain editable and approval-gated either way.
 */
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
