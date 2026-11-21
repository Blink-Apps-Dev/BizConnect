"use client";

/**
 * M10.3 — one platform card in the Social Connections Hub.
 *
 * The card separates three things that must never blur together: the status of
 * the external account (Connected / Not connected), how far BizConnect's own
 * connector has got (Beta / Coming soon), and what the platform's API allows
 * (Official API / Needs extra approval / No official API). Each is labelled in
 * its own words, and the capability list carries its own caption because those
 * pills describe the platform, not this product.
 */

import { ArrowUpRight, CalendarClock, ShieldCheck, Wrench } from "lucide-react";
import { ProviderMarkTile } from "@/app/components/brands/ProviderMark";
import { Badge, Button, Card, Pill } from "@/components/ui";
import { cn } from "@/lib/utils";
import { PLATFORM_LABELS } from "@/lib/domain/types";
import {
  PLATFORM_API_SUPPORT_LABELS,
  SOCIAL_CAPABILITY_LABELS,
  type SocialCapability,
} from "@/lib/social/providers";
import {
  stageLabel,
  statusLabel,
  type ConnectionAction,
  type ResolvedConnection,
} from "@/lib/social/connection";

const SUPPORT_TONES = {
  documented: "emerald",
  restricted: "amber",
  none: "rose",
} as const;

const TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatConnectedAt(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : TIME_FORMAT.format(parsed);
}

function CapabilityRow({ capability }: { capability: SocialCapability }) {
  return (
    <li className="flex flex-col gap-1 py-2 border-b border-[#F1F5F9] last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-[#0F172A]">
          {SOCIAL_CAPABILITY_LABELS[capability.id]}
        </span>
        <Pill tone={SUPPORT_TONES[capability.support]} className="px-2 py-0.5 text-[10px]">
          {PLATFORM_API_SUPPORT_LABELS[capability.support]}
        </Pill>
      </div>
      <p className="text-[11px] leading-relaxed text-slate-600">{capability.note}</p>
    </li>
  );
}

function StatusBadge({ item }: { item: ResolvedConnection }) {
  const variant =
    item.status === "connected"
      ? "success"
      : item.status === "action-required"
        ? "warning"
        : "outline";
  return <Badge variant={variant}>{statusLabel(item.status)}</Badge>;
}

interface ConnectionCardProps {
  item: ResolvedConnection;
  onAction: (action: ConnectionAction, item: ResolvedConnection) => void;
}

export function ConnectionCard({ item, onAction }: ConnectionCardProps) {
  const { provider } = item;
  const connectedAt = formatConnectedAt(item.connectedAt);
  const hasConnect = item.actions.includes("connect");
  const hasReconnect = item.actions.includes("reconnect");
  const hasManage = item.actions.includes("manage");
  const hasLearnMore = item.actions.includes("learn-more");

  return (
    <Card className="p-4 sm:p-5 flex flex-col gap-3 min-w-0">
      {/* Identity + status */}
      <div className="flex items-start gap-3 min-w-0">
        <ProviderMarkTile id={provider.id} color={provider.color} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-sm font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif] truncate">
              {provider.name}
            </h3>
            <Pill
              tone={provider.stage === "beta" ? "violet" : "slate"}
              className="px-2 py-0.5 text-[10px]"
            >
              {stageLabel(provider.stage)}
            </Pill>
          </div>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">{provider.blurb}</p>
        </div>
        <div className="shrink-0">
          <StatusBadge item={item} />
        </div>
      </div>

      {/* The connection claim itself */}
      <div
        className={cn(
          "rounded-xl border px-3 py-2.5",
          item.status === "connected"
            ? "border-[#A7F3D0] bg-[#ECFDF5]"
            : item.status === "action-required"
              ? "border-[#FCD34D] bg-[#FFFBEB]"
              : "border-[#E2E8F0] bg-[#F8FAFC]"
        )}
      >
        <p className="text-xs font-semibold text-[#0F172A]">{item.headline}</p>
        {item.accountLabel && (
          <p className="text-[11px] text-slate-700 mt-1 break-words">
            Account: {item.accountLabel}
          </p>
        )}
        {connectedAt && (
          <p className="text-[11px] text-slate-600 mt-1 flex items-center gap-1.5">
            <CalendarClock size={12} className="shrink-0" />
            Authorised {connectedAt}
          </p>
        )}
        <p className="text-[11px] leading-relaxed text-slate-600 mt-1.5">{item.detail}</p>
      </div>

      {/* Relationship to the inbox, stated so the two are not confused. */}
      {provider.inboxChannel && (
        <p className="text-[11px] leading-relaxed text-slate-500">
          {PLATFORM_LABELS[provider.inboxChannel]} already appears in the Business
          Inbox as a message channel — simulated today, not a connected account.
        </p>
      )}

      {/* Platform API reality */}
      <div>
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          <Wrench size={11} className="shrink-0" />
          What {provider.name} allows
        </p>
        <p className="text-[10px] text-slate-500 mt-0.5">
          The platform's own API rules — not something BizConnect can do yet.
        </p>
        <ul className="mt-1.5">
          {provider.capabilities.map((capability) => (
            <CapabilityRow key={capability.id} capability={capability} />
          ))}
        </ul>
      </div>

      {/* What a real connection would enable */}
      <div>
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          <ShieldCheck size={11} className="shrink-0" />
          When it is connected
        </p>
        <ul className="mt-1.5 space-y-1">
          {provider.enablementPreview.map((line) => (
            <li
              key={line}
              className="text-[11px] leading-relaxed text-slate-600 flex gap-1.5"
            >
              <span className="text-slate-300 shrink-0" aria-hidden="true">
                •
              </span>
              <span className="min-w-0">{line}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 mt-auto pt-1">
        {hasConnect && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => onAction("connect", item)}
            aria-label={`Why ${provider.name} cannot be connected yet`}
          >
            Connect
          </Button>
        )}
        {hasReconnect && (
          <Button variant="primary" size="sm" onClick={() => onAction("reconnect", item)}>
            Reconnect
          </Button>
        )}
        {hasManage && (
          <Button variant="secondary" size="sm" onClick={() => onAction("manage", item)}>
            Manage
          </Button>
        )}
        {hasLearnMore && (
          <a
            href={provider.docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#4F46E5] hover:text-[#4338CA] hover:bg-[#EEF2FF] transition-colors min-w-0"
            aria-label={`${provider.name} developer documentation (opens in a new tab)`}
          >
            <span>Learn more</span>
            <ArrowUpRight size={13} className="shrink-0" />
          </a>
        )}
        {!hasConnect && !hasReconnect && item.status !== "connected" && (
          <span className="text-[11px] text-slate-500">
            No sign-in to start yet
          </span>
        )}
      </div>
    </Card>
  );
}
