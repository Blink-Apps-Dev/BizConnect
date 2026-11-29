"use client";

/**
 * M10.4 — the live source inside the Business Inbox.
 *
 * One Inbox, two record stores shown honestly: the seeded demo workspace lives
 * in this browser, and this section reads the enquiries the database holds for
 * a business on the signed-in account. The switch is deliberate — mixing the two
 * lists would make demo rows look like real customer records.
 *
 * Nothing is fetched when the deployment has no Supabase configuration: the
 * screen says so instead of showing an empty inbox that implies there are no
 * enquiries.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Database } from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { useAuth } from "@/app/context/AuthContext";
import { Badge, Button, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { BusinessView } from "@/lib/businesses/service";
import { EnquiryPipelinePanel } from "./EnquiryPipelinePanel";

type Portfolio =
  | { status: "loading" }
  | { status: "ready"; businesses: BusinessView[] }
  | { status: "unavailable" };

function Notice({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: { label: string; onClick: () => void; variant?: "primary" | "secondary" };
}) {
  return (
    <Card className="p-6 max-w-2xl">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
          <Database size={18} className="text-accent-text" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-foreground-primary font-display">
            {title}
          </h2>
          <p className="text-sm text-foreground-secondary mt-1.5">{body}</p>
          {action && (
            <div className="mt-4">
              <Button variant={action.variant ?? "primary"} onClick={action.onClick}>
                {action.label}
              </Button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

export function LiveEnquiriesSection({ onBack }: { onBack: () => void }) {
  const auth = useAuth();
  const { setAuthOpen, setActiveView } = useApp();
  const [portfolio, setPortfolio] = useState<Portfolio>({ status: "loading" });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setPortfolio({ status: "loading" });
    try {
      const response = await fetch("/api/businesses", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setPortfolio({ status: "unavailable" });
        return;
      }
      const businesses = (payload as { businesses?: unknown } | null)?.businesses;
      setPortfolio({
        status: "ready",
        businesses: Array.isArray(businesses)
          ? (businesses as BusinessView[]).filter(
              (business) => business && typeof business.id === "string",
            )
          : [],
      });
    } catch {
      setPortfolio({ status: "unavailable" });
    }
  }, []);

  useEffect(() => {
    if (auth.authMode !== "supabase" || !auth.user) return;
    void load();
  }, [auth.authMode, auth.user?.id, load]);

  const businesses = useMemo(
    () => (portfolio.status === "ready" ? portfolio.businesses : []),
    [portfolio],
  );

  const selected = useMemo(() => {
    if (businesses.length === 0) return null;
    return businesses.find((business) => business.id === selectedId) ?? businesses[0];
  }, [businesses, selectedId]);

  const header = (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="ghost" size="xs" onClick={onBack}>
        ← Demo workspace
      </Button>
      <Badge variant="default">
        <Database size={11} className="mr-1" />
        Stored in Postgres
      </Badge>
      <span className="text-[11px] text-foreground-muted">
        These rows are written by the API, not by this browser.
      </span>
    </div>
  );

  if (auth.authMode !== "supabase") {
    return (
      <div className="px-4 py-5 space-y-4">
        {header}
        <Notice
          title="Live enquiries need a BizConnect account"
          body="This build is running the local browser demo, so there is no account to own a
            business and no database to read enquiries from. The Demo workspace stays available.
            Set AUTH_MODE=supabase with a project to use the stored pipeline."
          action={{ label: "Back to the demo workspace", onClick: onBack, variant: "secondary" }}
        />
      </div>
    );
  }

  if (!auth.user) {
    return (
      <div className="px-4 py-5 space-y-4">
        {header}
        <Notice
          title="Sign in to see stored enquiries"
          body="Live enquiries belong to a business on your account, so they are only readable
            after sign-in. Your browser demo workspace is untouched either way."
          action={{ label: "Sign in", onClick: () => setAuthOpen(true) }}
        />
      </div>
    );
  }

  if (portfolio.status === "loading") {
    return (
      <div className="px-4 py-5 space-y-4">
        {header}
        <Card className="p-6" aria-busy="true">
          <p className="text-sm text-foreground-muted">Loading your businesses…</p>
          <div className="mt-4 space-y-3" aria-hidden="true">
            <div className="h-20 w-full rounded-xl bg-surface-raised animate-pulse" />
          </div>
        </Card>
      </div>
    );
  }

  if (portfolio.status === "unavailable") {
    return (
      <div className="px-4 py-5 space-y-4">
        {header}
        <Notice
          title="Your businesses could not be loaded"
          body="The account lookup failed, so no enquiry list was requested. Nothing was changed."
          action={{ label: "Try again", onClick: () => void load(), variant: "secondary" }}
        />
      </div>
    );
  }

  if (businesses.length === 0) {
    return (
      <div className="px-4 py-5 space-y-4">
        {header}
        <Notice
          title="You do not own a business yet"
          body="Create a business first — enquiries are stored against it and only its members can
            read them."
          action={{
            label: "Open Business",
            onClick: () => setActiveView("business"),
          }}
        />
      </div>
    );
  }

  return (
    <div className="px-4 py-5 space-y-4">
      {header}

      {businesses.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Choose a business">
          {businesses.map((business) => (
            <button
              key={business.id}
              type="button"
              aria-pressed={selected?.id === business.id}
              onClick={() => setSelectedId(business.id)}
              className={cn(
                "rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                selected?.id === business.id
                  ? "border-accent bg-accent-soft text-accent-text"
                  : "border-border bg-surface text-foreground-secondary hover:border-border-strong",
              )}
            >
              {business.name}
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div className="max-w-5xl">
          <EnquiryPipelinePanel
            // Remount per business so no thread from another tenant can linger
            // in this component's state.
            key={selected.id}
            businessId={selected.id}
            businessName={selected.name}
            role={selected.role}
          />
        </div>
      )}
    </div>
  );
}
