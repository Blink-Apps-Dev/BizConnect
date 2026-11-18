/**
 * M10.2B.1 — Next.js 15 middleware (this project is on Next 15, so the file
 * convention is `middleware.ts`; `proxy.ts` belongs to Next 16).
 *
 * Responsibility is narrow: refresh an existing Supabase session and return
 * the response carrying the rotated cookies. No auth guard, no redirect, no
 * demo change.
 */
import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

// Next.js statically analyses this export, so the pattern must be a literal.
// `tests/auth.test.ts` asserts it stays identical to MIDDLEWARE_MATCHER in
// `src/lib/supabase/routing.ts`, which is the tested source of truth.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|mjs|map|txt|xml|json|webmanifest|woff|woff2|ttf|otf|eot|mp4|webm|mp3|pdf)$).*)",
  ],
};
