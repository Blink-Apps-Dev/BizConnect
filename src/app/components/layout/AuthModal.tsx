"use client";

/**
 * M10.2B.2 — authentication dialog.
 *
 * In `supabase` mode this is the real email/password form: it calls the auth
 * endpoints through `useAuth`, shows field and form errors, and never pretends
 * a provider sign-in succeeded.
 *
 * In `local` mode the shipped demo is preserved: the persona switcher remains
 * the way to explore the app, and no request is made. The former fake magic
 * link and fake Google button were removed because they imitated real
 * sign-in without performing it.
 */

import React, { useEffect, useId, useState } from "react";
import { AlertCircle, Check, Eye, EyeOff, Mail, ShieldCheck, Zap } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Avatar, Button } from "@/components/ui";
import { PERSONAS, useApp } from "@/app/context/AppContext";
import { useAuth } from "@/app/context/AuthContext";
import { cn } from "@/lib/utils";
import {
  PASSWORD_MIN_LENGTH,
  validateCredentials,
  type AuthField,
} from "@/lib/auth/validation";

type AuthMode = "signin" | "signup";

interface Feedback {
  tone: "error" | "info";
  message: string;
}

const INPUT_CLASS =
  "w-full rounded-xl border bg-surface px-3 py-2.5 text-sm text-foreground-primary placeholder:text-foreground-muted transition-all focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent";

export function AuthModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { switchPersona, reOpenOnboarding } = useApp();
  const auth = useAuth();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AuthField, string>>>({});
  const [submitting, setSubmitting] = useState(false);

  const emailId = useId();
  const passwordId = useId();
  const feedbackId = useId();

  const isSupabase = auth.authMode === "supabase";

  useEffect(() => {
    if (isOpen) return;
    setFeedback(null);
    setFieldErrors({});
    setSubmitting(false);
    setPassword("");
    setShowPassword(false);
  }, [isOpen]);

  const applyPersona = (id: string) => {
    setPicked(id);
    switchPersona(id);
  };

  const handleClose = () => {
    setFeedback(null);
    setFieldErrors({});
    setPassword("");
    setEmail("");
    onClose();
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setFeedback(null);
    setFieldErrors({});
    setPassword("");
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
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
          Object.fromEntries(result.fields.map((field) => [field.field as AuthField, field.message])),
        );
      }
      setFeedback({ tone: "error", message: result.message ?? "Something went wrong. Please try again." });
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
    onClose();
  };

  /* ------------------------------------------------------------------ */
  /* Local demo (AUTH_MODE=local)                                        */
  /* ------------------------------------------------------------------ */

  if (!isSupabase) {
    return (
      <Modal isOpen={isOpen} onClose={handleClose} className="max-w-md">
        <div className="p-6 sm:p-8">
          <h2 className="text-xl font-bold text-foreground-primary tracking-tight">
            Sign in to BizConnect
          </h2>
          <p className="text-sm text-foreground-muted mt-1 mb-6">
            Demo mode — choose a persona to explore BizConnect locally. Nothing
            leaves your browser.
          </p>

          <div className="space-y-2">
            {PERSONAS.map((persona) => (
              <button
                key={persona.id}
                type="button"
                onClick={() => applyPersona(persona.id)}
                className={cn(
                  "w-full flex items-center gap-3 rounded-xl border-2 p-3 text-left transition-all",
                  picked === persona.id
                    ? "border-accent bg-accent-soft"
                    : "border-border bg-surface hover:border-border-strong",
                )}
              >
                <Avatar name={persona.name} src={persona.avatar} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground-primary truncate">{persona.name}</p>
                  <p className="text-xs text-foreground-muted truncate">
                    {persona.roleLabel} · {persona.handle}
                  </p>
                </div>
                {picked === persona.id && <Check className="w-4 h-4 text-accent-text shrink-0" />}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 mt-6">
            <button
              type="button"
              onClick={() => {
                handleClose();
                reOpenOnboarding();
              }}
              className="text-xs font-semibold text-accent-text hover:underline"
            >
              Redo onboarding quiz
            </button>
            <Button variant="emerald" onClick={handleClose}>
              <Zap className="w-4 h-4" /> Done
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  /* ------------------------------------------------------------------ */
  /* Real Supabase email/password flow                                   */
  /* ------------------------------------------------------------------ */

  return (
    <Modal isOpen={isOpen} onClose={handleClose} className="max-w-md">
      <div className="p-6 sm:p-8">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-accent-text">
          <ShieldCheck className="w-4 h-4" />
          Secure account
        </div>
        <h2 className="text-xl font-bold text-foreground-primary tracking-tight mt-2">
          {mode === "signin" ? "Sign in to BizConnect" : "Create your BizConnect account"}
        </h2>
        <p className="text-sm text-foreground-muted mt-1 mb-6">
          {mode === "signin"
            ? "Use the email and password you registered with."
            : "One account for your personal profile and your businesses."}
        </p>

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="space-y-1">
            <label htmlFor={emailId} className="text-xs font-semibold text-foreground-secondary">
              Email address
            </label>
            <div className="relative">
              <Mail
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground-muted"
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
                  fieldErrors.email && "border-danger focus:border-danger focus:ring-[#EF4444]/25",
                )}
              />
            </div>
            {fieldErrors.email && (
              <p id={`${emailId}-error`} className="text-xs text-danger-text">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor={passwordId} className="text-xs font-semibold text-foreground-secondary">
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
                aria-describedby={
                  fieldErrors.password ? `${passwordId}-error` : `${passwordId}-hint`
                }
                className={cn(
                  INPUT_CLASS,
                  "pr-11",
                  fieldErrors.password && "border-danger focus:border-danger focus:ring-[#EF4444]/25",
                )}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-foreground-muted hover:bg-surface-raised hover:text-foreground-primary transition-colors"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.password ? (
              <p id={`${passwordId}-error`} className="text-xs text-danger-text">
                {fieldErrors.password}
              </p>
            ) : (
              <p id={`${passwordId}-hint`} className="text-xs text-foreground-muted">
                At least {PASSWORD_MIN_LENGTH} characters.
              </p>
            )}
          </div>

          <div aria-live="polite" id={feedbackId}>
            {feedback && (
              <div
                role={feedback.tone === "error" ? "alert" : "status"}
                className={cn(
                  "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm",
                  feedback.tone === "error"
                    ? "border-danger-border bg-danger-soft text-danger-text"
                    : "border-success-border bg-success-soft text-success-text",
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

          <Button type="submit" className="w-full" loading={submitting} disabled={submitting}>
            {submitting
              ? mode === "signin"
                ? "Signing in…"
                : "Creating account…"
              : mode === "signin"
                ? "Sign in"
                : "Create account"}
          </Button>
        </form>

        <p className="text-sm text-foreground-muted mt-5 text-center">
          {mode === "signin" ? "New to BizConnect?" : "Already have an account?"}{" "}
          <button
            type="button"
            onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}
            className="font-semibold text-accent-text hover:underline"
          >
            {mode === "signin" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </div>
    </Modal>
  );
}
