import { asAuthClient } from "@/lib/auth/client-adapter";
import { asCatalogStore } from "@/lib/catalog/client-adapter";
import {
  handleProducts,
  type CatalogEndpointDeps,
} from "@/lib/catalog/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Account-scoped response: per-request cookies, no CDN caching.
export const dynamic = "force-dynamic";

function deps(): CatalogEndpointDeps {
  return {
    env: process.env,
    createClient: async () => {
      const client = await createSupabaseServerClient();
      return {
        auth: asAuthClient(client),
        catalog: asCatalogStore(client),
      };
    },
  };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  const { businessId } = await context.params;
  return handleProducts(request, deps(), businessId);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  const { businessId } = await context.params;
  return handleProducts(request, deps(), businessId);
}
