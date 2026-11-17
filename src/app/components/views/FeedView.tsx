"use client";

import { useState } from "react";
import { Heart, MessageCircle, Send, Bookmark, MoreHorizontal, X } from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";
import { Avatar, Card } from "@/components/ui";
import { STORIES, POSTS, SEED_COMMENTS } from "@/app/data/mockData";
import {
  commentsForPost,
  localCommentCount,
} from "@/lib/community/feed";

export function FeedView() {
  const {
    setActiveView,
    searchQuery,
    feedComments,
    communityScopeId,
    addFeedComment,
  } = useApp();
  const [likes, setLikes] = useState<Record<string, boolean>>({});
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>({});
  const [commentDrawers, setCommentDrawers] = useState<Record<string, boolean>>({});
  const [shareDrawers, setShareDrawers] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  function submitComment(postId: string) {
    const body = commentDrafts[postId] ?? "";
    if (!addFeedComment(postId, body)) return;
    setCommentDrafts((prev) => ({ ...prev, [postId]: "" }));
  }

  const filtered = POSTS.filter((p) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.caption.toLowerCase().includes(q) ||
      p.authorHandle.toLowerCase().includes(q) ||
      p.hashtags.some((h) => h.toLowerCase().includes(q))
    );
  });

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      {/* Stories */}
      <div className="flex gap-3 mb-6 overflow-x-auto pb-1 scrollbar-none">
        {STORIES.map((s) => (
          <button key={s.id} className="flex flex-col items-center gap-1.5 shrink-0">
            <div className={cn("w-16 h-16 rounded-full p-0.5", s.viewed ? "bg-slate-200" : "bg-gradient-to-br from-[#4F46E5] to-[#10B981]")}>
              <div className="w-full h-full rounded-full overflow-hidden bg-white p-0.5">
                <img src={s.avatar} alt={s.name} className="w-full h-full rounded-full object-cover" />
              </div>
            </div>
            <span className="text-[10px] text-slate-600 truncate w-16 text-center">{s.name}</span>
          </button>
        ))}
      </div>

      {/* Posts */}
      <div className="space-y-5">
        {filtered.map((post) => {
          const seedComments = SEED_COMMENTS[post.id] ?? [];
          const postComments = commentsForPost(
            post.id,
            seedComments,
            feedComments,
            communityScopeId
          );
          const totalComments =
            post.comments +
            localCommentCount(feedComments, post.id, communityScopeId);
          return (
            <Card key={post.id} className="overflow-hidden">
              {/* Author row */}
              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-3">
                  <Avatar name={post.authorName} src={post.authorAvatar} size="sm" />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-[#0F172A]">{post.authorName}</p>
                      {post.verified && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="#4F46E5" className="shrink-0">
                          <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">{post.authorRole} · {post.timeAgo}</p>
                  </div>
                </div>
                <button className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"><MoreHorizontal size={16} /></button>
              </div>

              {/* Image/Video */}
              <div className="relative">
                <img src={post.mediaUrl} alt={post.mediaLabel} className="w-full h-64 sm:h-80 object-cover" />
                {post.mediaKind === "video" && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-14 h-14 rounded-full bg-white/90 flex items-center justify-center shadow-lg">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="#0F172A"><polygon points="5 3 19 12 5 21 5 3" /></svg>
                    </div>
                  </div>
                )}
                {post.priceBadge && (
                  <span className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-white/95 text-[#0F172A] text-sm font-bold shadow-sm">
                    {post.priceBadge}
                  </span>
                )}
              </div>

              {/* Action bar */}
              <div className="flex items-center justify-between px-4 py-2.5">
                <div className="flex items-center gap-3">
                  <button onClick={() => setLikes((prev) => ({ ...prev, [post.id]: !prev[post.id] }))} className="transition-transform active:scale-90">
                    <Heart size={20} className={cn(likes[post.id] ? "text-[#EF4444] fill-[#EF4444]" : "text-slate-600")} />
                  </button>
                  <button onClick={() => setCommentDrawers((prev) => ({ ...prev, [post.id]: !prev[post.id] }))}>
                    <MessageCircle size={20} className="text-slate-600" />
                  </button>
                  <button onClick={() => setShareDrawers((prev) => ({ ...prev, [post.id]: !prev[post.id] }))}>
                    <Send size={20} className="text-slate-600" />
                  </button>
                </div>
                <button onClick={() => setBookmarks((prev) => ({ ...prev, [post.id]: !prev[post.id] }))}>
                  <Bookmark size={20} className={cn(bookmarks[post.id] ? "text-[#0F172A] fill-[#0F172A]" : "text-slate-600")} />
                </button>
              </div>

              {/* Likes */}
              <div className="px-4 pb-1">
                <p className="text-sm font-semibold text-[#0F172A]">{(post.likes + (likes[post.id] ? 1 : 0)).toLocaleString()} likes</p>
              </div>

              {/* Caption */}
              <div className="px-4 pb-3">
                <p className="text-sm text-[#0F172A] leading-relaxed">
                  <span className="font-semibold mr-1.5">{post.authorHandle}</span>
                  {post.caption}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {post.hashtags.map((h) => (
                    <span key={h} className="text-xs text-[#4F46E5] font-medium">#{h}</span>
                  ))}
                </div>
              </div>

              {/* Comment drawer */}
              {commentDrawers[post.id] && (
                <div className="border-t border-slate-100 bg-[#F8FAFC] px-4 py-3">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs font-semibold text-slate-500">Comments ({totalComments})</p>
                    <button onClick={() => setCommentDrawers((prev) => ({ ...prev, [post.id]: false }))}>
                      <X size={14} className="text-slate-400" />
                    </button>
                  </div>
                  <div className="space-y-2.5 mb-3">
                    {postComments.map((c) => (
                      <div key={c.id} className="flex items-start gap-2.5">
                        <Avatar name={c.author} src={c.avatar} size="xs" />
                        <div>
                          <p className="text-xs text-[#0F172A]"><span className="font-semibold">{c.author}</span> {c.text}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">{c.time}</p>
                        </div>
                      </div>
                    ))}
                    {postComments.length === 0 && <p className="text-xs text-slate-400 text-center py-4">No comments yet</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      value={commentDrafts[post.id] ?? ""}
                      onChange={(e) =>
                        setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          submitComment(post.id);
                        }
                      }}
                      placeholder="Add a comment…"
                      aria-label={`Comment on ${post.authorName}'s post`}
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
                    />
                    <button
                      onClick={() => submitComment(post.id)}
                      disabled={!(commentDrafts[post.id] ?? "").trim()}
                      aria-label="Post comment"
                      className="p-1.5 rounded-lg bg-[#4F46E5] text-white disabled:opacity-40"
                    >
                      <Send size={12} />
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-2">
                    Comments are saved in this browser only.
                  </p>
                </div>
              )}

              {/* Share-to-chat drawer */}
              {shareDrawers[post.id] && (
                <div className="border-t border-slate-100 bg-[#F8FAFC] px-4 py-3">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs font-semibold text-slate-500">Share to chat</p>
                    <button onClick={() => setShareDrawers((prev) => ({ ...prev, [post.id]: false }))}>
                      <X size={14} className="text-slate-400" />
                    </button>
                  </div>
                  <div className="flex gap-2">
                    {["Maya Codes", "Sam Founder", "UrbanCart"].map((name) => (
                      <button key={name} onClick={() => { setShareDrawers((prev) => ({ ...prev, [post.id]: false })); setActiveView("chat"); }} className="flex flex-col items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-[#EEF2FF] transition-colors">
                        <Avatar name={name} src={null} size="xs" />
                        <span className="text-[10px] text-[#0F172A] font-medium">{name.split(" ")[0]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-16">
          <p className="text-sm font-medium text-[#0F172A]">No posts found</p>
          <p className="text-xs text-slate-500 mt-1">Try a different search term</p>
        </div>
      )}
    </div>
  );
}
