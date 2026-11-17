"use client";

import { useState, useRef, useEffect } from "react";
import {
  Send,
  Sparkles,
  Lock,
  Paperclip,
  Mic,
  Copy,
  Check,
  Video,
  FileText,
  Layers,
  ChevronDown,
} from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";
import { aiQuotaNotice, canUseFeature, type Tier } from "@/lib/billing/plans";
import { useWorkspace } from "@/lib/workspace/store";
import { Avatar, Button, Card } from "@/components/ui";

/* ------------------------------------------------------------------ */
/* Models                                                              */
/* ------------------------------------------------------------------ */

const MODELS = [
  { id: "standard", name: "BizConnect Standard", free: true },
  { id: "glm4", name: "GLM-4 NextBond", free: false },
  { id: "qwen", name: "Qwen-2.5", free: false },
  { id: "deepseek", name: "DeepSeek-V3", free: false },
  { id: "gpt4o", name: "GPT-4o Mini", free: false },
];

/* ------------------------------------------------------------------ */
/* Bot response logic                                                  */
/* ------------------------------------------------------------------ */

function getAIReply(msg: string, tier: Tier): string {
  const l = msg.toLowerCase();

  /* Premium: sub-agent demo */
  if (canUseFeature(tier, "subAgents") && /\b(sub.?agent|auto|background|offline)\b/.test(l)) {
    return "🤖 **Sub-agent plan preview** — this deterministic demo does not run background jobs or connect to social platforms. It can outline the steps a sub-agent would take:\n\n1. Draft a 30-second script for 'Summer Flash Sale'.\n2. Suggest 12 targeted hashtags (#SummerFashion #FlashSale #OOTD).\n3. List the product overlay and editing steps.\n4. Show a manual posting checklist.\n\nNo video was rendered, nothing was posted, and no notification will arrive in the background.";
  }

  /* Pro: video creation */
  if (/\bvideo|reel|create.*video|script.*video\b/.test(l)) {
    return "🎬 **Video script preview** — no video is rendered or exported in this demo:\n\n• Script: \"Spring into style with our new collection — starting at just ₹499!\"\n• Suggested duration: 15–30 seconds\n• Suggested overlay: product photos + price badge + CTA button\n• Target format: 1080×1920 (Reels/TikTok)\n\nCopy the script and produce the video in your own editor. No file is created here.";
  }

  /* Pro: document generation */
  if (/\bpdf|slide|doc|document|report|pitch\b/.test(l)) {
    return "📄 **Document outline preview** (Pro) — no file is created or exported in this demo. I can outline:\n• An investor pitch deck\n• A product catalogue\n• A monthly report structure\n• A client proposal with milestones\n\nTell me which outline you want, then copy it into your document tool.";
  }

  /* Pro: marketplace/app creation */
  if (/\bmarketplace|app|website|store|template\b/.test(l)) {
    return "🛠️ **App & Marketplace builder preview** (Pro) — this demo does not generate or deploy code. I can outline:\n• A storefront page structure\n• An order-processing automation flow\n• A chatbot grounded in your FAQ records\n• A landing-page section plan\n\nUse the outline as a starting brief for your own build.";
  }

  /* Free: hashtags */
  if (/\bhashtag|tag|seo|trend/i.test(l)) {
    return "Here are trending hashtags for your niche:\n\n#SmallBusiness #Entrepreneur #ShopLocal #DigitalMarketing #EcommerceTips #ContentCreator #SocialMediaMarketing #OnlineStore #BizConnect #GrowthHacking\n\n💡 Tip: Mix 3–5 broad tags with 2–3 niche-specific ones for maximum reach.";
  }

  /* Free: captions */
  if (/\bcaption|write|draft|post\b/i.test(l)) {
    return "✨ **Caption Draft**\n\n\"New arrivals just dropped! 🛍️ From everyday essentials to statement pieces — find what makes you, you.\n\nDM us for custom orders or tap the link in bio to shop now.\n\n#NewArrivals #ShopSmall #BizConnect\"";
  }

  /* General */
  return "I'm your BizConnect AI assistant. I can help with:\n\n• **Hashtags & SEO** — trending tags for your niche\n• **Content drafts** — captions, reel scripts, post ideas\n• **Video creation** (Pro) — auto-generate short-form videos\n• **Documents** (Pro) — PDFs, slides, reports\n• **App builder** (Pro) — storefronts, chatbots, templates\n• **Sub-agents** (Premium) — autonomous background tasks\n\nWhat would you like help with?";
}

/* ------------------------------------------------------------------ */
/* AIHubView                                                           */
/* ------------------------------------------------------------------ */

export function AIHubView() {
  const { tier, plan, canChangeModel } = useApp();
  const { aiDraftsUsedToday, aiDraftsRemaining, consumeAiCredit } = useWorkspace();
  const dailyLimit = plan.limits.aiDraftsPerDay;
  const quotaMessage = aiQuotaNotice(tier);

  const [selectedModel, setSelectedModel] = useState("standard");
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [messages, setMessages] = useState<
    { role: "user" | "ai"; text: string }[]
  >([
    {
      role: "ai",
      text: "Welcome to BizConnect AI. This is a deterministic template assistant: it can suggest captions, hashtags and content outlines, but it does not generate files, render video, post anywhere or run background jobs. What would you like help with?",
    },
  ]);
  const [draft, setDraft] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeModel = MODELS.find((m) => m.id === selectedModel);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isTyping]);

  function send() {
    if (!draft.trim() || isTyping || aiDraftsRemaining <= 0) return;
    const userMsg = draft.trim();
    // The AI Hub and Inbox drafts consume the same daily plan allowance.
    const credit = consumeAiCredit();
    if (!credit.ok) return;

    setDraft("");
    setMessages((prev) => [...prev, { role: "user", text: userMsg }]);
    setIsTyping(true);
    setTimeout(() => {
      const reply = getAIReply(userMsg, tier);
      setMessages((prev) => [...prev, { role: "ai", text: reply }]);
      setIsTyping(false);
    }, 600 + Math.random() * 800);
  }

  function copyText(text: string, idx: number) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  }

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] lg:h-screen bg-white">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-white shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#7C3AED] flex items-center justify-center shrink-0">
            <Sparkles size={18} className="text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif]">
              BizConnect AI
            </h2>
            <p className="text-[10px] text-slate-500 truncate">
              {plan.name} plan · {aiDraftsRemaining} of {dailyLimit} AI requests left today
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          {/* One shared daily counter, sourced from the workspace plan usage. */}
          <span
            className={cn(
              "px-2.5 py-1 rounded-full text-[11px] font-semibold",
              aiDraftsRemaining === 0
                ? "bg-[#FEF2F2] text-[#B91C1C]"
                : "bg-[#FEF3C7] text-[#D97706]"
            )}
          >
            {aiDraftsUsedToday}/{dailyLimit} today
          </span>

          {/* Model switcher */}
          <div className="relative">
            <button
              onClick={() => {
                if (!canChangeModel) return;
                setModelDropdownOpen(!modelDropdownOpen);
              }}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all max-w-[10rem]",
                canChangeModel
                  ? "border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A]"
                  : "border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed"
              )}
            >
              <span className="truncate">{activeModel?.name}</span>
              {!canChangeModel && <Lock size={11} className="text-slate-400" />}
              {canChangeModel && <ChevronDown size={12} />}
            </button>
            {modelDropdownOpen && canChangeModel && (
              <div className="absolute right-0 top-full mt-1 w-52 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-10">
                {MODELS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      setSelectedModel(m.id);
                      setModelDropdownOpen(false);
                    }}
                    className={cn(
                      "w-full px-3 py-2.5 text-left text-xs flex items-center justify-between hover:bg-slate-50 transition-colors",
                      selectedModel === m.id
                        ? "bg-[#EEF2FF] text-[#4F46E5]"
                        : "text-[#0F172A]"
                    )}
                  >
                    {m.name}
                    {m.free && (
                      <span className="text-[10px] text-[#10B981] font-medium">
                        Free
                      </span>
                    )}
                    {!m.free && !canChangeModel && (
                      <Lock size={10} className="text-slate-400" />
                    )}
                  </button>
                ))}
                <p className="border-t border-slate-100 px-3 py-2 text-[10px] leading-relaxed text-slate-400">
                  Model labels are demo placeholders. Every selection uses the same
                  deterministic template responses.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="shrink-0 border-b border-amber-100 bg-[#FFFBEB] px-4 py-1.5 text-[10px] text-[#92400E]">
        Template preview only — no post, message, video, document or deployment is
        created.
      </p>

      {/* Messages — single scroll surface */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[#F8FAFC]">
        {messages.map((m, i) => (
          <div
            key={i}
            className={cn(
              "flex",
              m.role === "user" ? "justify-end" : "justify-start"
            )}
          >
            <div
              className={cn(
                "max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed relative group",
                m.role === "user"
                  ? "bg-[#4F46E5] text-white rounded-br-md"
                  : "bg-white text-[#0F172A] border border-slate-200 rounded-bl-md shadow-sm"
              )}
            >
              <p className="whitespace-pre-wrap">{m.text}</p>
              {m.role === "ai" && (
                <button
                  onClick={() => copyText(m.text, i)}
                  className="absolute top-2 right-2 p-1 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-slate-100 transition-all"
                >
                  {copiedIdx === i ? (
                    <Check size={12} className="text-[#10B981]" />
                  ) : (
                    <Copy size={12} className="text-slate-400" />
                  )}
                </button>
              )}
            </div>
          </div>
        ))}
        {isTyping && (
          <div className="flex justify-start">
            <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-md px-4 py-3 shadow-sm">
              <div className="flex gap-1.5">
                <span className="w-2 h-2 rounded-full bg-slate-300 animate-bounce" style={{ animationDelay: "0ms" }} />
                <span className="w-2 h-2 rounded-full bg-slate-300 animate-bounce" style={{ animationDelay: "150ms" }} />
                <span className="w-2 h-2 rounded-full bg-slate-300 animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Composer */}
      <div className="px-4 py-3 border-t border-slate-200 bg-white shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled
            aria-label="Attachments unavailable in this demo"
            title="Attachments are not available in this deterministic demo"
            className="p-2 rounded-xl text-slate-300 cursor-not-allowed"
          >
            <Paperclip size={18} />
          </button>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && send()}
            placeholder={
              aiDraftsRemaining === 0
                ? "Daily AI allowance used — resets tomorrow"
                : "Ask about hashtags, captions, content outlines…"
            }
            className="flex-1 px-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
          />
          <button
            type="button"
            disabled
            aria-label="Voice input unavailable in this demo"
            title="Voice input is not available in this deterministic demo"
            className="p-2 rounded-xl text-slate-300 cursor-not-allowed"
          >
            <Mic size={18} />
          </button>
          <button
            onClick={send}
            disabled={!draft.trim() || isTyping || aiDraftsRemaining <= 0}
            className="p-2.5 rounded-xl bg-[#4F46E5] text-white hover:bg-[#4338CA] transition-colors disabled:opacity-40"
          >
            <Send size={16} />
          </button>
        </div>
        {aiDraftsRemaining === 0 && (
          <p
            role="status"
            className="mt-2 rounded-xl border border-rose-200 bg-[#FFF1F2] px-3 py-2 text-[10px] leading-relaxed text-[#9F1239]"
          >
            {quotaMessage} Resets at the start of the next local day.
          </p>
        )}
        {!canChangeModel && (
          <p className="text-[10px] text-slate-400 mt-1.5 text-center">
            <Lock size={9} className="inline mr-1" />
            Model switcher is a Pro/Premium preview; replies stay deterministic
          </p>
        )}
      </div>
    </div>
  );
}
