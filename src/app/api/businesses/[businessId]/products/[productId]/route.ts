import { asAuthClient } from "@/lib/auth/client-adapter";
import { asCatalogStore } from "@/lib/catalog/client-adapter";
import {
  handleProduct,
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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string; productId: string }> },
): Promise<Response> {
  const { businessId, productId } = await context.params;
  return handleProduct(request, deps(), businessId, productId);
}
