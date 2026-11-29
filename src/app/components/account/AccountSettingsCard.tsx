"use client";

/**
 * M10.2B.4 — personal account settings.
 *
 * This card is the only place a signed-in visitor can change account data. It
 * sends just the new display name to `/api/profile`; the server derives the row
 * from the verified session, so no user id ever travels from the browser.
 *
 * Every state is explicit: loading, signed out, provider unavailable, validation
 * error, save in progress, saved. Nothing is written to localStorage or
 * sessionStorage, and no avatar, email change or deletion control is shown
 * because none of those flows exists.
 */

import { useEffect, useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { UserRound } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { useApp } from "@/app/context/AppContext";
import { Avatar, Badge, Button, Card } from "@/components/ui";
import {
  DISPLAY_NAME_MAX_LENGTH,
  validateDisplayName,
} from "@/lib/profile/validation";
import { cn } from "@/lib/utils";

interface Feedback {
  tone: "success" | "error";
  message: string;
}

/** Formats an ISO timestamp for display; returns null for anything unusable. */
function formatDate(value: string | null | undefined): string | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

const INPUT_CLASS =
  "w-full rounded-xl border bg-surface px-3 py-2.5 text-sm text-foreground-primary placeholder:text-foreground-muted transition-all focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent";

export function AccountSettingsCard() {
  const auth = useAuth();
  const { authMode } = auth;
  const { setAuthOpen } = useApp();
  const router = useRouter();

  const nameId = useId();
  const nameErrorId = useId();
  const emailId = useId();

  const savedName = auth.user?.displayName ?? "";
  const [draft, setDraft] = useState(savedName);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  // Re-sync the field when the verified identity (or its saved name) changes,
  // for example after signing in as a different person.
  useEffect(() => {
    setDraft(auth.user?.displayName ?? "");
    setFeedback(null);
    setFieldError(null);
  }, [auth.user?.id, auth.user?.displayName]);

  const isDirty = draft.trim() !== savedName.trim();
  const memberSince = formatDate(auth.user?.createdAt);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const validation = validateDisplayName(draft);
    if (!validation.ok) {
      setFieldError(validation.errors[0]?.message ?? "Enter a display name.");
      setFeedback(null);
      return;
    }

    setFieldError(null);
    setFeedback(null);
    setSaving(true);
    const result = await auth.updateDisplayName(validation.value);
    setSaving(false);

    if (result.ok) {
      setFeedback({ tone: "success", message: result.message ?? "Display name saved." });
      return;
    }

    const serverFieldError = result.fields?.find((field) => field.field === "displayName");
    if (serverFieldError) setFieldError(serverFieldError.message);
    setFeedback({
      tone: "error",
      message: result.message ?? "Could not save your display name. Please try again.",
    });
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    const result = await auth.signOut();
    setSigningOut(false);

    if (result.ok) {
      if (authMode === "supabase") {
        router.replace("/login");
        router.refresh();
      }
      return;
    }

    setFeedback({
      tone: "error",
      message: result.message ?? "Sign out failed. Please try again.",
    });
  }

  /* ---------------------------------------------------------------- */
  /* Local demo: no account exists, so say so plainly.                */
  /* ---------------------------------------------------------------- */

  if (authMode !== "supabase") {
    return (
      <Card className="p-6">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
            <UserRound size={18} className="text-accent-text" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-foreground-primary font-display">
                Account
              </h2>
              <Badge variant="outline">Local demo</Badge>
            </div>
            <p className="text-sm text-foreground-secondary mt-1.5">
              You are browsing the local demo. Sign-in and profile editing are
              disabled here, and nothing on this page is saved to a real account.
            </p>
            <p className="text-xs text-foreground-muted mt-2">
              The persona and workspace settings below are sample data stored in
              this browser.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Real session: loading / unavailable / signed out                 */
  /* ---------------------------------------------------------------- */

  if (auth.status === "loading" && !auth.user) {
    return (
      <Card className="p-6" aria-busy="true">
        <h2 className="text-lg font-bold text-foreground-primary font-display">
          Account
        </h2>
        <p className="text-sm text-foreground-muted mt-1">Checking your session…</p>
        <div className="mt-4 space-y-3" aria-hidden="true">
          <div className="h-3 w-2/3 rounded bg-surface-raised animate-pulse" />
          <div className="h-9 w-full rounded-xl bg-surface-raised animate-pulse" />
          <div className="h-9 w-1/2 rounded-xl bg-surface-raised animate-pulse" />
        </div>
      </Card>
    );
  }

  if (!auth.user) {
    const unavailable = auth.status === "error";
    return (
      <Card className="p-6">
        <h2 className="text-lg font-bold text-foreground-primary font-display">
          Account
        </h2>
        <p className="text-sm text-foreground-secondary mt-1.5" role={unavailable ? "alert" : undefined}>
          {unavailable
            ? auth.error ?? "We could not verify your session right now."
            : "You are signed out. Sign in to manage your account."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {unavailable ? (
            <Button variant="secondary" onClick={() => void auth.refresh()}>
              Try again
            </Button>
          ) : (
            <Button variant="primary" onClick={() => setAuthOpen(true)}>
              Sign in
            </Button>
          )}
        </div>
      </Card>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Signed-in account                                                */
  /* ---------------------------------------------------------------- */

  return (
    <Card className="p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <Avatar name={auth.user.displayName ?? auth.user.email ?? "Account"} size="lg" />
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-foreground-primary font-display">
              Account
            </h2>
            <p className="text-sm text-foreground-muted truncate">
              {auth.user.displayName?.trim() || auth.user.email || "Signed-in account"}
            </p>
          </div>
        </div>
        <Badge variant="success">Signed in</Badge>
      </div>

      <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
        <div>
          <label
            htmlFor={nameId}
            className="text-xs font-semibold text-foreground-secondary"
          >
            Display name
          </label>
          <input
            id={nameId}
            name="displayName"
            type="text"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setFieldError(null);
              setFeedback(null);
            }}
            maxLength={DISPLAY_NAME_MAX_LENGTH}
            autoComplete="name"
            placeholder="How your name appears in BizConnect"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={nameErrorId}
            disabled={saving}
            className={cn(
              INPUT_CLASS,
              "mt-1",
              fieldError
                ? "border-danger focus:border-danger focus:ring-[#EF4444]/25"
                : "border-border",
            )}
          />
          <div className="mt-1 flex items-start justify-between gap-3">
            <p
              id={nameErrorId}
              className={cn(
                "text-[11px]",
                fieldError ? "text-danger-text" : "text-foreground-muted",
              )}
              role={fieldError ? "alert" : undefined}
            >
              {fieldError ??
                "Used on your own profile only. Business names are managed separately."}
            </p>
            <span className="text-[11px] text-foreground-muted tabular-nums shrink-0">
              {draft.trim().length}/{DISPLAY_NAME_MAX_LENGTH}
            </span>
          </div>
        </div>

        <div>
          <label htmlFor={emailId} className="text-xs font-semibold text-foreground-secondary">
            Email
          </label>
          <input
            id={emailId}
            type="email"
            value={auth.user.email ?? ""}
            readOnly
            placeholder="No email on this account"
            aria-describedby={`${emailId}-note`}
            className={cn(INPUT_CLASS, "mt-1 border-border bg-surface-raised text-foreground-secondary")}
          />
          <p id={`${emailId}-note`} className="text-[11px] text-foreground-muted mt-1">
            Changing your email address is not available yet.
          </p>
        </div>

        {memberSince && (
          <div className="rounded-xl bg-surface-raised border border-border px-3 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
              Member since
            </p>
            <p className="text-sm text-foreground-primary mt-0.5">{memberSince}</p>
          </div>
        )}

        <div aria-live="polite">
          {feedback && (
            <p
              className={cn(
                "flex items-start gap-1.5 text-xs rounded-lg px-3 py-2",
                feedback.tone === "success"
                  ? "bg-success-soft text-success-text"
                  : "bg-danger-soft text-danger-text",
              )}
              role={feedback.tone === "error" ? "alert" : "status"}
            >
              {feedback.message}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="submit"
            variant="primary"
            loading={saving}
            disabled={!isDirty}
          >
            Save changes
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={!isDirty || saving}
            onClick={() => {
              setDraft(savedName);
              setFieldError(null);
              setFeedback(null);
            }}
          >
            Discard
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="sm:ml-auto"
            loading={signingOut}
            onClick={() => void handleSignOut()}
          >
            Sign out
          </Button>
        </div>
      </form>
    </Card>
  );
}
