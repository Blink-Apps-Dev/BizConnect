"use client";

import { useEffect, useRef, useState } from "react";
import {
  Users,
  Plus,
  Settings,
  MessageCircle,
  Send,
  UserPlus,
  Bell,
  ChevronRight,
  X,
  ArrowLeft,
} from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";
import { Card, Button, Avatar, Badge, Modal } from "@/components/ui";

/* ------------------------------------------------------------------ */
/* Mock data                                                           */
/* ------------------------------------------------------------------ */

type TeamMember = {
  id: string;
  name: string;
  avatar: string;
  role: "owner" | "admin" | "member";
  online: boolean;
};

type TeamMessage = {
  id: string;
  author: string;
  authorAvatar: string;
  text: string;
  time: string;
};

type TeamUpdate = {
  id: string;
  title: string;
  body: string;
  time: string;
  author: string;
};

type Team = {
  id: string;
  name: string;
  description: string;
  memberCount: number;
  color: string;
  icon: string;
  members: TeamMember[];
  messages: TeamMessage[];
  updates: TeamUpdate[];
};

const INITIAL_TEAMS: Team[] = [
  {
    id: "t1",
    name: "Bloom Boutique Ops",
    description: "Store operations, inventory, and customer support",
    memberCount: 5,
    color: "from-danger-soft to-danger-soft",
    icon: "https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=96&h=96&fit=crop&crop=face&q=80",
    members: [
      { id: "m1", name: "Alex Retail", avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=96&h=96&fit=crop&crop=face&q=80", role: "owner", online: true },
      { id: "m2", name: "Sam Founder", avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=96&h=96&fit=crop&crop=face&q=80", role: "admin", online: true },
      { id: "m3", name: "Maya Codes", avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=96&h=96&fit=crop&crop=face&q=80", role: "member", online: false },
      { id: "m4", name: "Nora Chen", avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=96&h=96&fit=crop&crop=face&q=80", role: "member", online: true },
      { id: "m5", name: "Ravi Patel", avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=96&h=96&fit=crop&crop=face&q=80", role: "member", online: false },
    ],
    messages: [
      { id: "tm1", author: "Sam Founder", authorAvatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=96&h=96&fit=crop&crop=face&q=80", text: "Flash sale banner is live on the storefront", time: "10:30 AM" },
      { id: "tm2", author: "Nora Chen", authorAvatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=96&h=96&fit=crop&crop=face&q=80", text: "Inventory count for Summer Floral: 42 units remaining", time: "11:15 AM" },
      { id: "tm3", author: "Alex Retail", authorAvatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=96&h=96&fit=crop&crop=face&q=80", text: "Great work team! Let's keep the momentum going 🚀", time: "11:45 AM" },
    ],
    updates: [
      { id: "u1", title: "Store Holiday Reminder", body: "Shop will be closed on Sep 25 for inventory audit. All online orders continue as normal.", time: "2h ago", author: "Alex Retail" },
      { id: "u2", title: "New Product Drop", body: "Fall collection launching next week. Prep product photos and descriptions by Friday.", time: "5h ago", author: "Sam Founder" },
    ],
  },
  {
    id: "t2",
    name: "Dev Squad",
    description: "App development, code reviews, and sprint planning",
    memberCount: 3,
    color: "from-surface-raised to-surface-raised",
    icon: "https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=96&h=96&fit=crop&crop=face&q=80",
    members: [
      { id: "m6", name: "Maya Codes", avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=96&h=96&fit=crop&crop=face&q=80", role: "owner", online: true },
      { id: "m7", name: "Sam Founder", avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=96&h=96&fit=crop&crop=face&q=80", role: "member", online: true },
      { id: "m8", name: "Ravi Patel", avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=96&h=96&fit=crop&crop=face&q=80", role: "member", online: false },
    ],
    messages: [
      { id: "tm4", author: "Maya Codes", authorAvatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=96&h=96&fit=crop&crop=face&q=80", text: "PR #142 is ready for review — the new chat UI components", time: "9:00 AM" },
      { id: "tm5", author: "Sam Founder", authorAvatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=96&h=96&fit=crop&crop=face&q=80", text: "Looks clean! Approved ✅", time: "9:45 AM" },
    ],
    updates: [
      { id: "u3", title: "Sprint 14 Kickoff", body: "Focus: AI chat integration, marketplace search, and mobile nav polish. Standup daily at 10 AM.", time: "1d ago", author: "Maya Codes" },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* OrgsView                                                           */
/* ------------------------------------------------------------------ */

export function OrgsView() {
  const [teams, setTeams] = useState(INITIAL_TEAMS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<"chat" | "members" | "updates">("chat");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [draft, setDraft] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const selected = teams.find((t) => t.id === selectedId);
  const messageCount = selected?.messages.length ?? 0;

  useEffect(() => {
    setDraft("");
  }, [selectedId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selectedId, messageCount, tab]);

  function createTeam() {
    if (!newName.trim()) return;
    setTeams((prev) => [
      ...prev,
      {
        id: `t${Date.now()}`,
        name: newName.trim(),
        description: newDesc.trim() || "New team workspace",
        memberCount: 1,
        color: "from-surface-raised to-surface-raised",
        icon: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=96&h=96&fit=crop&crop=face&q=80",
        members: [
          { id: "me", name: "You", avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=96&h=96&fit=crop&crop=face&q=80", role: "owner", online: true },
        ],
        messages: [],
        updates: [],
      },
    ]);
    setNewName("");
    setNewDesc("");
    setCreateOpen(false);
  }

  function sendMessage() {
    if (!draft.trim() || !selectedId) return;
    const msg: TeamMessage = {
      id: `tm${Date.now()}`,
      author: "You",
      authorAvatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=96&h=96&fit=crop&crop=face&q=80",
      text: draft.trim(),
      time: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
    };
    setTeams((prev) =>
      prev.map((t) =>
        t.id === selectedId
          ? { ...t, messages: [...t.messages, msg] }
          : t
      )
    );
    setDraft("");
  }

  return (
    <div className="flex h-[calc(100dvh-3.5rem-4rem-env(safe-area-inset-bottom))] lg:h-screen overflow-hidden min-w-0">
      {/* Team list. On phones it is the whole screen until a team opens. */}
      <div
        className={cn(
          "w-full lg:w-72 xl:w-80 border-r border-border bg-surface flex-col shrink-0 min-w-0",
          selectedId ? "hidden lg:flex" : "flex"
        )}
      >
        <div className="p-3 border-b border-border-subtle flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground-primary">Teams</h3>
            <p className="text-[10px] text-foreground-muted mt-0.5">Sample demo · session only</p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            aria-label="Create demo team"
            className="p-1.5 rounded-lg hover:bg-surface-raised text-foreground-muted"
          >
            <Plus size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-border-subtle">
          {teams.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setDraft("");
                setSelectedId(t.id);
                setTab("chat");
              }}
              className={cn(
                "w-full flex items-center gap-3 px-3.5 py-3 hover:bg-surface-raised transition-colors text-left",
                selectedId === t.id && "bg-accent-soft/60"
              )}
            >
              <div className="w-10 h-10 rounded-xl border border-border bg-surface-raised overflow-hidden shrink-0">
                <img
                  src={t.icon}
                  alt={t.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground-primary truncate">
                  {t.name}
                </p>
                <p className="text-xs text-foreground-muted truncate">
                  {t.memberCount} members · {t.description}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Team detail */}
      <div
        className={cn(
          "flex-1 flex-col bg-surface min-w-0",
          selected ? "flex" : "hidden lg:flex"
        )}
      >
        {selected ? (
          <>
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-3 border-b border-border bg-surface">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setDraft("");
                    setSelectedId(null);
                  }}
                  aria-label="Back to teams"
                  className="lg:hidden p-1.5 rounded-lg hover:bg-surface-raised text-foreground-muted shrink-0"
                >
                  <ArrowLeft size={18} />
                </button>
                <div className="w-9 h-9 rounded-xl border border-border bg-surface-raised overflow-hidden shrink-0">
                  <img
                    src={selected.icon}
                    alt={selected.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground-primary truncate">
                    {selected.name}
                  </p>
                  <p className="text-xs text-foreground-muted">
                    {selected.memberCount} members
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <button
                  onClick={() => setInviteOpen(true)}
                  aria-haspopup="dialog"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-raised text-foreground-secondary text-xs font-medium border border-border hover:bg-surface transition-colors"
                >
                  <UserPlus size={13} />
                  Invite preview
                </button>
                <div className="flex bg-surface-raised rounded-xl p-0.5 ml-1">
                  {(["chat", "members", "updates"] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTab(t)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-xs font-medium transition-all capitalize",
                        tab === t
                          ? "bg-surface text-accent-text shadow-sm"
                          : "text-foreground-muted hover:text-foreground-secondary"
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto">
              {/* Chat tab */}
              {tab === "chat" && (
                <div className="flex flex-col h-full">
                  <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
                    {selected.messages.length === 0 && (
                      <div className="flex flex-col items-center justify-center h-full text-center py-12">
                        <MessageCircle
                          size={24}
                          className="text-border-strong mb-2"
                        />
                        <p className="text-sm text-foreground-muted">
                          No messages yet. Start the conversation!
                        </p>
                      </div>
                    )}
                    {selected.messages.map((m) => (
                      <div key={m.id} className="flex items-start gap-2.5">
                        <Avatar
                          name={m.author}
                          src={m.authorAvatar}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2">
                            <p className="text-xs font-semibold text-foreground-primary">
                              {m.author}
                            </p>
                            <span className="text-[10px] text-foreground-muted">
                              {m.time}
                            </span>
                          </div>
                          <p className="text-sm text-foreground-secondary leading-relaxed">
                            {m.text}
                          </p>
                        </div>
                      </div>
                    ))}
                    <div ref={messagesEndRef} />
                  </div>
                  <div className="px-4 py-3 border-t border-border bg-surface">
                    <div className="flex items-center gap-2">
                      <input
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && sendMessage()}
                        placeholder="Message your team…"
                        className="flex-1 px-4 py-2.5 text-sm bg-surface-raised border border-border rounded-xl text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/20"
                      />
                      <button
                        type="button"
                        onClick={sendMessage}
                        disabled={!draft.trim()}
                        aria-label="Send team message"
                        className="p-2.5 rounded-xl bg-accent text-white hover:bg-accent-hover transition-colors disabled:opacity-40"
                      >
                        <Send size={16} />
                      </button>
                    </div>
                    <p className="text-[10px] text-foreground-muted mt-1.5 text-center">
                      Demo team chat — component-local messages are lost when you leave this screen; no notification or external message is sent.
                    </p>
                  </div>
                </div>
              )}

              {/* Members tab */}
              {tab === "members" && (
                <div className="p-4">
                  <div className="space-y-2">
                    {selected.members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center gap-3 p-3 rounded-xl hover:bg-surface-raised transition-colors"
                      >
                        <Avatar
                          name={m.name}
                          src={m.avatar}
                          size="sm"
                          online={m.online}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground-primary">
                            {m.name}
                          </p>
                          <p className="text-xs text-foreground-muted capitalize">
                            {m.role}
                          </p>
                        </div>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {m.role}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Updates tab */}
              {tab === "updates" && (
                <div className="p-4 space-y-3">
                  {selected.updates.length === 0 && (
                    <p className="text-sm text-foreground-muted text-center py-8">
                      No updates yet
                    </p>
                  )}
                  {selected.updates.map((u) => (
                    <Card key={u.id} className="p-4">
                      <div className="flex items-start justify-between mb-1">
                        <p className="text-sm font-semibold text-foreground-primary">
                          {u.title}
                        </p>
                        <span className="text-[10px] text-foreground-muted shrink-0 ml-2">
                          {u.time}
                        </span>
                      </div>
                      <p className="text-xs text-foreground-secondary leading-relaxed mb-1.5">
                        {u.body}
                      </p>
                      <p className="text-[10px] text-foreground-muted">
                        Posted by {u.author}
                      </p>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
            <div className="w-16 h-16 rounded-2xl bg-accent-soft flex items-center justify-center mb-4">
              <Users size={28} className="text-accent-text" />
            </div>
            <p className="text-base font-semibold text-foreground-primary">
              Select a team workspace
            </p>
            <p className="text-sm text-foreground-muted mt-1 max-w-xs">
              Collaborate with your team through shared chats, updates, and member management
            </p>
          </div>
        )}
      </div>

      {/* Create Team Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        maxWidth="sm"
      >
        <div className="p-6">
          <h3 className="text-lg font-bold text-foreground-primary font-display mb-1">
            Create demo team
          </h3>
          <p className="text-[11px] text-foreground-muted mb-4">
            The team is added to this screen for the current session. No workspace,
            account or invitation is created.
          </p>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Team name"
            className="w-full px-3 py-2.5 text-sm border border-border rounded-xl text-foreground-primary placeholder:text-foreground-muted mb-3"
          />
          <textarea
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Description (optional)"
            rows={2}
            className="w-full px-3 py-2.5 text-sm border border-border rounded-xl resize-none text-foreground-primary placeholder:text-foreground-muted mb-4"
          />
          <div className="flex gap-2">
            <Button
              variant="primary"
              className="flex-1"
              onClick={createTeam}
              disabled={!newName.trim()}
            >
              Create Team
            </Button>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>

      {/* Invite Modal */}
      <Modal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        maxWidth="sm"
      >
        <div className="p-6">
          <h3 className="text-lg font-bold text-foreground-primary font-display mb-1">
            Invite preview
          </h3>
          <input
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="Email address or handle"
            className="w-full px-3 py-2.5 text-sm border border-border rounded-xl text-foreground-primary placeholder:text-foreground-muted mb-2"
          />
          <p className="text-[10px] text-foreground-muted mb-4">
            {selected?.name ?? "This team"} · Invites are a preview. No email is sent and no member is added.
          </p>
          <Button
            variant="primary"
            className="w-full"
            onClick={() => {
              setInviteOpen(false);
              setInviteEmail("");
            }}
          >
            Close
          </Button>
        </div>
      </Modal>
    </div>
  );
}
