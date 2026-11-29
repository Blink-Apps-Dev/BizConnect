import { handleAiQuestion } from "@/lib/ai/endpoints";
import { aiEndpointDeps } from "@/lib/ai/runtime.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  return handleAiQuestion(request, "customer", aiEndpointDeps());
}
