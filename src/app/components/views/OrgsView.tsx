"use client";

import { useState } from "react";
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
    color: "from-[#FEE2E2] to-[#FFF1F2]",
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
    color: "from-[#E0E7FF] to-[#EEF2FF]",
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

  const selected = teams.find((t) => t.id === selectedId);

  function createTeam() {
    if (!newName.trim()) return;
    setTeams((prev) => [
      ...prev,
      {
        id: `t${Date.now()}`,
        name: newName.trim(),
        description: newDesc.trim() || "New team workspace",
        memberCount: 1,
        color: "from-[#EEF2FF] to-[#F0FDF4]",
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
    <div className="flex h-[calc(100dvh-3.5rem)] lg:h-screen overflow-hidden min-w-0">
      {/* Team list. On phones it is the whole screen until a team opens. */}
      <div
        className={cn(
          "w-full lg:w-72 xl:w-80 border-r border-slate-200 bg-white flex-col shrink-0 min-w-0",
          selectedId ? "hidden lg:flex" : "flex"
        )}
      >
        <div className="p-3 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0F172A]">Teams</h3>
          <button
            onClick={() => setCreateOpen(true)}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"
          >
            <Plus size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-50">
          {teams.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setSelectedId(t.id);
                setTab("chat");
              }}
              className={cn(
                "w-full flex items-center gap-3 px-3.5 py-3 hover:bg-slate-50 transition-colors text-left",
                selectedId === t.id && "bg-[#EEF2FF]/60"
              )}
            >
              <div
                className={cn(
                  "w-10 h-10 rounded-xl bg-gradient-to-br flex items-center justify-center overflow-hidden shrink-0",
                  t.color
                )}
              >
                <img
                  src={t.icon}
                  alt={t.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[#0F172A] truncate">
                  {t.name}
                </p>
                <p className="text-xs text-slate-500 truncate">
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
          "flex-1 flex-col bg-white min-w-0",
          selected ? "flex" : "hidden lg:flex"
        )}
      >
        {selected ? (
          <>
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-3 border-b border-slate-200 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  onClick={() => setSelectedId(null)}
                  aria-label="Back to teams"
                  className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0"
                >
                  <ArrowLeft size={18} />
                </button>
                <div
                  className={cn(
                    "w-9 h-9 rounded-xl bg-gradient-to-br flex items-center justify-center overflow-hidden shrink-0",
                    selected.color
                  )}
                >
                  <img
                    src={selected.icon}
                    alt={selected.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0F172A] truncate">
                    {selected.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {selected.memberCount} members
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <button
                  onClick={() => setInviteOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EEF2FF] text-[#4F46E5] text-xs font-medium hover:bg-[#E0E7FF] transition-colors"
                >
                  <UserPlus size={13} />
                  Invite
                </button>
                <div className="flex bg-slate-100 rounded-xl p-0.5 ml-1">
                  {(["chat", "members", "updates"] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTab(t)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-xs font-medium transition-all capitalize",
                        tab === t
                          ? "bg-white text-[#4F46E5] shadow-sm"
                          : "text-slate-500 hover:text-slate-700"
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
                          className="text-slate-300 mb-2"
                        />
                        <p className="text-sm text-slate-500">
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
                            <p className="text-xs font-semibold text-[#0F172A]">
                              {m.author}
                            </p>
                            <span className="text-[10px] text-slate-400">
                              {m.time}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700 leading-relaxed">
                            {m.text}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="px-4 py-3 border-t border-slate-200 bg-white">
                    <div className="flex items-center gap-2">
                      <input
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && sendMessage()}
                        placeholder="Message your team…"
                        className="flex-1 px-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
                      />
                      <button
                        onClick={sendMessage}
                        disabled={!draft.trim()}
                        className="p-2.5 rounded-xl bg-[#4F46E5] text-white hover:bg-[#4338CA] transition-colors disabled:opacity-40"
                      >
                        <Send size={16} />
                      </button>
                    </div>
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
                        className="flex items-center gap-3 p-3 rounded-xl hover:bg-slate-50 transition-colors"
                      >
                        <Avatar
                          name={m.name}
                          src={m.avatar}
                          size="sm"
                          online={m.online}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[#0F172A]">
                            {m.name}
                          </p>
                          <p className="text-xs text-slate-500 capitalize">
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
                    <p className="text-sm text-slate-500 text-center py-8">
                      No updates yet
                    </p>
                  )}
                  {selected.updates.map((u) => (
                    <Card key={u.id} className="p-4">
                      <div className="flex items-start justify-between mb-1">
                        <p className="text-sm font-semibold text-[#0F172A]">
                          {u.title}
                        </p>
                        <span className="text-[10px] text-slate-400 shrink-0 ml-2">
                          {u.time}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed mb-1.5">
                        {u.body}
                      </p>
                      <p className="text-[10px] text-slate-400">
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
            <div className="w-16 h-16 rounded-2xl bg-[#EEF2FF] flex items-center justify-center mb-4">
              <Users size={28} className="text-[#4F46E5]" />
            </div>
            <p className="text-base font-semibold text-[#0F172A]">
              Select a team workspace
            </p>
            <p className="text-sm text-slate-500 mt-1 max-w-xs">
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
          <h3 className="text-lg font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif] mb-4">
            Create Team
          </h3>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Team name"
            className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 mb-3"
          />
          <textarea
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Description (optional)"
            rows={2}
            className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl resize-none text-[#0F172A] placeholder:text-slate-400 mb-4"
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
          <h3 className="text-lg font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif] mb-4">
            Invite to {selected?.name}
          </h3>
          <input
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="Email address or handle"
            className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 mb-2"
          />
          <p className="text-[10px] text-slate-400 mb-4">
            Invites are a preview. No email is sent and no member is added in this
            local demo.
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
