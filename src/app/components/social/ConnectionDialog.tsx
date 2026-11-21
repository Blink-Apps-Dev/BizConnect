"use client";

/**
 * M10.3 — the dialog behind Connect / Reconnect / Manage.
 *
 * It has no success path on purpose. Nothing in this build can authorise an
 * account, so the dialog explains what is missing, what would become possible
 * and where the platform's own rules are documented — then closes. A button
 * here that reported a connection would be the single most misleading control
 * in the product.
 */

import { useEffect, useId, useRef } from "react";
import { ArrowUpRight, KeyRound, ListChecks, ShieldCheck } from "lucide-react";
import { Modal } from "@/app/components/ui/Modal";
import { ProviderMarkTile } from "@/app/components/brands/ProviderMark";
import { Badge, Button, Pill } from "@/components/ui";
import {
  INTEGRATION_GAPS,
  stageLabel,
  statusLabel,
  type ResolvedConnection,
} from "@/lib/social/connection";

interface ConnectionDialogProps {
  item: ResolvedConnection | null;
  onClose: () => void;
}

export function ConnectionDialog({ item, onClose }: ConnectionDialogProps) {
  const titleId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The dialog has no form to submit, so it takes focus on its heading instead.
  useEffect(() => {
    if (item) headingRef.current?.focus();
  }, [item]);

  const provider = item?.provider ?? null;

  return (
    <Modal isOpen={item !== null} onClose={onClose} className="max-w-xl" labelId={titleId}>
      {provider && item ? (
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start gap-3 pr-8">
            <ProviderMarkTile id={provider.id} color={provider.color} size="lg" />
            <div className="min-w-0">
              <h2
                id={titleId}
                ref={headingRef}
                tabIndex={-1}
                className="text-base sm:text-lg font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif] outline-none"
              >
                {item.headline}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <Badge
                  variant={
                    item.status === "connected"
                      ? "success"
                      : item.status === "action-required"
                        ? "warning"
                        : "outline"
                  }
                >
                  {statusLabel(item.status)}
                </Badge>
                <Pill tone={provider.stage === "beta" ? "violet" : "slate"}>
                  {stageLabel(provider.stage)}
                </Pill>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <ListChecks size={12} className="shrink-0" />
              What is missing
            </p>
            <p className="text-xs leading-relaxed text-slate-700 mt-1.5">{item.detail}</p>
            <ul className="mt-2.5 space-y-1.5">
              {INTEGRATION_GAPS.map((gap) => (
                <li
                  key={gap}
                  className="text-[11px] leading-relaxed text-slate-600 flex gap-1.5"
                >
                  <span className="text-slate-300 shrink-0" aria-hidden="true">
                    —
                  </span>
                  <span className="min-w-0">{gap}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <ShieldCheck size={12} className="shrink-0" />
              What a real connection would enable
            </p>
            <ul className="mt-1.5 space-y-1.5">
              {provider.enablementPreview.map((line) => (
                <li
                  key={line}
                  className="text-xs leading-relaxed text-slate-700 flex gap-1.5"
                >
                  <span className="text-[#4F46E5] shrink-0" aria-hidden="true">
                    •
                  </span>
                  <span className="min-w-0">{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <KeyRound size={12} className="shrink-0" />
              What {provider.name} requires
            </p>
            <p className="text-xs leading-relaxed text-slate-700 mt-1.5">
              {provider.accountRequirement}
            </p>
            <p className="text-[11px] leading-relaxed text-slate-600 mt-2">
              BizConnect will never ask for your {provider.name} password. Sign-in
              happens on {provider.name}
              &apos;s own site, and only the permissions you approve there would be
              used.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
            <a
              href={provider.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#4F46E5] hover:text-[#4338CA] hover:bg-[#EEF2FF] transition-colors min-w-0"
              aria-label={`${provider.name} developer documentation (opens in a new tab)`}
            >
              <span>Read the {provider.name} docs</span>
              <ArrowUpRight size={13} className="shrink-0" />
            </a>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
