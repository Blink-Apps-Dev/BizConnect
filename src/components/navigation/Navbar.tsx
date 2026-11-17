"use client";

import React, { useState } from "react";
import { HubSwitcher, HubMode } from "./HubSwitcher";
import { WalletModal } from "./WalletModal";
import { Search, PlusCircle, Wallet, Sparkles, SlidersHorizontal, X } from "lucide-react";

interface NavbarProps {
  activeMode: HubMode;
  onModeChange: (mode: HubMode) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onOpenPostModal: () => void;
}

export function Navbar({
  activeMode,
  onModeChange,
  searchQuery,
  onSearchChange,
  onOpenPostModal,
}: NavbarProps) {
  const [isWalletOpen, setIsWalletOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-white/[0.08] bg-[#08090e]/80 backdrop-blur-xl transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20 gap-4">
            {/* Logo and Brand */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 via-indigo-600 to-purple-600 p-[1px] shadow-neon-cyan">
                <div className="w-full h-full bg-[#090b12] rounded-[11px] flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-cyan-400 animate-pulse" />
                </div>
              </div>
              <div className="hidden sm:block">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-extrabold tracking-tight text-white">
                    SYNAPSE
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
                    DUAL-HUB
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 font-medium">
                  {activeMode === "marketplace" ? "AI Marketplace" : "App Discovery"}
                </p>
              </div>
            </div>

            {/* Central Hub Switcher */}
            <div className="flex justify-center">
              <HubSwitcher activeMode={activeMode} onChange={onModeChange} />
            </div>

            {/* Right Action Controls */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {/* Contextual Action Button */}
              <button
                onClick={onOpenPostModal}
                className={`hidden md:flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold shadow-lg transition-all duration-300 ${
                  activeMode === "marketplace"
                    ? "bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white shadow-neon-cyan"
                    : "bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white shadow-neon-purple"
                }`}
              >
                <PlusCircle className="w-4 h-4" />
                <span>{activeMode === "marketplace" ? "Post a Request" : "Submit App"}</span>
              </button>

              {/* Connect Wallet / Profile Button */}
              <button
                onClick={() => setIsWalletOpen(true)}
                className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-200 transition-colors"
              >
                <Wallet className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">0x7F...3B9a</span>
                <span className="sm:hidden">Wallet</span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              </button>
            </div>
          </div>

          {/* Sticky Sub-Header Search Bar */}
          <div className="py-3 border-t border-white/[0.05] flex items-center justify-between gap-4">
            <div className="relative flex-1 max-w-2xl">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={
                  activeMode === "marketplace"
                    ? "Search requests by skill (e.g. LangGraph, Next.js 15, Three.js, n8n)..."
                    : "Search tools by name, tag, or creator (e.g. PromptForge, NeuralMorph, WebGPU)..."
                }
                className="w-full pl-10 pr-9 py-2 rounded-xl glass-input text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  onClick={() => onSearchChange("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400 font-mono">
              <kbd className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300 text-[10px]">
                Esc
              </kbd>
              <span>to clear</span>
            </div>
          </div>
        </div>
      </header>

      {/* Wallet / Identity Modal */}
      <WalletModal isOpen={isWalletOpen} onClose={() => setIsWalletOpen(false)} />
    </>
  );
}

