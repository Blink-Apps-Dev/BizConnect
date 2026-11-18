import { asAuthClient } from "@/lib/auth/client-adapter";
import { handleLogout } from "@/lib/auth/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleLogout(request, {
    env: process.env,
    createClient: async () => asAuthClient(await createSupabaseServerClient()),
  });
}
