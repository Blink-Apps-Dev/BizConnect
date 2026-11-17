"use client";

import React from "react";
import { ProjectRequest } from "@/data/mockProjects";
import { Clock, ShieldCheck, Tag, ArrowUpRight, Flame, Users, DollarSign } from "lucide-react";

interface ProjectCardProps {
  project: ProjectRequest;
  onApply: (project: ProjectRequest) => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({ project, onApply }) => {
  return (
    <div className="group relative rounded-2xl glass-panel p-5 sm:p-6 transition-all duration-300 hover:border-cyan-500/40 hover:bg-[#101424]/85 hover:shadow-2xl flex flex-col justify-between">
      {/* Top Client Bar */}
      <div>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <img
              src={project.client.avatar}
              alt={project.client.name}
              className="w-10 h-10 rounded-full object-cover border border-white/15"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-white tracking-wide">
                  {project.client.name}
                </span>
                {project.client.verified && (
                  <span title="Verified Client">
                    <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                {project.client.company} •{" "}
                <span className="text-emerald-400 font-mono">{project.client.spent} spent</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {project.urgency === "Urgent" && (
              <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                <Flame className="w-3 h-3 text-rose-400" />
                URGENT
              </span>
            )}
            {project.featured && (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
                FEATURED
              </span>
            )}
          </div>
        </div>

        {/* Title */}
        <h3 className="text-base sm:text-lg font-bold text-white group-hover:text-cyan-300 transition-colors line-clamp-2 leading-snug">
          {project.title}
        </h3>

        {/* Description */}
        <p className="text-xs text-slate-400 mt-2.5 line-clamp-3 leading-relaxed">
          {project.description}
        </p>

        {/* Tags */}
        <div className="flex flex-wrap gap-1.5 my-4">
          {project.tags.map((tag) => (
            <span
              key={tag}
              className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium bg-white/[0.04] border border-white/[0.08] text-slate-300"
            >
              #{tag}
            </span>
          ))}
        </div>
      </div>

      {/* Card Footer */}
      <div className="pt-4 border-t border-white/[0.08] mt-2 flex items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
            Budget Estimate
          </span>
          <p className="text-sm sm:text-base font-extrabold text-cyan-400 font-mono">
            ${project.budget.min.toLocaleString()} – ${project.budget.max.toLocaleString()}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:block text-right">
            <span className="text-[10px] font-mono text-slate-400 block">
              {project.bidsCount} Bids
            </span>
            <span className="text-[11px] text-slate-300 font-medium">
              {project.timeline}
            </span>
          </div>

          <button
            onClick={() => onApply(project)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-bold text-xs shadow-neon-cyan transition-all transform group-hover:scale-105 active:scale-100"
          >
            <span>Apply / Bid</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
