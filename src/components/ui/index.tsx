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
      ring && "ring-[#4F46E5]/40",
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
        <div className="w-full h-full bg-gradient-to-br from-[#E0E7FF] to-[#C7D2FE] flex items-center justify-center text-[#4F46E5] font-bold text-sm tracking-wide select-none">
          {initials}
        </div>
      )}
      {online !== null && (
        <span
          className={cn(
            "absolute bottom-0 right-0 rounded-full border-2 border-white/80 block",
            size === "xs"
              ? "w-2 h-2"
              : size === "sm"
              ? "w-2.5 h-2.5"
              : "w-3 h-3",
            online ? "bg-[#10B981]" : "bg-[#CBD5E1]"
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
    "bg-[#4F46E5] text-white border-transparent hover:bg-[#4338CA] shadow-sm shadow-[#4F46E5]/20 active:translate-y-[1px] active:shadow-inner",
  secondary:
    "bg-white text-[#0F172A] border border-[#E2E8F0] hover:border-[#CBD5E1] hover:bg-[#F8FAFC] active:translate-y-[1px]",
  ghost:
    "bg-transparent text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] active:translate-y-[1px]",
  emerald:
    "bg-[#10B981] text-white border-transparent hover:bg-[#059669] shadow-sm shadow-[#10B981]/20 active:translate-y-[1px]",
  violet:
    "bg-gradient-to-r from-[#7C3AED] to-[#D946EF] text-white border-transparent hover:opacity-90 shadow-sm",
  destructive:
    "bg-[#EF4444] text-white border-transparent hover:bg-[#DC2626] active:translate-y-[1px]",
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
        "inline-flex items-center justify-center gap-2 font-semibold tracking-tight transition-all duration-150 whitespace-nowrap",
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
  default: "bg-[#EEF2FF] text-[#4F46E5] border-[#C7D2FE]",
  outline: "bg-transparent text-slate-600 border-slate-200",
  success: "bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]",
  warning: "bg-[#FEF3C7] text-[#D97706] border-[#FCD34D]",
  destructive: "bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]",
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
        flat ? "bg-transparent" : "bg-white",
        "rounded-2xl border border-[#E2E8F0] shadow-[0_1px_3px_rgba(15,23,42,0.06)]",
        hover && "transition-all duration-200 hover:border-[#CBD5E1] hover:shadow-[0_8px_24px_-8px_rgba(15,23,42,0.12)] hover:-translate-y-[2px]",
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
  slate: "bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]",
  indigo: "bg-[#EEF2FF] text-[#4338CA] border-[#A5B4FC]",
  emerald: "bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]",
  amber: "bg-[#FFFBEB] text-[#B45309] border-[#FCD34D]",
  violet: "bg-[#F5F3FF] text-[#6D28D9] border-[#C4B5FD]",
  rose: "bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]",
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
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#4F46E5]">
            {eyebrow}
          </p>
        )}
        <h2 className="text-xl font-bold text-[#0F172A] tracking-tight mt-0.5">
          {title}
        </h2>
        {subtitle && <p className="text-sm text-[#64748B] mt-0.5">{subtitle}</p>}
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
        <label className="text-xs font-semibold text-[#334155]">{label}</label>
      )}
      <div className="relative">
        {left && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#94A3B8] text-sm">
            {left}
          </span>
        )}
        <input
          className={cn(
            "w-full rounded-xl border bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-all",
            "focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25 focus:border-[#4F46E5]",
            left ? "pl-9" : "",
            right ? "pr-9" : "",
            error
              ? "border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]/25"
              : "border-[#E2E8F0]",
            className
          )}
          {...props}
        />
        {right && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] text-sm">
            {right}
          </span>
        )}
      </div>
      {error && <p className="text-xs text-[#EF4444]">{error}</p>}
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
        <label className="text-xs font-semibold text-[#334155]">{label}</label>
      )}
      <textarea
        className={cn(
          "w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-all resize-none",
          "focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25 focus:border-[#4F46E5]",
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
        <label className="text-xs font-semibold text-[#334155]">{label}</label>
      )}
      <div className="relative">
        <select
          className={cn(
            "w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm text-[#0F172A] transition-all appearance-none",
            "focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/25 focus:border-[#4F46E5]",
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
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8]">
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
            ? "bg-[#4F46E5] border-[#4F46E5] shadow-sm shadow-[#4F46E5]/20"
            : "bg-white border-[#CBD5E1]"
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
            <span className="text-sm font-semibold text-[#0F172A]">{label}</span>
          )}
          {description && (
            <span className="text-xs text-[#64748B]">{description}</span>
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
        "inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-sm",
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
              ? "text-[#4F46E5] bg-white shadow-sm"
              : "text-[#64748B] hover:text-[#0F172A]",
            item.icon && "gap-1.5"
          )}
        >
          {item.icon}
          {item.label}
          {value === item.value && (
            <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#4F46E5] rounded-full" />
          )}
        </button>
      ))}
    </div>
  );
}
