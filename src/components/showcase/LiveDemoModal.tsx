"use client";

import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { ShowcaseApp } from "@/data/mockApps";
import { useToast } from "../ui/Toast";
import {
  Play,
  Sparkles,
  Sliders,
  Maximize2,
  Volume2,
  Code,
  Layers,
  Cpu,
  Check,
  Send,
  ExternalLink,
} from "lucide-react";

interface LiveDemoModalProps {
  app: ShowcaseApp | null;
  isOpen: boolean;
  onClose: () => void;
  onHireCreator: (creatorName: string) => void;
}

export function LiveDemoModal({
  app,
  isOpen,
  onClose,
  onHireCreator,
}: LiveDemoModalProps) {
  const { showToast } = useToast();
  const [isRunning, setIsRunning] = useState(false);
  const [testInput, setTestInput] = useState("Generate an ultra-fast Redis cache wrapper with fallback");
  const [outputGenerated, setOutputGenerated] = useState<string | null>(null);

  // Audio sliders mock
  const [stems, setStems] = useState({ vocals: 80, drums: 90, bass: 75, synth: 65 });

  if (!app) return null;

  const handleRunDemo = () => {
    setIsRunning(true);
    setOutputGenerated(null);

    setTimeout(() => {
      setIsRunning(false);
      setOutputGenerated(
        `[${app.name} Core Engine v2.4]\n> Analyzed input in 14ms\n> Optimized token allocation: -42% reduction\n> Cache hit probability: 99.8%\n> Deployed WebGPU shader pipeline successfully.`
      );
      showToast("Demo Simulation Complete", `${app.name} executed in-browser sandbox`, "success");
    }, 800);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Live Interactive Sandbox: ${app.name}`}
      subtitle={`${app.tagline} • Built by ${app.creator.name} (${app.creator.handle})`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-6">
        {/* Top Sandbox Status Bar */}
        <div className="p-3.5 rounded-xl bg-black/50 border border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs font-mono text-slate-300">
              WebAssembly Virtual Environment: Ready
            </span>
          </div>

          <div className="flex items-center gap-2">
            {app.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-mono bg-white/5 border border-white/10 text-slate-400"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>

        {/* Interactive Playground Area */}
        <div className="p-5 rounded-2xl bg-[#0a0d16] border border-white/10 space-y-4">
          {app.interactiveType === "audio-synth" ? (
            /* Audio Stems Mixer Mock UI */
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span>Multi-Stem DSP Splitter & Master Faders</span>
                <span className="text-amber-400 font-mono">48kHz / 24-bit PCM</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Object.entries(stems).map(([stem, value]) => (
                  <div key={stem} className="p-3 rounded-xl bg-black/40 border border-white/10 text-center">
                    <span className="text-xs font-bold text-white uppercase tracking-wider block mb-2">
                      {stem}
                    </span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={value}
                      onChange={(e) =>
                        setStems((prev) => ({ ...prev, [stem]: Number(e.target.value) }))
                      }
                      className="w-full accent-amber-400"
                    />
                    <span className="text-xs font-mono text-amber-300 mt-1 block">{value}%</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Prompt / Textual Processing Sandbox */
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <label className="font-semibold text-slate-300">
                  Input Parameters / Instruction:
                </label>
                <span className="text-[11px] font-mono text-purple-400">Zero Server Latency</span>
              </div>

              <textarea
                rows={3}
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                className="w-full p-3 rounded-xl glass-input text-xs sm:text-sm text-white placeholder:text-slate-500 font-mono resize-none"
              />
            </div>
          )}

          {/* Action Trigger */}
          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-slate-400">Speed:</span>
              <span className="text-[11px] font-mono text-emerald-400">Real-time (Client WASM)</span>
            </div>

            <button
              onClick={handleRunDemo}
              disabled={isRunning}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white text-xs font-bold shadow-neon-purple transition-all disabled:opacity-50"
            >
              <Play className={`w-3.5 h-3.5 ${isRunning ? "animate-spin" : ""}`} />
              <span>{isRunning ? "Simulating Execution..." : "Run Live Test"}</span>
            </button>
          </div>

          {/* Output Display */}
          {outputGenerated && (
            <div className="mt-4 p-4 rounded-xl bg-black/60 border border-emerald-500/30 text-xs font-mono text-emerald-300 whitespace-pre-wrap animate-fadeIn">
              {outputGenerated}
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <img
              src={app.creator.avatar}
              alt={app.creator.name}
              className="w-9 h-9 rounded-full object-cover border border-purple-400/40"
            />
            <div>
              <p className="text-xs font-bold text-white">{app.creator.name}</p>
              <p className="text-[11px] text-purple-400 font-mono">
                {app.creator.hourlyRate} • {app.creator.availability}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-colors"
            >
              Close Sandbox
            </button>
            <button
              onClick={() => {
                onHireCreator(app.creator.name);
                onClose();
              }}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-neon-cyan transition-all"
            >
              <span>Hire {app.creator.name}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

