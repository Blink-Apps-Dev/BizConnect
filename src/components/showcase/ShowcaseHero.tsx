"use client";

import React from "react";
import { motion } from "framer-motion";
import { Sparkles, ArrowRight, Star, TrendingUp, Layers, Rocket } from "lucide-react";

interface ShowcaseHeroProps {
  onScrollToTools: () => void;
  onSubmitApp: () => void;
}

export function ShowcaseHero({ onScrollToTools, onSubmitApp }: ShowcaseHeroProps) {
  return (
    <section className="relative overflow-hidden pt-12 pb-16 lg:pt-16 lg:pb-20">
      {/* Background ambient neon lighting */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[350px] bg-gradient-to-tr from-purple-600/20 via-pink-600/20 to-indigo-600/15 blur-[140px] -z-10 pointer-events-none" />

      <div className="max-w-5xl mx-auto text-center px-4 sm:px-6">
        {/* Glowing Pill Badge */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-xs font-semibold mb-6 shadow-neon-purple"
        >
          <Sparkles className="w-3.5 h-3.5 text-purple-400" />
          <span>HUB 2: SHOWCASE & DISCOVERY LAB</span>
          <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-ping" />
        </motion.div>

        {/* High-Impact Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white max-w-4xl mx-auto leading-[1.12]"
        >
          Explore Cutting-Edge Community{" "}
          <span className="bg-gradient-to-r from-purple-400 via-pink-400 to-amber-300 bg-clip-text text-transparent">
            Apps & Micro-Tools
          </span>
        </motion.h1>

        {/* Subtext */}
        <motion.p
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="mt-6 text-base sm:text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed"
        >
          Discover next-generation AI instruments, interactive WebGPU playgrounds, and developer
          utilities built by autonomous engineers. Test live in-browser demos or hire the creators directly.
        </motion.p>

        {/* Call to Actions */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4"
        >
          <button
            onClick={onScrollToTools}
            className="w-full sm:w-auto flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-gradient-to-r from-purple-600 via-pink-600 to-indigo-600 hover:from-purple-500 hover:to-pink-500 text-white font-bold text-sm shadow-neon-purple transition-all transform hover:-translate-y-0.5 active:translate-y-0"
          >
            <Rocket className="w-4 h-4" />
            <span>Launch Built-In AI Playground</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            onClick={onSubmitApp}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 font-semibold text-sm transition-colors"
          >
            <span>Submit Your Micro-App</span>
          </button>
        </motion.div>

        {/* Community Highlights Bar */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="mt-14 grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 max-w-4xl mx-auto"
        >
          <div className="p-4 rounded-2xl glass-panel text-left">
            <div className="flex items-center gap-2 text-purple-400 mb-1">
              <Sparkles className="w-4 h-4" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Curated Tools
              </span>
            </div>
            <p className="text-xl font-bold text-white tracking-tight">48+ Active</p>
            <p className="text-[11px] text-purple-300 mt-0.5">Updated Daily</p>
          </div>

          <div className="p-4 rounded-2xl glass-panel text-left">
            <div className="flex items-center gap-2 text-pink-400 mb-1">
              <TrendingUp className="w-4 h-4" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Monthly Runs
              </span>
            </div>
            <p className="text-xl font-bold text-white tracking-tight">180,000+</p>
            <p className="text-[11px] text-pink-300 mt-0.5">In-Browser Executions</p>
          </div>

          <div className="p-4 rounded-2xl glass-panel text-left">
            <div className="flex items-center gap-2 text-amber-400 mb-1">
              <Star className="w-4 h-4" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Avg. Rating
              </span>
            </div>
            <p className="text-xl font-bold text-white tracking-tight">4.94 / 5.0</p>
            <p className="text-[11px] text-amber-300 mt-0.5">Community Verified</p>
          </div>

          <div className="p-4 rounded-2xl glass-panel text-left">
            <div className="flex items-center gap-2 text-cyan-400 mb-1">
              <Layers className="w-4 h-4" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Open Stacks
              </span>
            </div>
            <p className="text-xl font-bold text-white tracking-tight">100% Free</p>
            <p className="text-[11px] text-cyan-300 mt-0.5">Instant Demos</p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

