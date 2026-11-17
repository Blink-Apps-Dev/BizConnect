"use client";

import React, { useState } from "react";
import { EarlyAccessModal } from "./EarlyAccessModal";
import { Sparkles, ArrowRight, Laptop, X, Terminal, Cpu } from "lucide-react";

export function CapsuleBanner() {
  const [isOpenModal, setIsOpenModal] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  if (isDismissed) return null;

  return (
    <>
      <aside aria-label="Product announcement" className="relative z-30 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-12">
        <div className="relative rounded-3xl p-6 sm:p-8 bg-gradient-to-r from-[#0d1222]/90 via-[#131128]/95 to-[#0e1628]/90 border border-cyan-500/30 backdrop-blur-2xl shadow-2xl overflow-hidden group">
          {/* Ambient lighting line */}
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-3/4 h-24 bg-gradient-to-r from-cyan-500/20 via-purple-500/30 to-pink-500/20 blur-3xl pointer-events-none" />

          {/* Dismiss button */}
          <button
            onClick={() => setIsDismissed(true)}
            className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/10 transition-colors"
            title="Dismiss banner"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex flex-col lg:flex-row items-center justify-between gap-6">
            {/* Left Content */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
              {/* Capsule Icon / Mockup Badge */}
              <div className="relative shrink-0 flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-cyan-500 via-indigo-600 to-purple-600 p-[1px] shadow-neon-cyan animate-float">
                <div className="w-full h-full bg-[#080a12] rounded-[15px] flex items-center justify-center flex-col">
                  <Terminal className="w-6 h-6 text-cyan-400" />
                  <span className="text-[8px] font-mono text-cyan-300 mt-0.5">CAPSULE</span>
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    FEATURED HARDWARE & OS COMPANION
                  </span>
                  <span className="text-xs text-slate-400 font-mono">v2.4 Pre-release</span>
                </div>

                <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                  Microsauce: <span className="gradient-text-cyan-purple">The OS Desktop Floating Capsule</span>
                </h3>

                <p className="text-xs sm:text-sm text-slate-300 mt-1.5 max-w-xl leading-relaxed">
                  Summon AI micro-tools, real-time vector search, and local code generators anywhere on your desktop with a global keystroke. Native Rust runtime with zero lag.
                </p>

                {/* OS Badges */}
                <div className="flex items-center justify-center sm:justify-start gap-2 mt-3">
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-[10px] font-mono text-slate-300">
                    macOS Apple Silicon
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-[10px] font-mono text-slate-300">
                    Windows 11
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-[10px] font-mono text-slate-300">
                    Linux AppImage
                  </span>
                </div>
              </div>
            </div>

            {/* Right CTA */}
            <div className="shrink-0">
              <button
                onClick={() => setIsOpenModal(true)}
                className="flex items-center gap-2.5 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-purple-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-bold text-xs sm:text-sm shadow-neon-cyan transition-all transform hover:scale-105 active:scale-100"
              >
                <Sparkles className="w-4 h-4" />
                <span>Get Early Access</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Early Access Modal */}
      <EarlyAccessModal isOpen={isOpenModal} onClose={() => setIsOpenModal(false)} />
    </>
  );
}

