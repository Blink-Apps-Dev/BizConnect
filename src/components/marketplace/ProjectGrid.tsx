"use client";

import React, { useState, useMemo } from "react";
import { ProjectRequest, MOCK_PROJECTS } from "@/data/mockProjects";
import { ProjectCard } from "./ProjectCard";
import { ProposalModal } from "./ProposalModal";
import { Filter, Layers, SlidersHorizontal, Sparkles } from "lucide-react";

interface ProjectGridProps {
  searchQuery: string;
}

const CATEGORIES = [
  "All Categories",
  "AI Agents",
  "Full-Stack SaaS",
  "Automation",
  "Design Systems",
  "Mobile & 3D",
];

export function ProjectGrid({ searchQuery }: ProjectGridProps) {
  const [selectedCategory, setSelectedCategory] = useState("All Categories");
  const [sortBy, setSortBy] = useState<"newest" | "budget" | "bids">("newest");
  const [selectedProjectForBid, setSelectedProjectForBid] = useState<ProjectRequest | null>(null);

  const filteredProjects = useMemo(() => {
    return MOCK_PROJECTS.filter((p) => {
      const matchesCategory =
        selectedCategory === "All Categories" || p.category === selectedCategory;

      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q)) ||
        p.client.name.toLowerCase().includes(q) ||
        p.client.company.toLowerCase().includes(q);

      return matchesCategory && matchesSearch;
    }).sort((a, b) => {
      if (sortBy === "budget") {
        return b.budget.max - a.budget.max;
      }
      if (sortBy === "bids") {
        return b.bidsCount - a.bidsCount;
      }
      return 0; // Default order
    });
  }, [selectedCategory, searchQuery, sortBy]);

  return (
    <section id="browse-requests" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Section Header & Filter Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Live Commission Requests
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              {filteredProjects.length} Active
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Browse verified client requests with deposited milestone escrows.
          </p>
        </div>

        {/* Sort & Quick Controls */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400 font-medium hidden sm:inline">Sort By:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-3 py-2 rounded-xl glass-input text-xs font-semibold text-slate-200 focus:outline-none"
          >
            <option value="newest" className="bg-[#090b12] text-white">
              Recently Posted
            </option>
            <option value="budget" className="bg-[#090b12] text-white">
              Highest Budget
            </option>
            <option value="bids" className="bg-[#090b12] text-white">
              Most Active Bids
            </option>
          </select>
        </div>
      </div>

      {/* Category Pills Bar */}
      <div className="flex items-center gap-2 overflow-x-auto py-4 scrollbar-none">
        {CATEGORIES.map((cat) => {
          const isActive = selectedCategory === cat;
          return (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-200 ${
                isActive
                  ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-neon-cyan"
                  : "bg-white/[0.03] text-slate-400 border border-white/[0.06] hover:text-white hover:bg-white/[0.07]"
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Cards Grid */}
      {filteredProjects.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-4">
          {filteredProjects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onApply={(proj) => setSelectedProjectForBid(proj)}
            />
          ))}
        </div>
      ) : (
        <div className="py-20 text-center rounded-3xl glass-panel my-6 p-8">
          <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto text-slate-400 mb-4">
            <Layers className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-white">No requests match your criteria</h3>
          <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
            Try adjusting your search query or reset the category filter to explore all available commissions.
          </p>
          <button
            onClick={() => {
              setSelectedCategory("All Categories");
            }}
            className="mt-4 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white font-semibold transition-colors"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* Bid Modal */}
      <ProposalModal
        project={selectedProjectForBid}
        isOpen={!!selectedProjectForBid}
        onClose={() => setSelectedProjectForBid(null)}
      />
    </section>
  );
}

