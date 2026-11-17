"use client";

import { useState, useRef, useEffect } from "react";
import {
  Search,
  Send,
  Phone,
  Video,
  Bot,
  X,
  Check,
  StickyNote,
  CalendarDays,
  BellRing,
  Sparkles,
  Trash2,
  Paperclip,
  Calendar,
  MessageCircle,
  Mic,
  ArrowLeft,
} from "lucide-react";
import { CHATS, CALL_HISTORY } from "@/app/data/mockData";
import { useApp } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";
import { Avatar, Button, Modal } from "@/components/ui";

type CalendarEvent = {
  id: string;
  title: string;
  date: string;
  time: string;
  tag: string;
  tagColor: string;
};

type Reminder = { id: string; text: string; dueDate: string; done: boolean };
type Note = { id: string; text: string; createdAt: string };

const TAG_PRESETS: { label: string; color: string }[] = [
  { label: "Store Holiday", color: "bg-[#FEE2E2] text-[#DC2626]" },
  { label: "Flash Sale", color: "bg-[#FEF3C7] text-[#D97706]" },
  { label: "Client Meeting", color: "bg-[#DBEAFE] text-[#2563EB]" },
  { label: "Product Launch", color: "bg-[#D1FAE5] text-[#059669]" },
];

const BOT_RESPONSES: Record<string, string> = {
  price: "Thanks for your interest! The Summer Floral Dress is priced at ₹1,499 ($18). We have an ongoing 10% festival discount — apply code BLOOM10 at checkout for ₹1,349 ($16.20).",
  size: "We carry sizes XS through XXL. The Summer Floral runs true to size — most customers prefer their usual fit. Need help measuring?",
  delivery: "Standard delivery takes 3–5 business days across India (₹49 free above ₹999). Express next-day delivery is available in metro cities for ₹149.",
  stock: "The Summer Floral Dress is currently in stock in all sizes. Bestseller colors: Sage Green and Dusty Rose.",
  default: "I'm the BizConnect Store Assistant — I can help with pricing, sizes, delivery, and stock info. What would you like to know?",
};

function getBotReply(msg: string): string {
  const l = msg.toLowerCase();
  if (/\bpric|cost|₹|\$/i.test(l)) return BOT_RESPONSES.price;
  if (/\bsize|fit|measure/i.test(l)) return BOT_RESPONSES.size;
  if (/\bdeliver|ship|arriv/i.test(l)) return BOT_RESPONSES.delivery;
  if (/\bstock|avail|color|colour/i.test(l)) return BOT_RESPONSES.stock;
  return BOT_RESPONSES.default;
}

export function ChatView() {
  const { tier } = useApp();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [threads, setThreads] = useState<
    Record<string, { text: string; from: "you" | "them" | "bot"; time: string }[]>
  >({});
  const [draft, setDraft] = useState("");
  const [agentOn, setAgentOn] = useState(true);
  const [search, setSearch] = useState("");
  const [callActive, setCallActive] = useState<{ name: string; type: "voice" | "video" } | null>(null);
  const [callTime, setCallTime] = useState(0);
  const [callMuted, setCallMuted] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"calendar" | "reminders" | "notes" | null>(null);

  const [events, setEvents] = useState<CalendarEvent[]>([
    { id: "ev1", title: "Flash Sale Start", date: "2026-09-20", time: "09:00", tag: "Flash Sale", tagColor: "bg-[#FEF3C7] text-[#D97706]" },
    { id: "ev2", title: "Client: UrbanCart", date: "2026-09-22", time: "14:00", tag: "Client Meeting", tagColor: "bg-[#DBEAFE] text-[#2563EB]" },
  ]);
  const [calDate, setCalDate] = useState(new Date());
  const [evTitle, setEvTitle] = useState("");
  const [evTime, setEvTime] = useState("10:00");
  const [evTag, setEvTag] = useState(TAG_PRESETS[0]);

  const [reminders, setReminders] = useState<Reminder[]>([
    { id: "r1", text: "Restock Summer Floral Dress — sizes M, L", dueDate: "2026-09-20", done: false },
    { id: "r2", text: "Reply to GlowSkin partnership inquiry", dueDate: "2026-09-21", done: false },
  ]);
  const [remText, setRemText] = useState("");
  const [remDate, setRemDate] = useState("2026-09-20");

  const [notes, setNotes] = useState<Note[]>([
    { id: "n1", text: "UrbanCart wants bulk order — 50 units. Follow up Monday.", createdAt: "2h ago" },
  ]);
  const [noteText, setNoteText] = useState("");

  const [escrowOpen, setEscrowOpen] = useState(false);
  const [escrowClient, setEscrowClient] = useState("");
  const [escrowMilestones, setEscrowMilestones] = useState([
    { title: "Design mockups", amount: "500", done: false },
    { title: "Frontend delivery", amount: "1000", done: false },
    { title: "Final QA & handoff", amount: "500", done: false },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const selected = CHATS.find((c) => c.id === selectedId);
  const thread = selectedId ? threads[selectedId] ?? [] : [];

  const year = calDate.getFullYear();
  const month = calDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();
  const calDays = Array.from({ length: firstDay }, () => -1)
    .concat(Array.from({ length: daysInMonth }, (_, i) => i + 1))
    .filter((d) => d >= 0);
  const monthLabel = calDate.toLocaleString("default", { month: "long", year: "numeric" });

  function dateKey(day: number) {
    return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread.length]);

  useEffect(() => {
    if (!callActive) return;
    setCallTime(0);
    const iv = setInterval(() => setCallTime((t) => t + 1), 1000);
    return () => clearInterval(iv);
  }, [callActive]);

  function send() {
    if (!draft.trim() || !selectedId) return;
    const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const userMsg = { text: draft.trim(), from: "you" as const, time };
    setThreads((prev) => ({ ...prev, [selectedId]: [...(prev[selectedId] ?? []), userMsg] }));
    const userDraft = draft.trim();
    setDraft("");

    if (agentOn && selected?.name === "Bloom Boutique") {
      setTimeout(() => {
        const botReply = { text: getBotReply(userDraft), from: "bot" as const, time: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) };
        setThreads((prev) => ({ ...prev, [selectedId!]: [...(prev[selectedId!] ?? []), botReply] }));
      }, 800);
    }
  }

  function formatCallTime(s: number) {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }

  return (
    <div className="relative flex h-[calc(100dvh-3.5rem)] lg:h-screen overflow-hidden min-w-0">
      {/* Left pane — chat list. On phones it is the whole screen until a chat opens. */}
      <div
        className={cn(
          "w-full lg:w-72 xl:w-80 border-r border-slate-200 bg-white flex-col shrink-0 min-w-0",
          selectedId ? "hidden lg:flex" : "flex"
        )}
      >
        <div className="p-3 border-b border-slate-100">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats…"
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-50">
          {CHATS.filter(
            (c) => c.name.toLowerCase().includes(search.toLowerCase()) || c.lastMessage.toLowerCase().includes(search.toLowerCase())
          ).map((c) => (
            <button
              key={c.id}
              onClick={() => setSelectedId(c.id)}
              className={cn(
                "w-full flex items-center gap-3 px-3.5 py-3 hover:bg-slate-50 transition-colors text-left",
                selectedId === c.id && "bg-[#EEF2FF]/60"
              )}
            >
              <Avatar name={c.name} src={c.avatar} size="sm" online={c.online} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-[#0F172A] truncate">{c.name}</p>
                  <span className="text-[10px] text-slate-400 shrink-0 ml-2">{c.lastTime}</span>
                </div>
                <p className="text-xs text-slate-500 truncate mt-0.5">{c.lastMessage}</p>
              </div>
              {c.unread > 0 && (
                <span className="shrink-0 w-5 h-5 rounded-full bg-[#4F46E5] text-white text-[10px] font-bold flex items-center justify-center">
                  {c.unread}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Right pane — active thread */}
      <div
        className={cn(
          "flex-1 flex-col bg-white min-w-0",
          selected ? "flex" : "hidden lg:flex"
        )}
      >
        {selected ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-3 border-b border-slate-200 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  onClick={() => setSelectedId(null)}
                  aria-label="Back to chats"
                  className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0"
                >
                  <ArrowLeft size={18} />
                </button>
                <Avatar name={selected.name} src={selected.avatar} size="sm" online={selected.online} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0F172A] truncate">{selected.name}</p>
                  <p className="text-xs text-slate-500">{selected.online ? "Online" : "Last seen recently"}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                {selected.name === "Bloom Boutique" && (
                  <button
                    onClick={() => setAgentOn(!agentOn)}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all",
                      agentOn ? "bg-[#EEF2FF] text-[#4F46E5]" : "bg-slate-100 text-slate-500"
                    )}
                  >
                    <Bot size={14} />
                    {agentOn ? "AI Agent On" : "Agent Off"}
                  </button>
                )}
                <button onClick={() => setCallActive({ name: selected.name, type: "voice" })} aria-label="Start demo voice call" className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 transition-colors">
                  <Phone size={16} />
                </button>
                <button onClick={() => setCallActive({ name: selected.name, type: "video" })} aria-label="Start demo video call" className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 transition-colors">
                  <Video size={16} />
                </button>
                <button onClick={() => setEscrowOpen(true)} aria-label="Open protected payment preview" className="flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-xl bg-[#ECFDF5] text-[#059669] text-xs font-semibold hover:bg-[#D1FAE5] transition-colors">
                  <Sparkles size={12} />
                  <span className="hidden sm:inline">Protected Payment</span>
                </button>
                <button onClick={() => setDrawerTab(drawerTab ? null : "calendar")} aria-label="Open calendar, notes and reminders" className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 transition-colors" title="Calendar, Notes & Reminders">
                  <CalendarDays size={16} />
                </button>
              </div>
            </div>

            {/* Messages — single scroll surface */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#F8FAFC]">
              {thread.length === 0 && (
                <div className="flex flex-col items-center justify-center h-full text-center py-12">
                  <div className="w-14 h-14 rounded-2xl bg-[#EEF2FF] flex items-center justify-center mb-3">
                    <Send size={22} className="text-[#4F46E5]" />
                  </div>
                  <p className="text-sm font-medium text-[#0F172A]">Start the conversation</p>
                  <p className="text-xs text-slate-500 mt-1">Send a message to {selected.name}</p>
                </div>
              )}
              {thread.map((m, i) => (
                <div key={i} className={cn("flex", m.from === "you" ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                      m.from === "you"
                        ? "bg-[#4F46E5] text-white rounded-br-md"
                        : m.from === "bot"
                          ? "bg-[#F0FDF4] text-[#0F172A] border border-[#D1FAE5] rounded-bl-md"
                          : "bg-white text-[#0F172A] border border-slate-200 rounded-bl-md shadow-sm"
                    )}
                  >
                    {m.from === "bot" && (
                      <span className="flex items-center gap-1 text-[10px] font-semibold text-[#10B981] mb-1">
                        <Bot size={10} /> AI Store Agent
                      </span>
                    )}
                    <p>{m.text}</p>
                    <p className={cn("text-[10px] mt-1", m.from === "you" ? "text-white/60" : "text-slate-400")}>{m.time}</p>
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-white">
              <div className="flex items-center gap-2">
                <button className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 transition-colors"><Paperclip size={18} /></button>
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && send()}
                  placeholder="Type a message…"
                  className="flex-1 px-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
                />
                <button onClick={send} disabled={!draft.trim()} className="p-2.5 rounded-xl bg-[#4F46E5] text-white hover:bg-[#4338CA] transition-colors disabled:opacity-40">
                  <Send size={16} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-12 bg-[#F8FAFC]">
            <div className="w-16 h-16 rounded-2xl bg-[#EEF2FF] flex items-center justify-center mb-4">
              <MessageCircle size={28} className="text-[#4F46E5]" />
            </div>
            <p className="text-base font-semibold text-[#0F172A]">Select a conversation</p>
            <p className="text-sm text-slate-500 mt-1 max-w-xs">Choose from your contacts on the left, or start a new chat</p>
          </div>
        )}
      </div>

      {/* Side Drawer: inline on desktop, an overlay sheet on phones. */}
      {drawerTab && (
        <>
          <div
            className="absolute inset-0 z-20 bg-[#0F172A]/30 lg:hidden"
            onClick={() => setDrawerTab(null)}
            aria-hidden="true"
          />
          <div className="absolute inset-y-0 right-0 z-30 w-[min(20rem,100vw)] border-l border-slate-200 bg-white flex flex-col shadow-2xl lg:static lg:z-auto lg:w-80 lg:shadow-none shrink-0">
          <div className="flex items-center gap-1 px-3 py-2 border-b border-slate-100">
            {(["calendar", "reminders", "notes"] as const).map((t) => (
              <button key={t} onClick={() => setDrawerTab(t)} className={cn("flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-all", drawerTab === t ? "bg-[#EEF2FF] text-[#4F46E5]" : "text-slate-500 hover:bg-slate-50")}>
                {t === "calendar" && <Calendar size={13} />}
                {t === "reminders" && <BellRing size={13} />}
                {t === "notes" && <StickyNote size={13} />}
                <span className="capitalize">{t}</span>
              </button>
            ))}
            <button onClick={() => setDrawerTab(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"><X size={14} /></button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {drawerTab === "calendar" && (
              <div className="p-3">
                <div className="flex items-center justify-between mb-3">
                  <button onClick={() => setCalDate(new Date(year, month - 1, 1))} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">‹</button>
                  <p className="text-sm font-semibold text-[#0F172A]">{monthLabel}</p>
                  <button onClick={() => setCalDate(new Date(year, month + 1, 1))} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">›</button>
                </div>
                <div className="grid grid-cols-7 gap-0.5 mb-3">
                  {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                    <div key={i} className="text-center text-[10px] font-medium text-slate-400 py-1">{d}</div>
                  ))}
                  {calDays.map((d, i) => {
                    if (d < 0) return <div key={`e${i}`} className="h-8" />;
                    const dk = dateKey(d);
                    const evts = events.filter((e) => e.date === dk);
                    const isToday = d === today.getDate() && month === today.getMonth() && year === today.getFullYear();
                    return (
                      <button key={i} className={cn("h-8 rounded-lg flex flex-col items-center justify-center text-xs transition-all", isToday ? "bg-[#4F46E5] text-white font-bold" : evts.length > 0 ? "bg-[#EEF2FF] text-[#4F46E5] font-medium" : "text-slate-600 hover:bg-slate-50")}>
                        {d}
                        {evts.length > 0 && !isToday && (
                          <div className="flex gap-0.5 mt-px">
                            {evts.slice(0, 2).map((e) => <span key={e.id} className={cn("w-1 h-1 rounded-full", e.tagColor.split(" ")[0])} />)}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="border-t border-slate-100 pt-2.5 mb-3">
                  <p className="text-xs font-medium text-slate-500 mb-2">Events</p>
                  {events.slice(0, 3).map((ev) => (
                    <div key={ev.id} className="flex items-center gap-2 py-1.5">
                      <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", ev.tagColor.split(" ")[0])} />
                      <span className="text-xs text-[#0F172A] truncate flex-1">{ev.title}</span>
                      <span className="text-[10px] text-slate-400">{ev.time}</span>
                    </div>
                  ))}
                </div>
                <div className="border-t border-slate-100 pt-2.5">
                  <p className="text-xs font-medium text-slate-500 mb-2">Add event</p>
                  <input value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Event title" className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg mb-2 text-[#0F172A] placeholder:text-slate-400" />
                  <div className="flex items-center gap-2 mb-2">
                    <input type="time" value={evTime} onChange={(e) => setEvTime(e.target.value)} className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg text-[#0F172A]" />
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {TAG_PRESETS.map((t) => (
                      <button key={t.label} onClick={() => setEvTag(t)} className={cn("px-2 py-0.5 rounded-full text-[10px] font-medium border transition-all", evTag.label === t.label ? `${t.color} border-current` : "bg-white text-slate-500 border-slate-200")}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => { if (!evTitle.trim()) return; setEvents((prev) => [...prev, { id: `ev${Date.now()}`, title: evTitle.trim(), date: dateKey(calDays.find((d) => d >= 1) ?? 1), time: evTime, tag: evTag.label, tagColor: evTag.color }]); setEvTitle(""); }} className="w-full py-1.5 rounded-lg bg-[#4F46E5] text-white text-xs font-semibold hover:bg-[#4338CA] transition-colors">
                    Add Event
                  </button>
                </div>
              </div>
            )}
            {drawerTab === "reminders" && (
              <div className="p-3">
                <div className="flex items-center gap-2 mb-3">
                  <input value={remText} onChange={(e) => setRemText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && remText.trim()) { setReminders((prev) => [...prev, { id: `r${Date.now()}`, text: remText.trim(), dueDate: remDate, done: false }]); setRemText(""); } }} placeholder="Add a reminder…" className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg text-[#0F172A] placeholder:text-slate-400" />
                  <input type="date" value={remDate} onChange={(e) => setRemDate(e.target.value)} className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg text-[#0F172A] w-28" />
                </div>
                <div className="space-y-1.5">
                  {reminders.map((r) => (
                    <div key={r.id} className="flex items-center gap-2 py-2 px-2 rounded-lg hover:bg-slate-50">
                      <button onClick={() => setReminders((prev) => prev.map((x) => x.id === r.id ? { ...x, done: !x.done } : x))} className={cn("w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-all", r.done ? "bg-[#10B981] border-[#10B981]" : "border-slate-300")}>
                        {r.done && <Check size={10} className="text-white" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-xs leading-snug", r.done ? "text-slate-400 line-through" : "text-[#0F172A]")}>{r.text}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">Due: {r.dueDate}</p>
                      </div>
                      <button onClick={() => setReminders((prev) => prev.filter((x) => x.id !== r.id))} className="p-1 rounded hover:bg-slate-100 text-slate-300"><Trash2 size={11} /></button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {drawerTab === "notes" && (
              <div className="p-3">
                <textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Quick client specs, order details…" rows={3} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl resize-none text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#4F46E5]/30 mb-2" />
                <button onClick={() => { if (!noteText.trim()) return; setNotes((prev) => [{ id: `n${Date.now()}`, text: noteText.trim(), createdAt: "Just now" }, ...prev]); setNoteText(""); }} className="w-full py-1.5 rounded-lg bg-[#4F46E5] text-white text-xs font-semibold hover:bg-[#4338CA] transition-colors mb-3">
                  Save Note
                </button>
                <div className="space-y-2">
                  {notes.map((n) => (
                    <div key={n.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <p className="text-xs text-[#0F172A] leading-relaxed">{n.text}</p>
                      <div className="flex items-center justify-between mt-1.5">
                        <p className="text-[10px] text-slate-400">{n.createdAt}</p>
                        <button onClick={() => setNotes((prev) => prev.filter((x) => x.id !== n.id))} className="text-slate-300 hover:text-[#EF4444]"><Trash2 size={10} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          </div>
        </>
      )}

      {/* Call Overlay */}
      {callActive && (
        <div className="fixed inset-0 z-[60] bg-[#0F172A]/80 flex items-center justify-center">
          <div className="bg-white rounded-3xl p-8 text-center w-80 shadow-2xl">
            <Avatar name={callActive.name} src={selected?.avatar ?? null} size="lg" ring online />
            <p className="text-lg font-semibold text-[#0F172A] mt-4">{callActive.name}</p>
            <p className="text-sm text-slate-500 mt-1">{callActive.type === "video" ? "Video" : "Voice"} Call</p>
            <p className="text-2xl font-mono text-[#0F172A] mt-3 font-semibold">{formatCallTime(callTime)}</p>
            <div className="flex items-center justify-center gap-4 mt-6">
              <button onClick={() => setCallMuted(!callMuted)} className={cn("w-12 h-12 rounded-full flex items-center justify-center transition-colors", callMuted ? "bg-[#FEF2F2] text-[#EF4444]" : "bg-slate-100 text-slate-600")}>
                {callMuted ? <Mic size={18} /> : <Mic size={18} />}
              </button>
              <button onClick={() => setCallActive(null)} className="w-14 h-14 rounded-full bg-[#EF4444] text-white flex items-center justify-center hover:bg-[#DC2626] transition-colors">
                <Phone size={20} />
              </button>
              {callActive.type === "video" && (
                <button className="w-12 h-12 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center"><Video size={18} /></button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Escrow Modal */}
      <Modal isOpen={escrowOpen} onClose={() => setEscrowOpen(false)} className="max-w-md">
        <div className="p-6">
          <h3 className="text-lg font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif] mb-4">Protected Payment</h3>
          <p className="text-xs text-slate-500 mb-4">Secure milestone-based payment for your project</p>
          <div className="space-y-3 mb-4">
            <input value={escrowClient} onChange={(e) => setEscrowClient(e.target.value)} placeholder="Client / buyer name" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400" />
          </div>
          <p className="text-xs font-medium text-slate-500 mb-2">Milestones</p>
          <div className="space-y-2 mb-4">
            {escrowMilestones.map((m, i) => (
              <div key={i} className="flex items-center gap-2">
                <button onClick={() => setEscrowMilestones((prev) => prev.map((x, j) => j === i ? { ...x, done: !x.done } : x))} className={cn("w-4 h-4 rounded border-2 flex items-center justify-center shrink-0", m.done ? "bg-[#10B981] border-[#10B981]" : "border-slate-300")}>
                  {m.done && <Check size={9} className="text-white" />}
                </button>
                <input value={m.title} onChange={(e) => setEscrowMilestones((prev) => prev.map((x, j) => j === i ? { ...x, title: e.target.value } : x))} className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-[#0F172A]" />
                <input value={m.amount} onChange={(e) => setEscrowMilestones((prev) => prev.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} placeholder="₹" className="w-20 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-[#0F172A] text-right" />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="primary" className="flex-1" onClick={() => setEscrowOpen(false)} disabled={!escrowClient.trim()}>Issue Contract</Button>
            <Button variant="secondary" onClick={() => setEscrowOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
