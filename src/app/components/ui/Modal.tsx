"use client";

import React, { useEffect, type ReactNode } from "react";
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
   * Id of the heading inside `children`. When set, the dialog card carries the
   * dialog semantics and is labelled by that heading.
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
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          {/* Sharp backdrop — no blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0F172A]/50"
          />

          {/* Solid light card — sharp border, crisp shadow */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            transition={{ type: "spring", damping: 26, stiffness: 320 }}
            className={`relative w-full ${className} bg-white border border-[#E2E8F0] rounded-3xl shadow-[0_24px_64px_-16px_rgba(15,23,42,0.25)] my-auto`}
            role={labelId ? "dialog" : undefined}
            aria-modal={labelId ? true : undefined}
            aria-labelledby={labelId}
          >
            {!hideClose && (
              <button
                onClick={onClose}
                className="absolute top-4 right-4 rounded-xl p-2 text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors z-20"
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
