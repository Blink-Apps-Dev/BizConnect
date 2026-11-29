"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Mic, Paperclip, Send, Sparkles } from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";
import { aiQuotaNotice, canUseFeature, type Tier } from "@/lib/billing/plans";
import { useWorkspace } from "@/lib/workspace/store";
import { Pill } from "@/components/ui";
import { LocalVideoPreview } from "@/app/components/ai/LocalVideoPreview";
import { RealAssistant } from "@/app/components/ai/RealAssistant";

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
  const [mode, setMode] = useState<"shared" | "owner" | "customer" | "template">("shared");

  return (
    <div className="flex min-h-full h-[calc(100dvh-3.5rem-4.5rem-env(safe-area-inset-bottom))] min-w-0 flex-col bg-canvas pb-1 lg:h-full lg:pb-0">
      <nav
        aria-label="AI interfaces"
        className="flex shrink-0 flex-col gap-2 border-b border-border bg-surface px-3 py-3 sm:px-4"
      >
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles size={18} className="text-accent-text" />
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-tight text-foreground-primary">AI surfaces</h1>
            <p className="text-[11px] text-foreground-muted">
              Each interface has its own context, provider status and limits.
            </p>
          </div>
        </div>
        <div
          role="tablist"
          aria-label="Choose an AI interface"
          className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap"
        >
          {([
            { id: "shared", label: "Shared assistant" },
            { id: "owner", label: "BizConnect Copilot" },
            { id: "customer", label: "Business AI" },
            { id: "template", label: "Template preview" },
          ] as const).map(item => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={mode === item.id}
              onClick={() => setMode(item.id)}
              className={cn(
                "shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                mode === item.id
                  ? "border-accent bg-accent text-white"
                  : "border-border bg-surface-sunken text-foreground-secondary hover:border-border-strong hover:text-foreground-primary"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="text-[10px] leading-relaxed text-foreground-muted">
          {mode === "shared"
            ? "General product help · approved sample knowledge · no workspace context."
            : mode === "owner"
              ? "Private owner drafting and advice · no sending, approval or record changes."
              : mode === "customer"
                ? "Customer-facing answers from approved sample facts only · private data inaccessible."
                : "Deterministic local templates · no provider request."}
        </p>
      </nav>
      <div className="min-h-0 flex-1">
        {mode === "template" ? <TemplateAIHub /> : <RealAssistant key={mode} audience={mode} />}
      </div>
    </div>
  );
}

const SUGGESTIONS = [
  "Write a caption for new arrivals",
  "Suggest hashtags for a fashion sale",
  "Outline a short video script",
  "Create a monthly report outline",
];

function TemplateAIHub() {
  const { tier, plan } = useApp();
  const { aiDraftsUsedToday, aiDraftsRemaining, consumeAiCredit } = useWorkspace();
  const dailyLimit = plan.limits.aiDraftsPerDay;
  const quotaMessage = aiQuotaNotice(tier);

  const [messages, setMessages] = useState<
    { role: "user" | "ai"; text: string }[]
  >([
    {
      role: "ai",
      text: "This is a deterministic template assistant: it selects local text for captions, hashtags and content outlines. It does not call a model, generate files, render video, post anywhere or run background jobs.",
    },
  ]);
  const [draft, setDraft] = useState("");
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  function send(message?: string) {
    const userMsg = (message ?? draft).trim();
    if (!userMsg || aiDraftsRemaining <= 0) return;

    // The AI Hub and Inbox drafts consume the same daily plan allowance.
    const credit = consumeAiCredit();
    if (!credit.ok) return;

    setDraft("");
    setMessages(prev => [
      ...prev,
      { role: "user", text: userMsg },
      { role: "ai", text: getAIReply(userMsg, tier) },
    ]);
  }

  async function copyText(text: string, idx: number) {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      setCopiedIdx(null);
      setCopyError("The response could not be copied. Select the text and copy it manually.");
    }
  }

  return (
    <section className="flex h-full min-h-0 flex-col bg-surface" aria-label="Template AI preview">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-2 border-b border-border px-3 py-3 sm:px-4">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-foreground-primary">Template preview</h2>
            <Pill tone="violet">Deterministic template engine</Pill>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-foreground-muted">
            {plan.name} plan · {aiDraftsRemaining} of {dailyLimit} local template uses left today
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums",
            aiDraftsRemaining === 0
              ? "bg-danger-soft text-danger-text"
              : "bg-warning-soft text-warning-text"
          )}
        >
          {aiDraftsUsedToday}/{dailyLimit} today
        </span>
      </div>

      <p className="shrink-0 border-b border-warning-border bg-warning-soft px-3 py-2 text-[10px] leading-relaxed text-warning-text sm:px-4">
        Template preview only — no provider request, generation, export or upload. A selected video is played only in this browser; nothing is posted, messaged or deployed.
      </p>

      <LocalVideoPreview />

      <div aria-live="polite" className="sr-only">
        {copiedIdx !== null ? "Template response copied." : ""}
      </div>
      {copyError && (
        <p role="alert" className="border-b border-danger-border bg-danger-soft px-3 py-2 text-[11px] text-danger-text sm:px-4">
          {copyError}
        </p>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-canvas/20 px-3 py-4 sm:px-4">
        {messages.map((message, index) => (
          <div
            key={index}
            className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}
          >
            <div
              className={cn(
                "group relative min-w-0 max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
                message.role === "user"
                  ? "rounded-br-md bg-accent text-white"
                  : "rounded-bl-md border border-border bg-surface text-foreground-primary"
              )}
            >
              <p className="whitespace-pre-wrap break-words">{message.text}</p>
              {message.role === "ai" && (
                <button
                  type="button"
                  onClick={() => copyText(message.text, index)}
                  aria-label="Copy template response"
                  className="absolute right-2 top-2 rounded-lg p-1 text-foreground-muted opacity-0 transition-opacity hover:bg-surface-raised hover:text-foreground-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 group-hover:opacity-100"
                >
                  {copiedIdx === index ? (
                    <Check size={12} className="text-success-text" />
                  ) : (
                    <Copy size={12} />
                  )}
                </button>
              )}
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      <div className="shrink-0 space-y-2 border-t border-border bg-surface px-3 py-3 sm:px-4">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Template examples">
          {SUGGESTIONS.map(suggestion => (
            <button
              key={suggestion}
              type="button"
              disabled={aiDraftsRemaining <= 0}
              onClick={() => send(suggestion)}
              className="shrink-0 rounded-lg border border-border bg-surface-sunken px-2.5 py-1.5 text-[11px] font-semibold text-foreground-secondary transition-colors hover:border-border-strong hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 disabled:opacity-50"
            >
              {suggestion}
            </button>
          ))}
        </div>

        <form
          className="flex items-center gap-2"
          onSubmit={event => {
            event.preventDefault();
            send();
          }}
        >
          <button
            type="button"
            disabled
            aria-label="Attachments unavailable in this demo"
            title="Attachments are not available in this deterministic template preview"
            className="shrink-0 rounded-xl p-2 text-border-strong cursor-not-allowed"
          >
            <Paperclip size={18} />
          </button>
          <input
            value={draft}
            onChange={event => setDraft(event.target.value)}
            aria-label="Ask the template assistant"
            placeholder={
              aiDraftsRemaining === 0
                ? "Daily template allowance used — resets tomorrow"
                : "Ask for a caption, hashtags or a content outline…"
            }
            className="min-w-0 flex-1 rounded-xl border border-border bg-surface-sunken px-3 py-2.5 text-sm text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
          />
          <button
            type="button"
            disabled
            aria-label="Voice input unavailable in this demo"
            title="Voice input is not available in this deterministic template preview"
            className="shrink-0 rounded-xl p-2 text-border-strong cursor-not-allowed"
          >
            <Mic size={18} />
          </button>
          <button
            type="submit"
            disabled={!draft.trim() || aiDraftsRemaining <= 0}
            aria-label="Ask template assistant"
            className="shrink-0 rounded-xl bg-accent p-2.5 text-white transition-colors hover:bg-accent-hover disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            <Send size={16} />
          </button>
        </form>

        {aiDraftsRemaining === 0 && (
          <p
            role="status"
            className="rounded-xl border border-danger-border bg-danger-soft px-3 py-2 text-[10px] leading-relaxed text-danger-text"
          >
            {quotaMessage} Resets at the start of the next local day.
          </p>
        )}
      </div>
    </section>
  );
}
