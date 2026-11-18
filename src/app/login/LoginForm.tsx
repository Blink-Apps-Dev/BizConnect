"use client";

/**
 * M10.2B.3 — sign-in / sign-up form for the protected-page entry point.
 *
 * It reuses the shared `useAuth` actions and the same credential validation the
 * API endpoints apply, so a payload the form accepts is a payload the server
 * accepts. The form stores no token: only the public user summary lives in the
 * auth context, and the session itself is a server-managed cookie.
 *
 * After a successful sign-in it returns the visitor to the page that sent them
 * here. The destination is validated again in the browser (and was validated
 * before the redirect was built), so the `next` parameter cannot become an open
 * redirect.
 */

import { useEffect, useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Eye, EyeOff, Mail, ShieldCheck } from "lucide-react";

import { useAuth } from "@/app/context/AuthContext";
import { cn } from "@/lib/utils";
import { safeNextPath } from "@/lib/auth/guard";
import { PASSWORD_MIN_LENGTH, validateCredentials, type AuthField } from "@/lib/auth/validation";

type Mode = "signin" | "signup";

interface Feedback {
  tone: "error" | "info";
  message: string;
}

const INPUT_CLASS =
  "w-full rounded-xl border bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-all focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25 focus:border-[#4F46E5]";

const GENERIC_ERROR = "Something went wrong. Please try again.";

export function LoginForm({ next }: { next: string }) {
  const auth = useAuth();
  const router = useRouter();

  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AuthField, string>>>({});
  const [submitting, setSubmitting] = useState(false);

  const emailId = useId();
  const passwordId = useId();

  // Defense in depth: the redirect was already validated server-side.
  const destination = safeNextPath(next);

  // A visitor who already has a valid session does not stay on the sign-in page.
  useEffect(() => {
    if (auth.status === "authenticated") {
      router.replace(destination);
      router.refresh();
    }
  }, [auth.status, destination, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);
    setFieldErrors({});

    const validation = validateCredentials({ email, password });
    if (!validation.ok) {
      setFieldErrors(
        Object.fromEntries(validation.errors.map((error) => [error.field, error.message])),
      );
      return;
    }

    setSubmitting(true);
    const result =
      mode === "signup"
        ? await auth.signUp({ email, password })
        : await auth.signIn({ email, password });
    setSubmitting(false);

    if (!result.ok) {
      if (result.fields) {
        setFieldErrors(
          Object.fromEntries(
            result.fields.map((field) => [field.field as AuthField, field.message]),
          ),
        );
      }
      setFeedback({ tone: "error", message: result.message ?? GENERIC_ERROR });
      return;
    }

    if (result.status === "confirmation_required") {
      setFeedback({
        tone: "info",
        message:
          result.message ??
          "Check your inbox to confirm your email address, then sign in.",
      });
      setMode("signin");
      setPassword("");
      return;
    }

    setEmail("");
    setPassword("");
    router.replace(destination);
    router.refresh();
  };

  if (auth.status === "loading") {
    return (
      <p role="status" className="text-sm text-[#64748B]">
        Checking your session…
      </p>
    );
  }

  if (auth.status === "error") {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
          <AlertCircle className="w-4 h-4" aria-hidden="true" /> Session check failed
        </div>
        <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
          We could not verify your session
        </h1>
        <p className="text-sm text-[#64748B]">
          {auth.error ??
            "The authentication service is temporarily unavailable. You have not been signed out."}
        </p>
        <button
          type="button"
          onClick={() => void auth.refresh()}
          className="w-full rounded-xl bg-[#4F46E5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA] transition-colors"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#4F46E5]">
        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
        Secure account
      </div>
      <h1 className="text-xl font-bold text-[#0F172A] tracking-tight mt-2">
        {mode === "signin" ? "Sign in to BizConnect" : "Create your BizConnect account"}
      </h1>
      <p className="text-sm text-[#64748B] mt-1 mb-6">
        {mode === "signin"
          ? "This page requires an account. Use the email and password you registered with."
          : "One account for your personal profile and your businesses."}
      </p>

      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div className="space-y-1">
          <label htmlFor={emailId} className="text-xs font-semibold text-[#334155]">
            Email address
          </label>
          <div className="relative">
            <Mail
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#94A3B8]"
            />
            <input
              id={emailId}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@business.com"
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? `${emailId}-error` : undefined}
              className={cn(
                INPUT_CLASS,
                "pl-9",
                fieldErrors.email && "border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]/25",
              )}
            />
          </div>
          {fieldErrors.email && (
            <p id={`${emailId}-error`} className="text-xs text-[#EF4444]">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <label htmlFor={passwordId} className="text-xs font-semibold text-[#334155]">
            Password
          </label>
          <div className="relative">
            <input
              id={passwordId}
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              minLength={PASSWORD_MIN_LENGTH}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? `${passwordId}-error` : `${passwordId}-hint`}
              className={cn(
                INPUT_CLASS,
                "pr-11",
                fieldErrors.password && "border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]/25",
              )}
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Eye className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {fieldErrors.password ? (
            <p id={`${passwordId}-error`} className="text-xs text-[#EF4444]">
              {fieldErrors.password}
            </p>
          ) : (
            <p id={`${passwordId}-hint`} className="text-xs text-[#94A3B8]">
              At least {PASSWORD_MIN_LENGTH} characters.
            </p>
          )}
        </div>

        <div aria-live="polite">
          {feedback && (
            <div
              role={feedback.tone === "error" ? "alert" : "status"}
              className={cn(
                "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm",
                feedback.tone === "error"
                  ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                  : "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
              )}
            >
              {feedback.tone === "error" ? (
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              ) : (
                <Check className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-[#4F46E5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
        >
          {submitting
            ? mode === "signin"
              ? "Signing in…"
              : "Creating account…"
            : mode === "signin"
              ? "Sign in"
              : "Create account"}
        </button>
      </form>

      <p className="text-sm text-[#64748B] mt-5 text-center">
        {mode === "signin" ? "New to BizConnect?" : "Already have an account?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setFeedback(null);
            setFieldErrors({});
            setPassword("");
          }}
          className="font-semibold text-[#4F46E5] hover:underline"
        >
          {mode === "signin" ? "Create an account" : "Sign in"}
        </button>
      </p>
    </div>
  );
}
