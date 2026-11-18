/**
 * M10.2B.1 — server-side Supabase client.
 *
 * This module is server-only. It reads the request cookies through Next.js
 * `cookies()` and returns a *fresh* client per call: a module-level client
 * would leak one request's session into another.
 *
 * It is not used by the local demo yet. Authentication, signup and login
 * arrive in M10.2B.2; nothing here mints, refreshes or trusts a user.
 */
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseConfig } from "./config";
import { createServerCookieMethods } from "./cookies";

/**
 * Builds a cookie-bound Supabase client for Server Components, Server Actions
 * and Route Handlers.
 *
 * Call it once per request, at the top of the handler or component, and let
 * it be garbage collected with the request. Never cache the result.
 *
 * Cookie writes are attempted but failures are ignored, because Next.js
 * refuses them during a Server Component render — `src/middleware.ts` owns
 * the refresh-and-persist responsibility instead.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  if (typeof window !== "undefined") {
    throw new Error(
      "createSupabaseServerClient() is server-only. Use a browser client for Client Components.",
    );
  }

  const config = requireSupabaseConfig(process.env);
  const cookieStore = await cookies();
  const { getAll, setAll } = createServerCookieMethods(cookieStore, cookieStore);

  return createServerClient(config.url, config.publishableKey, {
    cookies: { getAll, setAll },
  });
}
