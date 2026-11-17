"use client";

import React, { useState, useMemo } from "react";
import { ShowcaseApp, MOCK_APPS } from "@/data/mockApps";
import { AppCard } from "./AppCard";
import { LiveDemoModal } from "./LiveDemoModal";
import { Sparkles, Layers } from "lucide-react";

interface ShowcaseGridProps {
  searchQuery: string;
  onHireCreator: (creatorName: string) => void;
}

const CATEGORIES = [
  "All Categories",
  "Creative AI",
  "Dev Tools",
  "Productivity",
  "Design & UI",
];

export function ShowcaseGrid({ searchQuery, onHireCreator }: ShowcaseGridProps) {
  const [selectedCategory, setSelectedCategory] = useState("All Categories");
  const [sortBy, setSortBy] = useState<"upvotes" | "rating" | "reviews">("upvotes");
  const [activeDemoApp, setActiveDemoApp] = useState<ShowcaseApp | null>(null);

  const filteredApps = useMemo(() => {
    return MOCK_APPS.filter((app) => {
      const matchesCategory =
        selectedCategory === "All Categories" || app.category === selectedCategory;

      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        app.name.toLowerCase().includes(q) ||
        app.tagline.toLowerCase().includes(q) ||
        app.description.toLowerCase().includes(q) ||
        app.tags.some((t) => t.toLowerCase().includes(q)) ||
        app.creator.name.toLowerCase().includes(q) ||
        app.creator.handle.toLowerCase().includes(q);

      return matchesCategory && matchesSearch;
    }).sort((a, b) => {
      if (sortBy === "upvotes") return b.upvotes - a.upvotes;
      if (sortBy === "rating") return b.rating - a.rating;
      if (sortBy === "reviews") return b.reviewsCount - a.reviewsCount;
      return 0;
    });
  }, [selectedCategory, searchQuery, sortBy]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Section Header & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Community AI Tools & Micro-Apps
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-purple-500/10 text-purple-400 border border-purple-500/20">
              {filteredApps.length} Deployed
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Test live sandboxes directly in browser with zero download or installation required.
          </p>
        </div>

        {/* Sort select */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400 font-medium hidden sm:inline">Sort By:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-3 py-2 rounded-xl glass-input text-xs font-semibold text-slate-200 focus:outline-none"
          >
            <option value="upvotes" className="bg-[#090b12] text-white">
              Most Upvoted
            </option>
            <option value="rating" className="bg-[#090b12] text-white">
              Highest Community Rating
            </option>
            <option value="reviews" className="bg-[#090b12] text-white">
              Most Reviews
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
                  ? "bg-purple-500/20 text-purple-300 border border-purple-400/40 shadow-neon-purple"
                  : "bg-white/[0.03] text-slate-400 border border-white/[0.06] hover:text-white hover:bg-white/[0.07]"
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Grid */}
      {filteredApps.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-4">
          {filteredApps.map((app) => (
            <AppCard
              key={app.id}
              app={app}
              onLaunchDemo={(selected) => setActiveDemoApp(selected)}
              onHireCreator={onHireCreator}
            />
          ))}
        </div>
      ) : (
        <div className="py-20 text-center rounded-3xl glass-panel my-6 p-8">
          <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto text-slate-400 mb-4">
            <Layers className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-white">No tools match your filter</h3>
          <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
            Try resetting your search query or choosing "All Categories" to see everything in the showcase.
          </p>
          <button
            onClick={() => setSelectedCategory("All Categories")}
            className="mt-4 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white font-semibold transition-colors"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* Live Demo Modal */}
      <LiveDemoModal
        app={activeDemoApp}
        isOpen={!!activeDemoApp}
        onClose={() => setActiveDemoApp(null)}
        onHireCreator={onHireCreator}
      />
    </section>
  );
}

