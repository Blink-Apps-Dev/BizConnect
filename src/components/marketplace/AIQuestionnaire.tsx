"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { QUESTIONNAIRE_STEPS } from "@/data/mockQuestions";
import { useToast } from "../ui/Toast";
import {
  Sparkles,
  Check,
  ArrowRight,
  RotateCcw,
  Bot,
  Zap,
  ShieldCheck,
  UserCheck,
  Send,
} from "lucide-react";

export function AIQuestionnaire() {
  const { showToast } = useToast();
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  const currentStep = QUESTIONNAIRE_STEPS[currentStepIndex];

  const handleSelectOption = (optionId: string) => {
    setSelectedAnswers((prev) => ({ ...prev, [currentStepIndex]: optionId }));

    if (currentStepIndex < QUESTIONNAIRE_STEPS.length - 1) {
      setIsSynthesizing(true);
      setTimeout(() => {
        setIsSynthesizing(false);
        setCurrentStepIndex((prev) => prev + 1);
      }, 500);
    } else {
      // Final synthesis
      setIsSynthesizing(true);
      setTimeout(() => {
        setIsSynthesizing(false);
        setIsCompleted(true);
      }, 900);
    }
  };

  const handleReset = () => {
    setSelectedAnswers({});
    setCurrentStepIndex(0);
    setIsCompleted(false);
    setIsSynthesizing(false);
  };

  const handlePublishRequest = () => {
    showToast(
      "Service Request Published",
      "Broadcasted to 4,200+ verified builders. First bids expected within 15 minutes!",
      "success"
    );
  };

  return (
    <div className="w-full max-w-4xl mx-auto my-10 p-6 sm:p-8 rounded-3xl glass-panel-glow relative overflow-hidden">
      {/* Decorative corner glow */}
      <div className="absolute top-0 right-0 w-80 h-80 bg-cyan-500/10 blur-3xl -z-10 pointer-events-none" />

      {/* Widget Header */}
      <div className="flex items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-white tracking-tight">
                AI Dynamic Scoping & Matchmaker
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                LIVE WIZARD
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Interactive questionnaire generating tailored follow-ups and instant budget calibration
            </p>
          </div>
        </div>

        <button
          onClick={handleReset}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-400 hover:text-white transition-colors"
          title="Reset Wizard"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Reset</span>
        </button>
      </div>

      {/* Progress Track */}
      {!isCompleted && (
        <div className="my-6">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2 font-mono">
            <span>Question {currentStepIndex + 1} of {QUESTIONNAIRE_STEPS.length}</span>
            <span>{Math.round(((currentStepIndex + 1) / QUESTIONNAIRE_STEPS.length) * 100)}% Calibrated</span>
          </div>
          <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-cyan-400 to-purple-500"
              initial={{ width: "0%" }}
              animate={{
                width: `${((currentStepIndex + 1) / QUESTIONNAIRE_STEPS.length) * 100}%`,
              }}
              transition={{ duration: 0.3 }}
            />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="min-h-[280px] flex flex-col justify-center">
        <AnimatePresence mode="wait">
          {isSynthesizing ? (
            <motion.div
              key="synthesizing"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="py-12 flex flex-col items-center justify-center text-center space-y-4"
            >
              <div className="relative flex items-center justify-center">
                <div className="w-14 h-14 rounded-2xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center animate-spin">
                  <Sparkles className="w-6 h-6 text-cyan-400" />
                </div>
                <div className="absolute inset-0 rounded-2xl border border-cyan-400/50 animate-ping" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Neural Matcher Calibrating...</p>
                <p className="text-xs text-slate-400 mt-1">
                  Synthesizing requirements against 4,200+ verified talent profiles
                </p>
              </div>
            </motion.div>
          ) : !isCompleted ? (
            <motion.div
              key={currentStepIndex}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.25 }}
              className="space-y-6"
            >
              <div>
                <h4 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  {currentStep.question}
                </h4>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  {currentStep.subtext}
                </p>
              </div>

              {/* Options Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {currentStep.options.map((option) => {
                  const isSelected = selectedAnswers[currentStepIndex] === option.id;
                  return (
                    <button
                      key={option.id}
                      onClick={() => handleSelectOption(option.id)}
                      className={`text-left p-4 rounded-2xl border transition-all duration-200 flex flex-col justify-between group ${
                        isSelected
                          ? "bg-cyan-500/15 border-cyan-400 shadow-neon-cyan"
                          : "bg-white/[0.03] border-white/10 hover:border-white/20 hover:bg-white/[0.06]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <span className="font-semibold text-sm text-white group-hover:text-cyan-300 transition-colors">
                          {option.label}
                        </span>
                        {option.badge && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-white/10 text-slate-300">
                            {option.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {option.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="completed"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3 }}
              className="space-y-6"
            >
              {/* Top Banner */}
              <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-slate-900 to-indigo-950/40 border border-emerald-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
                    <Check className="w-5 h-5" />
                  </div>
                  <div>
                    <h5 className="text-base font-bold text-white">
                      Scope Blueprint & Match Calibrated!
                    </h5>
                    <p className="text-xs text-slate-400">
                      Based on your choices, we recommend a fixed-scope milestone delivery.
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] font-mono text-slate-400 uppercase">
                    AI Suggested Budget
                  </span>
                  <p className="text-xl font-extrabold text-emerald-400 font-mono">
                    $5,200 – $7,800 USD
                  </p>
                </div>
              </div>

              {/* Matched Builders Preview */}
              <div>
                <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-3">
                  Top Recommended Verified Practitioners (Instant Match):
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex items-center gap-3">
                    <img
                      src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80"
                      alt="Builder"
                      className="w-10 h-10 rounded-full object-cover border border-cyan-400/40"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">Elena Rostova</p>
                      <p className="text-[11px] text-cyan-400 font-mono">99.4% Match</p>
                      <p className="text-[10px] text-slate-400">AI Agents Specialist</p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex items-center gap-3">
                    <img
                      src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&auto=format&fit=crop&q=80"
                      alt="Builder"
                      className="w-10 h-10 rounded-full object-cover border border-indigo-400/40"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">Marcus Vance</p>
                      <p className="text-[11px] text-indigo-400 font-mono">98.1% Match</p>
                      <p className="text-[10px] text-slate-400">Next.js / Vector DBs</p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex items-center gap-3">
                    <img
                      src="https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=100&auto=format&fit=crop&q=80"
                      alt="Builder"
                      className="w-10 h-10 rounded-full object-cover border border-purple-400/40"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">Tariq Mansoor</p>
                      <p className="text-[11px] text-purple-400 font-mono">97.5% Match</p>
                      <p className="text-[10px] text-slate-400">Rust & Real-time DSP</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                <button
                  onClick={handleReset}
                  className="w-full sm:w-auto text-xs text-slate-400 hover:text-white py-2 transition-colors"
                >
                  ← Modify Parameters
                </button>

                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <button
                    onClick={handlePublishRequest}
                    className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-bold text-xs shadow-neon-cyan transition-all"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Publish Request to Marketplace</span>
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

