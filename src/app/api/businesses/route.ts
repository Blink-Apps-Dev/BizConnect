import { asAuthClient } from "@/lib/auth/client-adapter";
import { asBusinessStore } from "@/lib/businesses/client-adapter";
import {
  handleBusinesses,
  type BusinessEndpointDeps,
} from "@/lib/businesses/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Account-scoped response: per-request cookies, no CDN caching.
export const dynamic = "force-dynamic";

function deps(): BusinessEndpointDeps {
  return {
    env: process.env,
    createClient: async () => {
      const client = await createSupabaseServerClient();
      return {
        auth: asAuthClient(client),
        businesses: asBusinessStore(client),
      };
    },
  };
}

export async function GET(request: Request): Promise<Response> {
  return handleBusinesses(request, deps());
}

export async function POST(request: Request): Promise<Response> {
  return handleBusinesses(request, deps());
}
