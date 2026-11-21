"use client";

/**
 * M10.3 — official brand marks for the Social Connections Hub.
 *
 * `BRAND_PATHS` is keyed by `SocialProviderId`, so adding a platform to the
 * registry without a mark is a compile error rather than a blank square.
 *
 * The marks are the platforms' own glyphs in `currentColor`, used to identify
 * the service a business would connect. They carry no status meaning — status
 * is always the separate badge next to them — and they are decorative to a
 * screen reader, because the platform name is read from the card text.
 */

import { BRAND_PATHS, BRAND_VIEWBOX } from "./marks";
import type { SocialProviderId } from "@/lib/social/providers";
import { cn } from "@/lib/utils";

interface ProviderMarkProps {
  id: SocialProviderId;
  size?: number;
  className?: string;
}

export function ProviderMark({ id, size = 20, className }: ProviderMarkProps) {
  const mark = BRAND_PATHS[id];
  if (!mark) return null;

  return (
    <svg
      viewBox={BRAND_VIEWBOX}
      width={size}
      height={size}
      fill="currentColor"
      className={cn("shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path d={mark.d} />
    </svg>
  );
}

interface ProviderMarkTileProps {
  id: SocialProviderId;
  /** The platform's brand colour, from the registry. */
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const TILE_SIZES = {
  sm: "w-8 h-8 rounded-lg",
  md: "w-11 h-11 rounded-xl",
  lg: "w-14 h-14 rounded-2xl",
} as const;

const MARK_SIZES = { sm: 16, md: 22, lg: 28 } as const;

export function ProviderMarkTile({
  id,
  color,
  size = "md",
  className,
}: ProviderMarkTileProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center text-white",
        TILE_SIZES[size],
        className
      )}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      <ProviderMark id={id} size={MARK_SIZES[size]} />
    </span>
  );
}
