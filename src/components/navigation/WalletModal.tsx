"use client";

import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { useToast } from "../ui/Toast";
import { Wallet, ShieldCheck, Copy, ArrowUpRight, Award, Zap, LogOut } from "lucide-react";

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function WalletModal({ isOpen, onClose }: WalletModalProps) {
  const { showToast } = useToast();
  const [walletAddress] = useState("0x7F91...3B9a");
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText("0x7F912D92e85C198F01b2D10373B9a");
    setCopied(true);
    showToast("Address Copied", "Public key copied to clipboard", "info");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDeposit = () => {
    showToast("Escrow Balance Updated", "+500 Platform Credits simulated", "success");
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Identity & Escrow Wallet"
      subtitle="Decentralized proof of talent, active escrow balances, and reputation score."
    >
      <div className="space-y-6">
        {/* Wallet Address Bar */}
        <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/40 border border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center text-white font-bold text-xs shadow-neon-cyan">
              NX
            </div>
            <div>
              <p className="text-xs text-slate-400 font-medium">Connected Web3 Key</p>
              <p className="text-sm font-mono text-white font-semibold">{walletAddress}</p>
            </div>
          </div>
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-mono text-slate-300 transition-colors"
          >
            <Copy className="w-3.5 h-3.5 text-cyan-400" />
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        {/* Balance Grid */}
        <div className="grid grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-gradient-to-br from-indigo-950/40 to-slate-900/60 border border-indigo-500/20">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">Escrow Credits</span>
              <Zap className="w-4 h-4 text-cyan-400" />
            </div>
            <p className="text-2xl font-bold text-white mt-2 tracking-tight">2,450 NX</p>
            <p className="text-[11px] text-emerald-400 mt-1">≈ $2,450.00 USD Verified</p>
          </div>

          <div className="p-4 rounded-xl bg-gradient-to-br from-purple-950/40 to-slate-900/60 border border-purple-500/20">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">Reputation Tier</span>
              <Award className="w-4 h-4 text-purple-400" />
            </div>
            <p className="text-2xl font-bold text-white mt-2 tracking-tight">Tier 1 Elite</p>
            <p className="text-[11px] text-purple-300 mt-1">Top 1% Verified Match Rate</p>
          </div>
        </div>

        {/* Verification Status */}
        <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/20 flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
          <p className="text-xs text-slate-300">
            Smart contract escrow protection active. Zero fees on project milestone completions.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-3 pt-2">
          <button
            onClick={() => {
              showToast("Wallet Disconnected", "Session cleared", "warning");
              onClose();
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 text-xs font-semibold transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Disconnect
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-colors"
            >
              Close
            </button>
            <button
              onClick={handleDeposit}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-semibold text-xs shadow-neon-cyan transition-all"
            >
              <ArrowUpRight className="w-4 h-4" />
              Deposit Escrow
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

