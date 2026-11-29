"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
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
  ArrowLeft,
} from "lucide-react";
import { CHATS, CALL_HISTORY } from "@/app/data/mockData";
import { useApp } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";
import { Avatar, Badge, Button, Modal } from "@/components/ui";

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

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

function localDateKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function useDialogFocus({
  isOpen,
  onClose,
  panelRef,
  initialFocusRef,
}: {
  isOpen: boolean;
  onClose: () => void;
  panelRef: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
}) {
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    returnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const initialFocus =
      initialFocusRef?.current ??
      panelRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ??
      panelRef.current;
    initialFocus?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;

      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      );
      if (focusable.length === 0) {
        event.preventDefault();
        panelRef.current.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (returnFocusRef.current?.isConnected) {
        returnFocusRef.current.focus();
      }
    };
  }, [initialFocusRef, isOpen, onClose, panelRef]);
}

const TAG_PRESETS: { label: string; color: string }[] = [
  { label: "Store Holiday", color: "bg-danger-soft text-danger-text" },
  { label: "Flash Sale", color: "bg-warning-soft text-warning-text" },
  { label: "Client Meeting", color: "bg-info-soft text-info-text" },
  { label: "Product Launch", color: "bg-success-soft text-success-text" },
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
  const [callPaused, setCallPaused] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"calendar" | "reminders" | "notes" | null>(null);
  const [isDesktopLayout, setIsDesktopLayout] = useState(false);

  const [events, setEvents] = useState<CalendarEvent[]>([
    { id: "ev1", title: "Flash Sale Start", date: "2026-09-20", time: "09:00", tag: "Flash Sale", tagColor: "bg-warning-soft text-warning-text" },
    { id: "ev2", title: "Client: UrbanCart", date: "2026-09-22", time: "14:00", tag: "Client Meeting", tagColor: "bg-info-soft text-info-text" },
  ]);
  const [calDate, setCalDate] = useState(new Date());
  const [selectedCalDay, setSelectedCalDay] = useState(() => new Date().getDate());
  const [evTitle, setEvTitle] = useState("");
  const [evTime, setEvTime] = useState("10:00");
  const [evTag, setEvTag] = useState(TAG_PRESETS[0]);

  const [reminders, setReminders] = useState<Reminder[]>([
    { id: "r1", text: "Restock Summer Floral Dress — sizes M, L", dueDate: "2026-09-20", done: false },
    { id: "r2", text: "Reply to GlowSkin partnership inquiry", dueDate: "2026-09-21", done: false },
  ]);
  const [remText, setRemText] = useState("");
  const [remDate, setRemDate] = useState(() => localDateKey());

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
  const callDialogRef = useRef<HTMLDivElement>(null);
  const plannerDialogRef = useRef<HTMLDivElement>(null);
  const plannerCloseButtonRef = useRef<HTMLButtonElement>(null);
  const selected = CHATS.find((c) => c.id === selectedId);
  const thread = selectedId ? threads[selectedId] ?? [] : [];
  const filteredChats = CHATS.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.lastMessage.toLowerCase().includes(search.toLowerCase())
  );
  const callOpen = callActive !== null;
  const plannerIsMobileDialog = drawerTab !== null && !isDesktopLayout;

  const closeCall = useCallback(() => {
    setCallActive(null);
    setCallPaused(false);
  }, []);
  const closePlanner = useCallback(() => setDrawerTab(null), []);

  useDialogFocus({
    isOpen: callOpen,
    onClose: closeCall,
    panelRef: callDialogRef,
  });
  useDialogFocus({
    isOpen: plannerIsMobileDialog,
    onClose: closePlanner,
    panelRef: plannerDialogRef,
    initialFocusRef: plannerCloseButtonRef,
  });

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

  const safeSelectedCalDay = Math.min(selectedCalDay, daysInMonth);
  const selectedEventDayKey = dateKey(safeSelectedCalDay);
  const selectedEventDayLabel = new Date(year, month, safeSelectedCalDay).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
  });
  const selectedDayEvents = events
    .filter((event) => event.date === selectedEventDayKey)
    .sort((a, b) => a.time.localeCompare(b.time));

  function changeMonth(delta: number) {
    const next = new Date(year, month + delta, 1);
    const nextDays = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    setCalDate(next);
    setSelectedCalDay((day) => Math.min(day, nextDays));
  }

  function addCalendarEvent() {
    const title = evTitle.trim();
    if (!title) return;
    setEvents((prev) => [
      ...prev,
      {
        id: `ev${Date.now()}`,
        title,
        date: selectedEventDayKey,
        time: evTime,
        tag: evTag.label,
        tagColor: evTag.color,
      },
    ]);
    setEvTitle("");
  }

  useEffect(() => {
    setDraft("");
  }, [selectedId]);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const syncLayout = () => setIsDesktopLayout(media.matches);
    syncLayout();
    media.addEventListener("change", syncLayout);
    return () => media.removeEventListener("change", syncLayout);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread.length]);

  useEffect(() => {
    if (!callActive) return;
    setCallTime(0);
    setCallPaused(false);
  }, [callActive?.name, callActive?.type]);

  useEffect(() => {
    if (!callActive || callPaused) return;
    const iv = setInterval(() => setCallTime((t) => t + 1), 1000);
    return () => clearInterval(iv);
  }, [callActive, callPaused]);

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
    <div className="relative flex h-[calc(100dvh-3.5rem-4rem-env(safe-area-inset-bottom))] lg:h-screen overflow-hidden min-w-0">
      {/* Left pane — chat list. On phones it is the whole screen until a chat opens. */}
      <div
        className={cn(
          "w-full lg:w-72 xl:w-80 border-r border-border bg-surface flex-col shrink-0 min-w-0",
          selectedId ? "hidden lg:flex" : "flex"
        )}
      >
        <div className="p-3 border-b border-border-subtle">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-foreground-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats…"
              className="w-full pl-9 pr-3 py-2 text-sm bg-surface-raised border border-border rounded-xl text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-border-subtle">
          {filteredChats.length === 0 && (
            <div className="px-4 py-10 text-center" role="status">
              <p className="text-sm font-medium text-foreground-primary">No chats found</p>
              <p className="mt-1 text-xs text-foreground-muted">Try a different name or message.</p>
            </div>
          )}
          {filteredChats.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setDraft("");
                setSelectedId(c.id);
              }}
              className={cn(
                "w-full flex items-center gap-3 px-3.5 py-3 hover:bg-surface-raised transition-colors text-left",
                selectedId === c.id && "bg-accent-soft/60"
              )}
            >
              <Avatar name={c.name} src={c.avatar} size="sm" online={c.online} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-foreground-primary truncate">{c.name}</p>
                  <span className="text-[10px] text-foreground-muted shrink-0 ml-2">{c.lastTime}</span>
                </div>
                <p className="text-xs text-foreground-muted truncate mt-0.5">{c.lastMessage}</p>
              </div>
              {c.unread > 0 && (
                <span className="shrink-0 w-5 h-5 rounded-full bg-accent text-white text-[10px] font-bold flex items-center justify-center">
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
          "flex-1 flex-col bg-surface min-w-0",
          selected ? "flex" : "hidden lg:flex"
        )}
      >
        {selected ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-3 border-b border-border bg-surface">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  onClick={() => {
                    setDraft("");
                    setSelectedId(null);
                  }}
                  aria-label="Back to chats"
                  className="lg:hidden p-1.5 rounded-lg hover:bg-surface-raised text-foreground-muted shrink-0"
                >
                  <ArrowLeft size={18} />
                </button>
                <Avatar name={selected.name} src={selected.avatar} size="sm" online={selected.online} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground-primary truncate">{selected.name}</p>
                  <p className="text-xs text-foreground-muted truncate">{selected.online ? "Demo presence" : "Sample contact"}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                {selected.name === "Bloom Boutique" && (
                  <button
                    onClick={() => setAgentOn((value) => !value)}
                    aria-pressed={agentOn}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all",
                      agentOn ? "bg-accent-soft text-accent-text" : "bg-surface-raised text-foreground-muted"
                    )}
                  >
                    <Bot size={14} />
                    {agentOn ? "Rule-based replies on" : "Rule-based replies off"}
                  </button>
                )}
                <button onClick={() => setCallActive({ name: selected.name, type: "voice" })} aria-label="Start demo call timer" className="p-2 rounded-xl hover:bg-surface-raised text-foreground-muted transition-colors">
                  <Phone size={16} />
                </button>
                <button onClick={() => setCallActive({ name: selected.name, type: "video" })} aria-label="Start demo call timer" className="p-2 rounded-xl hover:bg-surface-raised text-foreground-muted transition-colors">
                  <Video size={16} />
                </button>
                <button onClick={() => setEscrowOpen(true)} aria-label="Open payment terms preview" className="flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-xl bg-surface-raised text-foreground-secondary text-xs font-semibold hover:bg-surface border border-border transition-colors">
                  <Sparkles size={12} />
                  <span className="hidden sm:inline">Payment terms</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab(drawerTab ? null : "calendar")}
                  aria-label={drawerTab ? "Close session-only planner" : "Open session-only planner"}
                  aria-expanded={drawerTab !== null}
                  aria-controls="chat-planner-panel"
                  className="p-2 rounded-xl hover:bg-surface-raised text-foreground-muted transition-colors"
                  title="Calendar, notes and reminders — this session only"
                >
                  <CalendarDays size={16} />
                </button>
              </div>
            </div>

            {/* Messages — single scroll surface */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-surface-raised">
              {thread.length === 0 && (
                <div className="flex flex-col items-center justify-center h-full text-center py-12">
                  <div className="w-14 h-14 rounded-2xl bg-accent-soft flex items-center justify-center mb-3">
                    <Send size={22} className="text-accent-text" />
                  </div>
                  <p className="text-sm font-medium text-foreground-primary">Start the conversation</p>
                  <p className="text-xs text-foreground-muted mt-1">Send a message to {selected.name}</p>
                </div>
              )}
              {thread.map((m, i) => (
                <div key={i} className={cn("flex", m.from === "you" ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                      m.from === "you"
                        ? "bg-accent text-white rounded-br-md"
                        : m.from === "bot"
                          ? "bg-success-soft text-foreground-primary border border-success-border rounded-bl-md"
                          : "bg-surface text-foreground-primary border border-border rounded-bl-md shadow-sm"
                    )}
                  >
                    {m.from === "bot" && (
                      <span className="flex items-center gap-1 text-[10px] font-semibold text-success-text mb-1">
                        <Bot size={10} /> Rule-based demo reply
                      </span>
                    )}
                    <p>{m.text}</p>
                    <p className={cn("text-[10px] mt-1", m.from === "you" ? "text-white/60" : "text-foreground-muted")}>{m.time}</p>
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            <div className="px-4 py-3 border-t border-border bg-surface">
              <div className="flex items-center gap-2">
                <button type="button" disabled aria-label="Attachments unavailable" title="Attachments are not available in this demo" className="p-2 rounded-xl text-foreground-muted/50 cursor-not-allowed transition-colors"><Paperclip size={18} /></button>
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && send()}
                  placeholder="Type a message…"
                  className="flex-1 px-4 py-2.5 text-sm bg-surface-raised border border-border rounded-xl text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
                <button type="button" onClick={send} disabled={!draft.trim()} aria-label="Send message" className="p-2.5 rounded-xl bg-accent text-white hover:bg-accent-hover transition-colors disabled:opacity-40">
                  <Send size={16} />
                </button>
              </div>
              <p className="text-[10px] text-foreground-muted mt-1.5 text-center">
                Demo conversation — component-local messages are lost when you leave this screen. No external chat network is connected.
              </p>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-12 bg-surface-raised">
            <div className="w-16 h-16 rounded-2xl bg-accent-soft flex items-center justify-center mb-4">
              <MessageCircle size={28} className="text-accent-text" />
            </div>
            <p className="text-base font-semibold text-foreground-primary">Select a conversation</p>
            <p className="text-sm text-foreground-muted mt-1 max-w-xs">Choose a sample conversation from the list.</p>
          </div>
        )}
      </div>

      {/* Side Drawer: inline on desktop, an overlay sheet on phones. */}
      {drawerTab && (
        <>
          <div
            className="absolute inset-0 z-20 bg-black/35 lg:hidden"
            onClick={closePlanner}
            aria-hidden="true"
          />
          <div
            ref={plannerDialogRef}
            id="chat-planner-panel"
            role={plannerIsMobileDialog ? "dialog" : undefined}
            aria-modal={plannerIsMobileDialog ? true : undefined}
            aria-label="Session-only chat planner"
            tabIndex={-1}
            className="absolute inset-y-0 right-0 z-30 w-[min(20rem,100vw)] border-l border-border bg-surface flex flex-col shadow-2xl lg:static lg:z-auto lg:w-80 lg:shadow-none shrink-0"
          >
          <div className="flex items-center gap-1 px-3 py-2 border-b border-border-subtle">
            {(["calendar", "reminders", "notes"] as const).map((t) => (
              <button key={t} type="button" onClick={() => setDrawerTab(t)} className={cn("flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-all", drawerTab === t ? "bg-accent-soft text-accent-text" : "text-foreground-muted hover:bg-surface-raised")}>
                {t === "calendar" && <Calendar size={13} />}
                {t === "reminders" && <BellRing size={13} />}
                {t === "notes" && <StickyNote size={13} />}
                <span className="capitalize">{t}</span>
              </button>
            ))}
            <button ref={plannerCloseButtonRef} type="button" onClick={closePlanner} aria-label="Close planner" className="p-1.5 rounded-lg hover:bg-surface-raised text-foreground-muted"><X size={14} /></button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {drawerTab === "calendar" && (
              <div className="p-3">
                <div className="flex items-center justify-between mb-3">
                  <button type="button" onClick={() => changeMonth(-1)} aria-label="Previous month" className="p-1.5 rounded-lg hover:bg-surface-raised text-foreground-muted">‹</button>
                  <p className="text-sm font-semibold text-foreground-primary">{monthLabel}</p>
                  <button type="button" onClick={() => changeMonth(1)} aria-label="Next month" className="p-1.5 rounded-lg hover:bg-surface-raised text-foreground-muted">›</button>
                </div>
                <div className="grid grid-cols-7 gap-0.5 mb-3" role="group" aria-label="Choose an event date">
                  {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                    <div key={i} className="text-center text-[10px] font-medium text-foreground-muted py-1" aria-hidden="true">{d}</div>
                  ))}
                  {calDays.map((d, i) => {
                    if (d < 0) return <div key={`e${i}`} className="h-8" />;
                    const evts = events.filter((e) => e.date === dateKey(d));
                    const isSelected = d === safeSelectedCalDay;
                    const isToday = d === today.getDate() && month === today.getMonth() && year === today.getFullYear();
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setSelectedCalDay(d)}
                        aria-pressed={isSelected}
                        className={cn(
                          "min-h-10 rounded-lg flex flex-col items-center justify-center text-xs transition-colors",
                          isSelected
                            ? "bg-accent text-white font-semibold shadow-card"
                            : evts.length > 0
                              ? "bg-accent-soft text-accent-text font-medium hover:bg-accent-soft/80"
                              : "text-foreground-secondary hover:bg-surface-raised",
                          isToday && !isSelected && "ring-1 ring-accent/50"
                        )}
                      >
                        {d}
                        {evts.length > 0 && (
                          <span className="flex gap-0.5 mt-px" aria-label={`${evts.length} events`}>
                            {evts.slice(0, 2).map((e) => <span key={e.id} className={cn("w-1 h-1 rounded-full", isSelected ? "bg-white" : e.tagColor.split(" ")[0])} />)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="border-t border-border-subtle pt-2.5 mb-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-medium text-foreground-muted">Events on {selectedEventDayLabel}</p>
                    <span className="text-[10px] text-foreground-muted">{selectedDayEvents.length}</span>
                  </div>
                  {selectedDayEvents.length === 0 ? (
                    <p className="text-[10px] text-foreground-muted">No events scheduled for this date.</p>
                  ) : (
                    selectedDayEvents.map((ev) => (
                      <div key={ev.id} className="flex items-center gap-2 py-1.5">
                        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", ev.tagColor.split(" ")[0])} />
                        <span className="text-xs text-foreground-primary truncate flex-1">{ev.title}</span>
                        <span className="text-[10px] text-foreground-muted tabular-nums">{ev.time}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className="border-t border-border-subtle pt-2.5">
                  <p className="text-xs font-medium text-foreground-muted mb-2">Add event on {selectedEventDayLabel}</p>
                  <label className="sr-only" htmlFor="chat-event-title">Event title</label>
                  <input id="chat-event-title" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Event title" className="w-full px-3 py-1.5 text-xs border border-border rounded-lg mb-2 text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/20" />
                  <label className="sr-only" htmlFor="chat-event-time">Event time</label>
                  <input id="chat-event-time" type="time" value={evTime} onChange={(e) => setEvTime(e.target.value)} className="w-full px-2 py-1.5 text-xs border border-border rounded-lg text-foreground-primary focus:outline-none focus:ring-2 focus:ring-accent/20" />
                  <div className="flex flex-wrap gap-1.5 mt-2 mb-2" role="group" aria-label="Event category">
                    {TAG_PRESETS.map((t) => (
                      <button key={t.label} type="button" onClick={() => setEvTag(t)} aria-pressed={evTag.label === t.label} className={cn("px-2 py-0.5 rounded-full text-[10px] font-medium border transition-all", evTag.label === t.label ? `${t.color} border-current` : "bg-surface text-foreground-muted border-border hover:bg-surface-raised")}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <button type="button" onClick={addCalendarEvent} disabled={!evTitle.trim()} className="w-full py-1.5 rounded-lg bg-accent text-white text-xs font-semibold hover:bg-accent-hover transition-colors disabled:opacity-40 disabled:hover:bg-accent">
                    Add Event
                  </button>
                </div>
              </div>
            )}
            {drawerTab === "reminders" && (
              <div className="p-3">
                <div className="flex items-center gap-2 mb-3">
                  <input value={remText} onChange={(e) => setRemText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && remText.trim()) { setReminders((prev) => [...prev, { id: `r${Date.now()}`, text: remText.trim(), dueDate: remDate, done: false }]); setRemText(""); } }} aria-label="Reminder text" placeholder="Add a reminder…" className="flex-1 px-3 py-1.5 text-xs border border-border rounded-lg text-foreground-primary placeholder:text-foreground-muted" />
                  <input type="date" value={remDate} onChange={(e) => setRemDate(e.target.value)} aria-label="Reminder due date" className="px-2 py-1.5 text-xs border border-border rounded-lg text-foreground-primary w-28" />
                </div>
                <div className="space-y-1.5">
                  {reminders.map((r) => (
                    <div key={r.id} className="flex items-center gap-2 py-2 px-2 rounded-lg hover:bg-surface-raised">
                      <button type="button" onClick={() => setReminders((prev) => prev.map((x) => x.id === r.id ? { ...x, done: !x.done } : x))} aria-label={`Mark reminder "${r.text}" as ${r.done ? "not done" : "done"}`} aria-pressed={r.done} className={cn("w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-all", r.done ? "bg-success border-success" : "border-border-strong")}>
                        {r.done && <Check size={10} className="text-white" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-xs leading-snug", r.done ? "text-foreground-muted line-through" : "text-foreground-primary")}>{r.text}</p>
                        <p className="text-[10px] text-foreground-muted mt-0.5">Due: {r.dueDate}</p>
                      </div>
                      <button type="button" onClick={() => setReminders((prev) => prev.filter((x) => x.id !== r.id))} aria-label={`Delete reminder "${r.text}"`} className="p-1 rounded hover:bg-surface-raised text-border-strong"><Trash2 size={11} /></button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {drawerTab === "notes" && (
              <div className="p-3">
                <textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} aria-label="Quick note" placeholder="Quick client specs, order details…" rows={3} className="w-full px-3 py-2 text-xs border border-border rounded-xl resize-none text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-1 focus:ring-accent/30 mb-2" />
                <button type="button" onClick={() => { if (!noteText.trim()) return; setNotes((prev) => [{ id: `n${Date.now()}`, text: noteText.trim(), createdAt: "Just now" }, ...prev]); setNoteText(""); }} className="w-full py-1.5 rounded-lg bg-accent text-white text-xs font-semibold hover:bg-accent-hover transition-colors mb-3">
                  Save Note
                </button>
                <div className="space-y-2">
                  {notes.map((n) => (
                    <div key={n.id} className="p-2.5 rounded-lg bg-surface-raised border border-border-subtle">
                      <p className="text-xs text-foreground-primary leading-relaxed">{n.text}</p>
                      <div className="flex items-center justify-between mt-1.5">
                        <p className="text-[10px] text-foreground-muted">{n.createdAt}</p>
                        <button type="button" onClick={() => setNotes((prev) => prev.filter((x) => x.id !== n.id))} aria-label={`Delete note: ${n.text}`} className="text-border-strong hover:text-danger-text"><Trash2 size={10} /></button>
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

      {/* Demo call timer */}
      {callActive && (
        <div className="fixed inset-0 z-[60] bg-black/78 flex items-center justify-center p-4">
          <div
            ref={callDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-call-title"
            aria-describedby="demo-call-description"
            tabIndex={-1}
            className="bg-surface rounded-3xl p-6 text-center w-full max-w-sm shadow-elevated border border-border"
          >
            <Avatar name={callActive.name} src={selected?.avatar ?? null} size="lg" />
            <p id="demo-call-title" className="text-lg font-semibold text-foreground-primary mt-4 font-display">{callActive.name}</p>
            <p className="text-sm text-foreground-muted mt-1">Demo {callActive.type} timer</p>
            <p className="text-3xl font-mono text-foreground-primary mt-4 font-semibold tabular-nums">{formatCallTime(callTime)}</p>
            <p id="demo-call-description" className="text-xs text-foreground-muted mt-3 leading-relaxed">
              No microphone, camera, network connection or call service is used.
              This is a local timer included to demonstrate the call layout.
            </p>
            <div className="flex items-center justify-center gap-3 mt-6">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCallPaused((paused) => !paused)}
                aria-pressed={callPaused}
              >
                {callPaused ? "Resume timer" : "Pause timer"}
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={closeCall}
              >
                End demo
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Payment terms preview */}
      <Modal isOpen={escrowOpen} onClose={() => setEscrowOpen(false)} className="max-w-md">
        <div className="p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-foreground-primary font-display">Payment terms preview</h3>
              <p className="text-xs text-foreground-muted mt-1">
                This is a layout preview only. No payment provider, escrow service,
                invoice or contract is connected or created.
              </p>
            </div>
            <Badge variant="outline">Not live</Badge>
          </div>

          <label htmlFor="escrow-client" className="sr-only">Client or buyer name</label>
          <input id="escrow-client" value={escrowClient} onChange={(e) => setEscrowClient(e.target.value)} placeholder="Client / buyer name" className="mt-4 w-full px-3 py-2 text-sm border border-border rounded-xl text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/20" />
          <p className="text-xs font-medium text-foreground-muted mb-2 mt-4">Sample milestones</p>
          <div className="space-y-2 mb-4">
            {escrowMilestones.map((m, i) => (
              <div key={i} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEscrowMilestones((prev) => prev.map((x, j) => j === i ? { ...x, done: !x.done } : x))}
                  aria-pressed={m.done}
                  aria-label={`Mark milestone ${i + 1} ${m.done ? "complete" : "incomplete"}`}
                  className={cn("w-4 h-4 rounded border-2 flex items-center justify-center shrink-0", m.done ? "bg-success border-success" : "border-border-strong")}
                >
                  {m.done && <Check size={9} className="text-white" />}
                </button>
                <input value={m.title} onChange={(e) => setEscrowMilestones((prev) => prev.map((x, j) => j === i ? { ...x, title: e.target.value } : x))} aria-label={`Milestone ${i + 1} name`} className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-border rounded-lg text-foreground-primary focus:outline-none focus:ring-2 focus:ring-accent/20" />
                <input value={m.amount} onChange={(e) => setEscrowMilestones((prev) => prev.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} inputMode="numeric" aria-label={`Milestone ${i + 1} amount`} placeholder="₹" className="w-20 px-2.5 py-1.5 text-xs border border-border rounded-lg text-foreground-primary text-right focus:outline-none focus:ring-2 focus:ring-accent/20" />
              </div>
            ))}
          </div>
          <p className="text-[10px] text-foreground-muted mb-3">
            Milestones you edit here are temporary interface state and disappear when
            this screen reloads.
          </p>
          <Button
            type="button"
            variant="primary"
            className="w-full"
            onClick={() => setEscrowOpen(false)}
          >
            Close preview
          </Button>
        </div>
      </Modal>
    </div>
  );
}
