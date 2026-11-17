"use client";

import React from "react";
import { motion } from "framer-motion";
import { Briefcase, Compass, Sparkles } from "lucide-react";

export type HubMode = "marketplace" | "showcase";

interface HubSwitcherProps {
  activeMode: HubMode;
  onChange: (mode: HubMode) => void;
}

export function HubSwitcher({ activeMode, onChange }: HubSwitcherProps) {
  return (
    <div className="relative flex items-center p-1.5 rounded-full bg-[#0d111d]/90 border border-white/10 backdrop-blur-xl shadow-inner">
      {/* Marketplace Hub Button */}
      <button
        onClick={() => onChange("marketplace")}
        className={`relative z-10 flex items-center gap-2.5 px-4 sm:px-6 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors duration-300 ${
          activeMode === "marketplace"
            ? "text-white"
            : "text-slate-400 hover:text-slate-200"
        }`}
      >
        <Briefcase
          className={`w-4 h-4 transition-transform duration-300 ${
            activeMode === "marketplace" ? "text-cyan-400 scale-110" : "text-slate-400"
          }`}
        />
        <span>Services & Hiring</span>
        <span
          className={`hidden md:inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-mono font-medium ${
            activeMode === "marketplace"
              ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
              : "bg-white/5 text-slate-400"
          }`}
        >
          140+
        </span>
      </button>

      {/* Showcase Hub Button */}
      <button
        onClick={() => onChange("showcase")}
        className={`relative z-10 flex items-center gap-2.5 px-4 sm:px-6 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors duration-300 ${
          activeMode === "showcase"
            ? "text-white"
            : "text-slate-400 hover:text-slate-200"
        }`}
      >
        <Sparkles
          className={`w-4 h-4 transition-transform duration-300 ${
            activeMode === "showcase" ? "text-purple-400 scale-110" : "text-slate-400"
          }`}
        />
        <span>Apps & Tools</span>
        <span
          className={`hidden md:inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-mono font-medium ${
            activeMode === "showcase"
              ? "bg-purple-500/20 text-purple-300 border border-purple-500/30"
              : "bg-white/5 text-slate-400"
          }`}
        >
          LIVE
        </span>
      </button>

      {/* Animated Sliding Highlight Pill */}
      {activeMode === "marketplace" ? (
        <motion.div
          layoutId="hub-indicator"
          className="absolute inset-y-1.5 left-1.5 w-[calc(50%-6px)] rounded-full bg-gradient-to-r from-cyan-600/30 via-indigo-600/30 to-purple-600/20 border border-cyan-400/40 shadow-neon-cyan"
          transition={{ type: "spring", stiffness: 450, damping: 35 }}
        />
      ) : (
        <motion.div
          layoutId="hub-indicator"
          className="absolute inset-y-1.5 right-1.5 w-[calc(50%-6px)] rounded-full bg-gradient-to-r from-purple-600/30 via-pink-600/30 to-indigo-600/20 border border-purple-400/40 shadow-neon-purple"
          transition={{ type: "spring", stiffness: 450, damping: 35 }}
        />
      )}
    </div>
  );
}

