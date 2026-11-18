import { asAuthClient } from "@/lib/auth/client-adapter";
import { handleSignup } from "@/lib/auth/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Cookies are read/written per request; never cache this route.
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleSignup(request, {
    env: process.env,
    createClient: async () => asAuthClient(await createSupabaseServerClient()),
  });
}
