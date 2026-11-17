"use client";

import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { useToast } from "../ui/Toast";
import { Sparkles, Check, Send, ShieldCheck, Cpu, Terminal, Laptop } from "lucide-react";

interface EarlyAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function EarlyAccessModal({ isOpen, onClose }: EarlyAccessModalProps) {
  const { showToast } = useToast();
  const [email, setEmail] = useState("");
  const [os, setOs] = useState<"macOS" | "Windows" | "Linux">("macOS");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    showToast(
      "VIP Waitlist Confirmed!",
      `Reserved slot #1,842 for ${email} on ${os}. Check your inbox for your cryptographic invite token.`,
      "success"
    );
  };

  const handleResetModal = () => {
    setSubmitted(false);
    setEmail("");
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Microsauce: OS Floating Capsule VIP Access"
      subtitle="The ultra-lightweight floating desktop companion for autonomous developer workflows."
    >
      {!submitted ? (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* OS Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-2">
              Select Primary Target Platform:
            </label>
            <div className="grid grid-cols-3 gap-3">
              {(["macOS", "Windows", "Linux"] as const).map((platform) => (
                <button
                  key={platform}
                  type="button"
                  onClick={() => setOs(platform)}
                  className={`py-3 px-2 rounded-xl text-xs font-semibold border flex flex-col items-center gap-1.5 transition-all ${
                    os === platform
                      ? "bg-cyan-500/20 text-cyan-300 border-cyan-400 shadow-neon-cyan"
                      : "bg-white/[0.03] text-slate-400 border-white/10 hover:text-white"
                  }`}
                >
                  <Laptop className="w-4 h-4" />
                  <span>{platform}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Email input */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Work or Personal Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="founder@studio.ai or dev@domain.com"
              className="w-full px-4 py-3 rounded-xl glass-input text-xs sm:text-sm text-white placeholder:text-slate-500 font-medium"
              required
            />
          </div>

          {/* Feature Highlights */}
          <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Native Rust/Tauri runtime with &lt;18MB memory footprint.</span>
            </div>
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Global hotkey (`⌘ + Shift + Space`) to summon AI micro-tools anywhere.</span>
            </div>
          </div>

          {/* Buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-bold text-xs shadow-neon-cyan transition-all"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Claim Priority Access</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="py-6 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-400 mx-auto">
            <Check className="w-7 h-7" />
          </div>
          <div>
            <h4 className="text-xl font-bold text-white">You're #1,842 in Line!</h4>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              We have reserved your beta slot for {os}. Look out for an invitation email with instructions to download the first release candidate.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-black/50 border border-white/10 max-w-xs mx-auto">
            <span className="text-[10px] font-mono text-slate-400 uppercase">Your VIP Referral Code</span>
            <p className="text-sm font-mono font-bold text-cyan-400 mt-0.5">SYNAPSE-CAPSULE-BETA</p>
          </div>

          <button
            onClick={handleResetModal}
            className="px-6 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors"
          >
            Done
          </button>
        </div>
      )}
    </Modal>
  );
}

