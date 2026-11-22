import { asAuthClient } from "@/lib/auth/client-adapter";
import { asFinancialStore } from "@/lib/finance/client-adapter";
import {
  handleFinanceRecord,
  type FinanceEndpointDeps,
} from "@/lib/finance/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Staff-only write that re-derives the caller per request: no caching.
export const dynamic = "force-dynamic";

/**
 * The same server clock the report route uses, so a record dated "today" is
 * dated against the day the window was computed from rather than a client's.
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

export async function POST(
  request: Request,
  context: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  const { businessId } = await context.params;
  return handleFinanceRecord(request, deps(), businessId);
}
