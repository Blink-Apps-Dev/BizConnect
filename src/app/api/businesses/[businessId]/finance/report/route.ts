import { asAuthClient } from "@/lib/auth/client-adapter";
import { asFinancialStore } from "@/lib/finance/client-adapter";
import {
  handleFinanceReport,
  type FinanceEndpointDeps,
} from "@/lib/finance/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Account-scoped report: per-request cookies, no CDN caching.
export const dynamic = "force-dynamic";

/**
 * The reporting day comes from the server clock, in UTC. Every date rule in the
 * ledger is about whole days, so one value per request keeps the window the
 * report is computed over and the window the write path validates against
 * identical.
 */
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function deps(): FinanceEndpointDeps {
  return {
    env: process.env,
    today,
    createClient: async () => {
      const client = await createSupabaseServerClient();
      return {
        auth: asAuthClient(client),
        finance: asFinancialStore(client),
      };
    },
  };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  const { businessId } = await context.params;
  return handleFinanceReport(request, deps(), businessId);
}
