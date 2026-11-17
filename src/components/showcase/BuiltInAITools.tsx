"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useToast } from "../ui/Toast";
import {
  Hash,
  MessageSquare,
  Sparkles,
  Copy,
  Check,
  TrendingUp,
  Share2,
  Wand2,
  Send,
  Zap,
} from "lucide-react";

export function BuiltInAITools() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<"hashtags" | "captions">("hashtags");

  // Tool 1: Hashtags State
  const [nicheKeyword, setNicheKeyword] = useState("AI Autonomous Agents Nextjs");
  const [tone, setTone] = useState("Viral");
  const [isGeneratingTags, setIsGeneratingTags] = useState(false);
  const [generatedTags, setGeneratedTags] = useState<string[]>([
    "#AIAgents",
    "#AutonomousSystems",
    "#Nextjs15",
    "#WebDev3",
    "#DevTools",
    "#BuildInPublic",
    "#SaaSFounder",
    "#TailwindCSS",
    "#GenerativeAI",
    "#TechInnovations",
  ]);

  // Tool 2: Captions State
  const [pitchInput, setPitchInput] = useState(
    "We built a dual-hub marketplace connecting verified AI developers with smart escrow contracts."
  );
  const [platform, setPlatform] = useState<"Twitter" | "LinkedIn" | "ProductHunt">("Twitter");
  const [isGeneratingCaptions, setIsGeneratingCaptions] = useState(false);
  const [generatedHooks, setGeneratedHooks] = useState<
    { title: string; hook: string; engagement: string }[]
  >([
    {
      title: "Contrarian Problem Hook",
      hook: "Most software contracts fail because of misaligned scope. Here is how we engineered an autonomous AI matching wizard that calibrates deliverable budgets in 60 seconds with zero guesswork:",
      engagement: "Top 2% Viral Potential",
    },
    {
      title: "Metric Breakthrough Hook",
      hook: "14-minute average first bid. $1.4M in protected milestone escrow. The traditional freelance model is dead — meet the dual-hub ecosystem built for top 1% engineers:",
      engagement: "High Retweet Probability",
    },
    {
      title: "Product Launch Hook",
      hook: "🚀 Dropping SYNAPSE: One platform, two superpowers.\n\nHub 1: Commission verified AI practitioners.\nHub 2: Test community micro-tools live in your browser.\n\nZero setup required. Try the sandbox now:",
      engagement: "Optimal Conversion",
    },
  ]);

  // Action handlers
  const handleGenerateTags = (e: React.FormEvent) => {
    e.preventDefault();
    setIsGeneratingTags(true);
    setTimeout(() => {
      setIsGeneratingTags(false);
      const randomPrefix = nicheKeyword.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8);
      setGeneratedTags([
        `#${randomPrefix || "AI"}Matrix`,
        "#AutonomousAgent",
        "#FullStackAI",
        "#SubMillisecond",
        "#WebGPU",
        "#NeuralBuilder",
        "#IndieHacker",
        "#NextjsEngineering",
        "#EscrowSecurity",
        "#OpenSourceAI",
      ]);
      showToast("Hashtags Synthesized", "Generated 10 high-ranking SEO tags", "success");
    }, 600);
  };

  const handleCopyTag = (tag: string) => {
    navigator.clipboard.writeText(tag);
    showToast("Tag Copied", `${tag} copied to clipboard`, "info");
  };

  const handleCopyAllTags = () => {
    navigator.clipboard.writeText(generatedTags.join(" "));
    showToast("All Tags Copied", "Entire hashtag cluster copied to clipboard", "success");
  };

  const handleGenerateCaptions = (e: React.FormEvent) => {
    e.preventDefault();
    setIsGeneratingCaptions(true);
    setTimeout(() => {
      setIsGeneratingCaptions(false);
      setGeneratedHooks([
        {
          title: `Optimized for ${platform}: Direct Punch`,
          hook: `We solved the biggest friction in engineering commissions: ${pitchInput.slice(0, 70)}... Here is the live demo in your browser:`,
          engagement: "94.8% Click-Through Score",
        },
        {
          title: `Story-Driven Arc (${platform})`,
          hook: `6 months ago, hiring an autonomous agent specialist took weeks of vetting. Today, our dynamic wizard scopes requirements and initiates verified smart escrow in minutes:`,
          engagement: "High Engagement Depth",
        },
        {
          title: `Action-Oriented CTA`,
          hook: `Looking for top 1% builders? Or want to test live in-browser micro-tools before commissioning? Check out the Synapse Dual-Hub platform live:`,
          engagement: "Peak Conversion Rate",
        },
      ]);
      showToast("Viral Hooks Generated", `Calibrated 3 variations for ${platform}`, "success");
    }, 700);
  };

  const handleCopyHook = (hook: string) => {
    navigator.clipboard.writeText(hook);
    showToast("Hook Copied", "Text copied ready for publication", "success");
  };

  return (
    <section id="builtin-tools" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="rounded-3xl glass-panel-glow p-6 sm:p-10 relative overflow-hidden">
        {/* Background glow */}
        <div className="absolute top-0 left-1/3 w-96 h-96 bg-purple-600/10 blur-[100px] -z-10 pointer-events-none" />

        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-xs font-semibold mb-3">
            <Wand2 className="w-3.5 h-3.5 text-purple-400" />
            <span>BUILT-IN COMMUNITY MICRO-TOOLS</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Instant AI Growth & Content Synthesizers
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-2">
            Try these native utilities built directly into the Synapse platform with zero external API keys needed.
          </p>

          {/* Tool Tab Switcher */}
          <div className="inline-flex p-1 rounded-2xl bg-black/50 border border-white/10 mt-6 backdrop-blur-md">
            <button
              onClick={() => setActiveTab("hashtags")}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                activeTab === "hashtags"
                  ? "bg-purple-600 text-white shadow-neon-purple"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Hash className="w-4 h-4" />
              <span>Niche & Hashtag Generator</span>
            </button>

            <button
              onClick={() => setActiveTab("captions")}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                activeTab === "captions"
                  ? "bg-purple-600 text-white shadow-neon-purple"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span>Instant AI Captioning & Hooks</span>
            </button>
          </div>
        </div>

        {/* Tool 1: Niche & Hashtags */}
        {activeTab === "hashtags" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Inputs */}
            <form onSubmit={handleGenerateTags} className="lg:col-span-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Core Topic, Product Niche, or Keywords
                </label>
                <input
                  type="text"
                  value={nicheKeyword}
                  onChange={(e) => setNicheKeyword(e.target.value)}
                  placeholder="e.g. AI SaaS, Smart Escrow, Three.js 3D..."
                  className="w-full px-4 py-3 rounded-xl glass-input text-xs sm:text-sm text-white font-medium placeholder:text-slate-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Target Tone Calibration
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {["Viral", "Technical", "Minimal"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTone(t)}
                      className={`py-2 rounded-xl text-xs font-semibold border transition-all ${
                        tone === t
                          ? "bg-purple-500/20 text-purple-300 border-purple-400 shadow-neon-purple"
                          : "bg-white/[0.02] text-slate-400 border-white/10 hover:text-white"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={isGeneratingTags}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white text-xs sm:text-sm font-bold shadow-neon-purple transition-all"
              >
                <Sparkles className={`w-4 h-4 ${isGeneratingTags ? "animate-spin" : ""}`} />
                <span>{isGeneratingTags ? "Generating Hashtags..." : "Generate Hashtag Matrix"}</span>
              </button>
            </form>

            {/* Right Output Cloud */}
            <div className="lg:col-span-7 p-6 rounded-2xl bg-black/40 border border-white/10 flex flex-col justify-between min-h-[260px]">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white uppercase tracking-wider">
                      Generated Hashtag Cluster
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      SEO Score 96/100
                    </span>
                  </div>

                  <button
                    onClick={handleCopyAllTags}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-purple-300 font-semibold transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy All</span>
                  </button>
                </div>

                {/* Cloud Pills */}
                <div className="flex flex-wrap gap-2">
                  {generatedTags.map((tag) => (
                    <button
                      key={tag}
                      onClick={() => handleCopyTag(tag)}
                      className="group flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-purple-500/20 border border-white/10 hover:border-purple-400/40 text-xs font-mono text-slate-300 hover:text-purple-300 transition-all"
                      title="Click to copy single tag"
                    >
                      <span>{tag}</span>
                      <Copy className="w-3 h-3 text-slate-500 group-hover:text-purple-300" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400">
                <span>Click any hashtag to copy individually</span>
                <span className="text-purple-400 font-mono">10 Tags • 0 API Fees</span>
              </div>
            </div>
          </div>
        )}

        {/* Tool 2: Instant Captioning & Hooks */}
        {activeTab === "captions" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Inputs */}
            <form onSubmit={handleGenerateCaptions} className="lg:col-span-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Describe Your Launch, Feature, or Value Proposition
                </label>
                <textarea
                  rows={4}
                  value={pitchInput}
                  onChange={(e) => setPitchInput(e.target.value)}
                  placeholder="Explain what your app solves and who it is built for..."
                  className="w-full p-3 rounded-xl glass-input text-xs sm:text-sm text-white placeholder:text-slate-500 resize-none font-medium"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Distribution Channel
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["Twitter", "LinkedIn", "ProductHunt"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPlatform(p)}
                      className={`py-2 rounded-xl text-xs font-semibold border transition-all ${
                        platform === p
                          ? "bg-purple-500/20 text-purple-300 border-purple-400 shadow-neon-purple"
                          : "bg-white/[0.02] text-slate-400 border-white/10 hover:text-white"
                      }`}
                    >
                      {p === "Twitter" ? "X / Twitter" : p === "ProductHunt" ? "Product Hunt" : p}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={isGeneratingCaptions}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white text-xs sm:text-sm font-bold shadow-neon-purple transition-all"
              >
                <Sparkles className={`w-4 h-4 ${isGeneratingCaptions ? "animate-spin" : ""}`} />
                <span>{isGeneratingCaptions ? "Synthesizing Copy..." : "Synthesize Viral Hooks"}</span>
              </button>
            </form>

            {/* Right Output Variations */}
            <div className="lg:col-span-7 space-y-3">
              {generatedHooks.map((item, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-2xl bg-black/40 border border-white/10 hover:border-purple-500/30 transition-all flex flex-col justify-between group"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-purple-400 font-mono">
                      {item.title}
                    </span>
                    <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      {item.engagement}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {item.hook}
                  </p>

                  <div className="mt-3 pt-3 border-t border-white/[0.06] flex items-center justify-end">
                    <button
                      onClick={() => handleCopyHook(item.hook)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 hover:text-white transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Hook</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

