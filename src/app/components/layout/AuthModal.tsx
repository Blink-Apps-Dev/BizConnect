"use client";

import React, { useState } from "react";
import { Mail, Globe, Zap, Check } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Avatar, Button, TextInput } from "@/components/ui";
import { PERSONAS, useApp } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";

export function AuthModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { switchPersona, reOpenOnboarding } = useApp();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const applyPersona = (id: string) => {
    setPicked(id);
    switchPersona(id);
  };

  const handleClose = () => {
    setSent(false);
    setEmail("");
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} className="max-w-md">
      <div className="p-6 sm:p-8">
        <h2 className="text-xl font-bold text-[#0F172A] tracking-tight">Sign in to BizConnect</h2>
        <p className="text-sm text-[#64748B] mt-1 mb-6">
          Mock authentication — nothing leaves your browser.
        </p>

        {/* Email */}
        <div className="space-y-3">
          {sent ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-[#ECFDF5] px-4 py-3 text-sm font-semibold text-[#047857]">
              <Check className="w-4 h-4" /> Magic link sent to {email} (demo)
            </div>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (email.trim()) setSent(true);
              }}
            >
              <TextInput
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@business.com"
              />
              <Button type="submit" disabled={!email.trim()}>
                <Mail className="w-4 h-4" /> Sign in
              </Button>
            </form>
          )}

          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              setSent(true);
              setEmail("demo@gmail.com");
            }}
          >
            <Globe className="w-4 h-4" /> Continue with Google
          </Button>
        </div>

        <div className="flex items-center gap-3 my-6">
          <span className="h-px flex-1 bg-[#E2E8F0]" />
          <span className="text-[10px] font-black uppercase tracking-wider text-[#94A3B8]">
            Quick Demo Switcher
          </span>
          <span className="h-px flex-1 bg-[#E2E8F0]" />
        </div>

        {/* Personas */}
        <div className="space-y-2">
          {PERSONAS.map((p) => (
            <button
              key={p.id}
              onClick={() => applyPersona(p.id)}
              className={cn(
                "w-full flex items-center gap-3 rounded-xl border-2 p-3 text-left transition-all",
                picked === p.id
                  ? "border-[#4F46E5] bg-[#EEF2FF]"
                  : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
              )}
            >
              <Avatar name={p.name} src={p.avatar} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#0F172A] truncate">{p.name}</p>
                <p className="text-xs text-[#64748B] truncate">
                  {p.roleLabel} · {p.handle}
                </p>
              </div>
              {picked === p.id && <Check className="w-4 h-4 text-[#4F46E5] shrink-0" />}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 mt-6">
          <button
            onClick={() => {
              handleClose();
              reOpenOnboarding();
            }}
            className="text-xs font-semibold text-[#4F46E5] hover:underline"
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
