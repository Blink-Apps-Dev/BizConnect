"use client";

import React, { useState } from "react";
import { ShowcaseApp } from "@/data/mockApps";
import { useToast } from "../ui/Toast";
import {
  Star,
  Play,
  UserPlus,
  Flame,
  Layers,
  ChevronUp,
  ExternalLink,
  Sparkles,
} from "lucide-react";

interface AppCardProps {
  app: ShowcaseApp;
  onLaunchDemo: (app: ShowcaseApp) => void;
  onHireCreator: (creatorName: string) => void;
}

export function AppCard({ app, onLaunchDemo, onHireCreator }: AppCardProps) {
  const { showToast } = useToast();
  const [upvotes, setUpvotes] = useState(app.upvotes);
  const [hasUpvoted, setHasUpvoted] = useState(false);

  const handleUpvote = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!hasUpvoted) {
      setUpvotes((prev) => prev + 1);
      setHasUpvoted(true);
      showToast("Upvoted Tool!", `Thanks for supporting ${app.name} by ${app.creator.name}.`, "success");
    } else {
      setUpvotes((prev) => prev - 1);
      setHasUpvoted(false);
    }
  };

  return (
    <div className="group relative rounded-2xl glass-panel p-5 sm:p-6 transition-all duration-300 hover:border-purple-500/40 hover:bg-[#121024]/85 hover:shadow-2xl flex flex-col justify-between">
      <div>
        {/* Top Banner Gradient & Upvote Bar */}
        <div
          className={`h-24 -mx-5 -mt-5 sm:-mx-6 sm:-mt-6 rounded-t-2xl bg-gradient-to-r ${app.bannerGradient} p-4 flex items-start justify-between relative overflow-hidden`}
        >
          {/* Ambient overlay grid */}
          <div className="absolute inset-0 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px] opacity-10 pointer-events-none" />

          {/* Category badge */}
          <span className="relative z-10 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-black/50 text-white border border-white/20 backdrop-blur-md">
            {app.category}
          </span>

          {/* Upvote Pill Button */}
          <button
            onClick={handleUpvote}
            className={`relative z-10 flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold transition-all ${
              hasUpvoted
                ? "bg-purple-500 text-white border border-purple-400 shadow-neon-purple"
                : "bg-black/60 text-slate-300 border border-white/20 hover:text-white hover:bg-black/80"
            }`}
          >
            <ChevronUp className={`w-3.5 h-3.5 ${hasUpvoted ? "scale-125" : ""}`} />
            <span>{upvotes}</span>
          </button>
        </div>

        {/* Creator Info Header */}
        <div className="flex items-center justify-between gap-3 mt-4 mb-3">
          <div className="flex items-center gap-2.5">
            <img
              src={app.creator.avatar}
              alt={app.creator.name}
              className="w-8 h-8 rounded-full object-cover border border-white/20"
            />
            <div>
              <p className="text-xs font-bold text-white leading-tight">
                {app.creator.name}
              </p>
              <p className="text-[10px] text-purple-400 font-mono">
                {app.creator.handle}
              </p>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-purple-500/10 text-purple-300 border border-purple-500/20">
            {app.creator.badge}
          </span>
        </div>

        {/* App Title & Tagline */}
        <h3 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors tracking-tight">
          {app.name}
        </h3>
        <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
          {app.tagline}
        </p>

        {/* Preview Stats Chips */}
        <div className="grid grid-cols-3 gap-2 my-4">
          {app.previewStats.map((stat, idx) => (
            <div key={idx} className="p-2 rounded-xl bg-black/40 border border-white/[0.06] text-center">
              <span className="text-[9px] font-mono uppercase text-slate-400 block truncate">
                {stat.label}
              </span>
              <span className="text-xs font-bold text-slate-200 font-mono">
                {stat.value}
              </span>
            </div>
          ))}
        </div>

        {/* Tech Stack Tags */}
        <div className="flex flex-wrap gap-1.5 mb-2">
          {app.tags.map((tag) => (
            <span
              key={tag}
              className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/[0.04] border border-white/[0.08] text-slate-400"
            >
              #{tag}
            </span>
          ))}
        </div>
      </div>

      {/* Card Footer Actions */}
      <div className="pt-4 border-t border-white/[0.08] mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
          <span className="text-xs font-bold text-white font-mono">{app.rating}</span>
          <span className="text-[10px] text-slate-400 font-mono">({app.reviewsCount})</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onHireCreator(app.creator.name)}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 text-xs font-semibold transition-colors"
            title={`Hire ${app.creator.name}`}
          >
            <UserPlus className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => onLaunchDemo(app)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white font-bold text-xs shadow-neon-purple transition-all transform group-hover:scale-105 active:scale-100"
          >
            <Play className="w-3 h-3 fill-white" />
            <span>Launch Demo</span>
          </button>
        </div>
      </div>
    </div>
  );
}

