import { asAuthClient } from "@/lib/auth/client-adapter";
import { handleMe } from "@/lib/auth/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Personalized response: per-request cookies, no CDN caching.
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  return handleMe(request, {
    env: process.env,
    createClient: async () => asAuthClient(await createSupabaseServerClient()),
  });
}
