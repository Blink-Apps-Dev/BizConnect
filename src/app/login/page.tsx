import type { Metadata } from "next";
import Link from "next/link";

import { safeNextPath } from "@/lib/auth/guard";
import { parseAuthMode } from "@/lib/supabase/config";
import { LoginForm } from "./LoginForm";

/**
 * M10.2B.3 — the sign-in path for protected pages.
 *
 * Middleware redirects an unauthenticated page visit here with a validated
 * `next` target. This component is a Server Component: it reads the request's
 * search params and renders a Client Component, without touching Supabase or
 * any session cookie itself. The page holds no private data, so nothing leaks
 * before the session is known.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in — BizConnect",
  description: "Sign in to your BizConnect account.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = Array.isArray(params.next) ? params.next[0] : params.next;
  // Validate on the server as well: a visitor can type this URL by hand.
  const next = safeNextPath(raw);
  const authMode = parseAuthMode(process.env.AUTH_MODE);

  return (
    <main className="min-h-screen flex items-center justify-center bg-surface-raised px-4 py-10">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-2.5 justify-center mb-6">
          <div className="w-9 h-9 rounded-xl bg-accent flex items-center justify-center shadow-card">
            <span className="text-white font-bold text-sm tracking-tight">B</span>
          </div>
          <span className="font-display text-[17px] font-bold text-foreground-primary tracking-[-0.01em]">
            BizConnect
          </span>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-card">
          {authMode === "supabase" ? (
            <LoginForm next={next} />
          ) : (
            <div>
              <h1 className="text-xl font-bold text-foreground-primary tracking-tight">
                Demo mode is active
              </h1>
              <p className="text-sm text-foreground-muted mt-2">
                This deployment runs with{" "}
                <code className="text-xs bg-surface-raised rounded px-1 py-0.5">AUTH_MODE=local</code>,
                so no account is required and no sign-in is performed.
              </p>
              <Link
                href="/"
                className="inline-block mt-5 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover transition-colors"
              >
                Open the demo
              </Link>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-foreground-muted mt-5">
          {authMode === "supabase" ? (
            <>
              Your sign-in session is held in cookies set by the server, not in this
              browser&apos;s local storage.
            </>
          ) : (
            <>
              This demo has no account and no session. Its workspace lives in this
              browser&apos;s local storage, and nothing is sent to any platform.
            </>
          )}
        </p>
      </div>
    </main>
  );
}
