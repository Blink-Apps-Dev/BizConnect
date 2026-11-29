import { handleAiStatus } from "@/lib/ai/endpoints";
import { aiEndpointDeps } from "@/lib/ai/runtime.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request): Response {
  return handleAiStatus(request, aiEndpointDeps());
}
