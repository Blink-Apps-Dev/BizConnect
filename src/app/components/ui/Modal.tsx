"use client";

import React, { useCallback, useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Extra classes for the dialog card, e.g. "max-w-xl" */
  className?: string;
  /** Hide the X button (used by the onboarding quiz) */
  hideClose?: boolean;
  /**
   * Id of the heading inside `children`. When set, the dialog card is labelled
   * by that heading; otherwise it uses a safe generic fallback name.
   */
  labelId?: string;
}

export function Modal({
  isOpen,
  onClose,
  children,
  className = "max-w-2xl",
  hideClose = false,
  labelId,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const dialogLabelId = labelId?.trim();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const close = useCallback(() => onCloseRef.current(), []);

  useEffect(() => {
    if (!isOpen) return;
    const panel = panelRef.current;
    if (!panel) return;

    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const getFocusableElements = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, iframe, [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
        )
      ).filter(
        (element) =>
          !element.matches(":disabled") &&
          element.tabIndex >= 0 &&
          !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
          element.getClientRects().length > 0 &&
          window.getComputedStyle(element).display !== "none" &&
          window.getComputedStyle(element).visibility !== "hidden"
      );
    (closeButtonRef.current ?? getFocusableElements()[0] ?? panel).focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== "Tab") return;

      const focusableInPanel = getFocusableElements();
      if (focusableInPanel.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }

      const first = focusableInPanel[0];
      const last = focusableInPanel[focusableInPanel.length - 1];
      const activeElement = document.activeElement;
      if (!panel.contains(activeElement) || !focusableInPanel.includes(activeElement as HTMLElement)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (returnFocusRef.current?.isConnected) returnFocusRef.current.focus();
    };
  }, [isOpen, close]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          {/* Sharp backdrop — no blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/72"
          />

          {/* Solid light card — sharp border, crisp shadow */}
          <motion.div
            ref={panelRef}
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            transition={{ type: "spring", damping: 26, stiffness: 320 }}
            className={`relative w-full ${className} bg-surface border border-border rounded-3xl shadow-floating my-auto`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogLabelId || undefined}
            aria-label={dialogLabelId ? undefined : "Dialog"}
            tabIndex={-1}
          >
            {!hideClose && (
              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                className="absolute top-4 right-4 rounded-xl p-2 text-foreground-muted hover:text-foreground-primary hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 transition-colors z-20"
                aria-label="Close modal"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            )}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
