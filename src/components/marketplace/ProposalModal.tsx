"use client";

import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { ProjectRequest } from "@/data/mockProjects";
import { useToast } from "../ui/Toast";
import { Send, DollarSign, Clock, Shield, Sparkles } from "lucide-react";

interface ProposalModalProps {
  project: ProjectRequest | null;
  isOpen: boolean;
  onClose: () => void;
}

export function ProposalModal({ project, isOpen, onClose }: ProposalModalProps) {
  const { showToast } = useToast();
  const [bidAmount, setBidAmount] = useState<number>(project ? project.budget.min : 5000);
  const [deliveryDays, setDeliveryDays] = useState<string>("14");
  const [proposalPitch, setProposalPitch] = useState<string>("");

  if (!project) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    showToast(
      "Proposal Submitted!",
      `Bid of $${bidAmount.toLocaleString()} USD placed for "${project.title}". The client will receive instant notification.`,
      "success"
    );
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Submit Milestone Proposal"
      subtitle={`Bidding on: ${project.title}`}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Project Summary Banner */}
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={project.client.avatar}
              alt={project.client.name}
              className="w-10 h-10 rounded-full object-cover border border-white/20"
            />
            <div>
              <p className="text-xs font-semibold text-white">{project.client.name}</p>
              <p className="text-[11px] text-slate-400">{project.client.company} • {project.client.spent} Spent</p>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-slate-400 uppercase font-mono">Client Budget</span>
            <p className="text-sm font-bold text-cyan-400 font-mono">
              ${project.budget.min.toLocaleString()} – ${project.budget.max.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Bid & Delivery Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Your Milestone Bid (USD)
            </label>
            <div className="relative">
              <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="number"
                min={100}
                value={bidAmount}
                onChange={(e) => setBidAmount(Number(e.target.value))}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl glass-input text-sm text-white font-mono"
                required
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Platform fee: 0% for verified builders</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Target Delivery Timeline (Days)
            </label>
            <div className="relative">
              <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="number"
                min={1}
                value={deliveryDays}
                onChange={(e) => setDeliveryDays(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl glass-input text-sm text-white font-mono"
                required
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Client target: {project.timeline}</p>
          </div>
        </div>

        {/* Pitch / Technical Breakdown */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            Technical Approach & Deliverables Breakdown
          </label>
          <textarea
            rows={4}
            value={proposalPitch}
            onChange={(e) => setProposalPitch(e.target.value)}
            placeholder="Outline your architectural solution, past relevant prototypes, and how you will guarantee sub-millisecond execution..."
            className="w-full p-3.5 rounded-xl glass-input text-xs sm:text-sm text-white placeholder:text-slate-500 resize-none"
            required
          />
        </div>

        {/* Escrow Guarantee */}
        <div className="p-3 rounded-xl bg-cyan-950/20 border border-cyan-500/20 flex items-center gap-2.5 text-xs text-cyan-300">
          <Shield className="w-4 h-4 text-cyan-400 shrink-0" />
          <span>Milestone funds locked in verified smart escrow prior to code commencement.</span>
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-bold text-xs shadow-neon-cyan transition-all"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Submit Milestone Bid</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

