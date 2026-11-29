"use client";

import React from "react";
import { cn } from "@/lib/utils";

export { Modal } from "./Modal";

/* ------------------------------------------------------------------ */
/* Placeholder avatar images (Unsplash-style square headshots)        */
/* ------------------------------------------------------------------ */

const AVATAR_PLACEHOLDERS = {
  "alex.jpg": "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&h=120&fit=crop&crop=face&q=80",
  "maya.jpg": "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&h=120&fit=crop&crop=face&q=80",
  "sam.jpg": "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120&h=120&fit=crop&crop=face&q=80",
  "nora.jpg": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&h=120&fit=crop&crop=face&q=80",
  "jordan.jpg": "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=120&h=120&fit=crop&crop=face&q=80",
  "tori.jpg": "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&h=120&fit=crop&crop=face&q=80",
  "liang.jpg": "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&h=120&fit=crop&crop=face&q=80",
  "default.jpg": "https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=120&h=120&fit=crop&crop=face&q=80",
};

type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZES: Record<AvatarSize, { px: string; url: number }> = {
  xs: { px: "w-7 h-7", url: 96 },
  sm: { px: "w-9 h-9", url: 128 },
  md: { px: "w-11 h-11", url: 176 },
  lg: { px: "w-14 h-14", url: 224 },
  xl: { px: "w-20 h-20", url: 320 },
};

interface AvatarProps {
  name?: string;
  src?: string | null;
  size?: AvatarSize;
  ring?: boolean;
  online?: boolean | null;
  className?: string;
  alt?: string;
}

export function Avatar({
  name = "User",
  src,
  size = "md",
  ring = false,
  online,
  className,
  alt,
}: AvatarProps) {
  const rawKey = src ?? "default.jpg";
  const key = rawKey.split("/").pop() ?? "default.jpg";
  const fallback =
    AVATAR_PLACEHOLDERS[key as keyof typeof AVATAR_PLACEHOLDERS] ??
    AVATAR_PLACEHOLDERS["default.jpg"];
  const sizeMeta = SIZES[size];
  const initials = name
    .split(/\s|-|_/)
    .map((w) => w[0])
    .filter(Boolean)
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const useImage = Boolean(src) && src !== fallback;
  return (
    <div className={cn(
      "relative shrink-0 overflow-hidden rounded-full ring-2 ring-transparent transition-all",
      sizeMeta.px,
      ring && "ring-accent/40",
      className
    )}>
      {useImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src as string}
          alt={alt ?? name}
          width={sizeMeta.url}
          height={sizeMeta.url}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#20294A] to-[#0C1322] text-sm font-bold tracking-wide text-accent-text select-none">
          {initials}
        </div>
      )}
      {online !== null && (
        <span
          className={cn(
            "absolute bottom-0 right-0 block rounded-full border-2 border-surface",
            size === "xs"
              ? "w-2 h-2"
              : size === "sm"
              ? "w-2.5 h-2.5"
              : "w-3 h-3",
            online ? "bg-success" : "bg-border-strong"
          )}
        />
      )}
    </div>
  );
}

type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "emerald"
  | "violet"
  | "destructive";

type ButtonSize = "xs" | "sm" | "md" | "lg";

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-white border border-accent hover:bg-accent-hover hover:border-accent-hover shadow-elevated active:translate-y-[1px]",
  secondary:
    "bg-surface-raised text-foreground-primary border border-border hover:border-border-strong hover:bg-[#172133] active:translate-y-[1px]",
  ghost:
    "bg-transparent text-foreground-secondary border border-transparent hover:bg-surface-raised hover:text-foreground-primary active:translate-y-[1px]",
  emerald:
    "bg-success text-white border border-success hover:bg-[#059669] shadow-elevated active:translate-y-[1px]",
  violet:
    "bg-accent text-white border border-accent hover:bg-accent-hover shadow-elevated active:translate-y-[1px]",
  destructive:
    "bg-danger text-white border border-danger hover:bg-[#be123c] shadow-elevated active:translate-y-[1px]",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  xs: "px-2 py-1 text-[11px] rounded-lg leading-none",
  sm: "px-3 py-1.5 text-xs rounded-xl leading-none",
  md: "px-4 py-2 text-sm rounded-xl leading-normal",
  lg: "px-5 py-2.5 text-sm rounded-xl leading-normal",
};

export function Button({
  children,
  variant = "primary",
  size = "md",
  className,
  loading,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 font-semibold tracking-tight whitespace-nowrap transition duration-150 focus-visible:ring-2 focus-visible:ring-accent/45 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
        VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
        disabled && "opacity-50 pointer-events-none",
        loading && "opacity-80 pointer-events-none"
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <span className="inline-block w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
      ) : null}
      {children}
    </button>
  );
}

interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  flat?: boolean;
}

/* ------------------------------------------------------------------ */
/* Badge                                                              */
/* ------------------------------------------------------------------ */

type BadgeVariant = "default" | "outline" | "success" | "warning" | "destructive";

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  default: "bg-accent-soft text-accent-text border-accent/40",
  outline: "bg-transparent text-foreground-secondary border-border-strong",
  success: "bg-success-soft text-success-text border-success-border",
  warning: "bg-warning-soft text-warning-text border-warning-border",
  destructive: "bg-danger-soft text-danger-text border-danger-border",
};

export function Badge({ children, variant = "default", className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
        BADGE_VARIANTS[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Card({
  children,
  className,
  hover = false,
  flat = false,
}: CardProps) {
  return (
    <div
      className={cn(
        flat ? "" : "bg-surface",
        "rounded-2xl border border-border shadow-card",
        hover && "transition duration-200 hover:border-border-strong hover:shadow-elevated",
        className
      )}
    >
      {children}
    </div>
  );
}

type PillTone = "slate" | "indigo" | "emerald" | "amber" | "violet" | "rose";

interface PillProps {
  children: React.ReactNode;
  tone?: PillTone;
  outline?: boolean;
  className?: string;
}

const PILL_TONES: Record<PillTone, string> = {
  slate: "bg-surface-raised text-foreground-secondary border-border",
  indigo: "bg-accent-soft text-accent-text border-accent/40",
  emerald: "bg-success-soft text-success-text border-success-border",
  amber: "bg-warning-soft text-warning-text border-warning-border",
  violet: "bg-accent-soft text-accent-text border-accent/35",
  rose: "bg-danger-soft text-danger-text border-danger-border",
};

export function Pill({
  children,
  tone = "slate",
  outline = false,
  className,
}: PillProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
        outline ? "bg-transparent" : PILL_TONES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

interface SectionTitleProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  eyebrow?: string;
}

export function SectionTitle({
  title,
  subtitle,
  action,
  eyebrow,
}: SectionTitleProps) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        {eyebrow && (
          <p className="text-[11px] font-bold uppercase tracking-widest text-accent-text">
            {eyebrow}
          </p>
        )}
        <h2 className="text-xl font-bold text-foreground-primary tracking-tight mt-0.5">
          {title}
        </h2>
        {subtitle && <p className="text-sm text-foreground-muted mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="flex-shrink-0">{action}</div>}
    </div>
  );
}

interface TextInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
}

export function TextInput({
  className,
  label,
  error,
  left,
  right,
  ...props
}: TextInputProps) {
  return (
    <div className="space-y-1">
      {label && (
        <label className="text-xs font-semibold text-foreground-secondary">{label}</label>
      )}
      <div className="relative">
        {left && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-foreground-muted text-sm">
            {left}
          </span>
        )}
        <input
          className={cn(
            "w-full rounded-xl border bg-surface-sunken px-3 py-2.5 text-sm text-foreground-primary placeholder:text-foreground-muted transition-all",
            "focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent",
            left ? "pl-9" : "",
            right ? "pr-9" : "",
            error
              ? "border-danger focus:border-danger focus:ring-danger/25"
              : "border-border",
            className
          )}
          {...props}
        />
        {right && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-foreground-muted text-sm">
            {right}
          </span>
        )}
      </div>
      {error && <p className="text-xs text-danger-text">{error}</p>}
    </div>
  );
}

interface TextAreaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
}

export function TextArea({
  className,
  label,
  ...props
}: TextAreaProps) {
  return (
    <div className="space-y-1">
      {label && (
        <label className="text-xs font-semibold text-foreground-secondary">{label}</label>
      )}
      <textarea
        className={cn(
          "w-full rounded-xl border border-border bg-surface-sunken px-3 py-2.5 text-sm text-foreground-primary placeholder:text-foreground-muted transition-all resize-none",
          "focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent",
          className
        )}
        {...props}
      />
    </div>
  );
}

interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: Array<{ value: string; label: string }>;
  right?: React.ReactNode;
}

export function Select({
  className,
  label,
  options,
  right,
  children,
  ...props
}: SelectProps) {
  return (
    <div className="space-y-1">
      {label && (
        <label className="text-xs font-semibold text-foreground-secondary">{label}</label>
      )}
      <div className="relative">
        <select
          className={cn(
            "w-full rounded-xl border border-border bg-surface-sunken px-3 py-2.5 text-sm text-foreground-primary transition-all appearance-none",
            "focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent",
            className
          )}
          {...props}
        >
          {children}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-foreground-muted">
          {right ?? (
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="2 4 6 8 10 4" />
            </svg>
          )}
        </span>
      </div>
    </div>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: ToggleProps) {
  return (
    <div
      className={cn(
        "inline-flex items-start gap-3 cursor-pointer select-none",
        disabled && "opacity-50 pointer-events-none"
      )}
      onClick={() => !disabled && onChange(!checked)}
      role="switch"
      aria-checked={checked}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (!disabled) onChange(!checked);
        }
      }}
    >
      <span
        className={cn(
          "relative mt-0.5 shrink-0 inline-flex h-6 w-10 items-center rounded-full border transition-colors duration-150",
          checked
            ? "bg-accent border-accent shadow-sm shadow-[#4F46E5]/20"
            : "bg-surface-raised border-border-strong"
        )}
      >
        <span
          className={cn(
            "absolute left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150",
            checked ? "translate-x-[16px]" : "translate-x-0"
          )}
        />
      </span>
      {(label || description) && (
        <div className="space-y-0.5">
          {label && (
            <span className="text-sm font-semibold text-foreground-primary">{label}</span>
          )}
          {description && (
            <span className="text-xs text-foreground-muted">{description}</span>
          )}
        </div>
      )}
    </div>
  );
}

interface TabBarProps {
  items: Array<{ value: string; label: string; icon?: React.ReactNode }>;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export function TabBar({
  items,
  value,
  onChange,
  className,
}: TabBarProps) {
  return (
    <div
      className={cn(
        "inline-flex rounded-xl border border-border bg-surface-sunken p-1 shadow-inset",
        className
      )}
    >
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          onClick={() => onChange(item.value)}
          className={cn(
            "relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
            value === item.value
              ? "text-foreground-primary bg-surface-raised shadow-card"
              : "text-foreground-muted hover:text-foreground-primary",
            item.icon && "gap-1.5"
          )}
        >
          {item.icon}
          {item.label}
          {value === item.value && (
            <span className="absolute inset-x-0 bottom-0 h-[2px] bg-accent rounded-full" />
          )}
        </button>
      ))}
    </div>
  );
}
