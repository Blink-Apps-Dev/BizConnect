"use client";

import React from "react";
import { motion } from "framer-motion";
import { Sparkles, ArrowRight, ShieldCheck, Clock, Users, Zap } from "lucide-react";

interface MarketplaceHeroProps {
  onOpenQuestionnaire: () => void;
  onBrowseProjects: () => void;
}

export const MarketplaceHero: React.FC<MarketplaceHeroProps> = ({
  onOpenQuestionnaire,
  onBrowseProjects,
}) => {
  return (
    <section className="relative overflow-hidden pt-12 pb-16 lg:pt-16 lg:pb-20">
      {/* Background ambient lighting */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[350px] bg-gradient-to-tr from-cyan-600/20 via-indigo-600/20 to-purple-600/10 blur-[130px] -z-10 pointer-events-none" />

      <div className="max-w-5xl mx-auto text-center px-4 sm:px-6">
        {/* Glowing Pill Badge */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-semibold mb-6 shadow-neon-cyan"
        >
          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
          <span>HUB 1: TALENT & ENGINEERING MARKETPLACE</span>
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
        </motion.div>

        {/* High-Impact Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white max-w-4xl mx-auto leading-[1.12]"
        >
          Commission Elite AI Engineers &{" "}
          <span className="gradient-text-cyan-purple">Autonomous Agents</span>
        </motion.h1>

        {/* Subtext */}
        <motion.p
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="mt-6 text-base sm:text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed"
        >
          Skip months of sourcing. Post your technical specification or let our dynamic AI questionnaire
          calibrate scope, match top 1% vetted developers, and secure deliverables in smart escrow.
        </motion.p>

        {/* Call to Actions */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4"
        >
          <button
            onClick={onOpenQuestionnaire}
            className="w-full sm:w-auto flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-purple-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-bold text-sm shadow-neon-cyan transition-all transform hover:-translate-y-0.5 active:translate-y-0"
          >
            <Sparkles className="w-4 h-4" />
            <span>Launch AI Scope Wizard</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            onClick={onBrowseProjects}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 font-semibold text-sm transition-colors"
          >
            <span>Browse 140+ Active Requests</span>
          </button>
        </motion.div>

        {/* Metrics Grid */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="mt-14 grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 max-w-4xl mx-auto"
        >
          <div className="p-4 rounded-2xl glass-panel text-left">
            <div className="flex items-center gap-2 text-cyan-400 mb-1">
              <Zap className="w-4 h-4" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Escrow Volume
              </span>
            </div>
            <p className="text-xl font-bold text-white tracking-tight">$1,420,000+</p>
            <p className="text-[11px] text-emerald-400 mt-0.5">100% Protected</p>
          </div>

          <div className="p-4 rounded-2xl glass-panel text-left">
            <div className="flex items-center gap-2 text-purple-400 mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Match Accuracy
              </span>
            </div>
            <p className="text-xl font-bold text-white tracking-tight">98.6%</p>
            <p className="text-[11px] text-purple-300 mt-0.5">Top Tier Talent</p>
          </div>

          <div className="p-4 rounded-2xl glass-panel text-left">
            <div className="flex items-center gap-2 text-emerald-400 mb-1">
              <Clock className="w-4 h-4" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                First Bid Time
              </span>
            </div>
            <p className="text-xl font-bold text-white tracking-tight">&lt; 14 Mins</p>
            <p className="text-[11px] text-emerald-400 mt-0.5">Real-time alerts</p>
          </div>

          <div className="p-4 rounded-2xl glass-panel text-left">
            <div className="flex items-center gap-2 text-amber-400 mb-1">
              <Users className="w-4 h-4" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Active Builders
              </span>
            </div>
            <p className="text-xl font-bold text-white tracking-tight">4,200+</p>
            <p className="text-[11px] text-amber-300 mt-0.5">Vetted Specialists</p>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

