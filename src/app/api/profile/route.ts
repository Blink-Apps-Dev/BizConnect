import { asAuthClient } from "@/lib/auth/client-adapter";
import { asProfileStore } from "@/lib/profile/client-adapter";
import { handleProfile, type ProfileEndpointDeps } from "@/lib/profile/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Personalized response: per-request cookies, no CDN caching.
export const dynamic = "force-dynamic";

function deps(): ProfileEndpointDeps {
  return {
    env: process.env,
    createClient: async () => {
      const client = await createSupabaseServerClient();
      return { auth: asAuthClient(client), profiles: asProfileStore(client) };
    },
  };
}

export async function GET(request: Request): Promise<Response> {
  return handleProfile(request, deps());
}

export async function PATCH(request: Request): Promise<Response> {
  return handleProfile(request, deps());
}
