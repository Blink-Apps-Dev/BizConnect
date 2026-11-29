"use client";

import { useState } from "react";
import {
  Bookmark,
  Heart,
  MapPin,
  MessageCircle,
} from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";
import { Avatar, Card } from "@/components/ui";
import { CommentsDrawer } from "@/app/components/feed/CommentsDrawer";
import { POSTS, SEED_COMMENTS } from "@/app/data/mockData";
import {
  commentsForPost,
  MAX_FEED_COMMENT_LENGTH,
} from "@/lib/community/feed";

export function FeedView() {
  const {
    searchQuery,
    feedComments,
    communityScopeId,
    addFeedComment,
  } = useApp();
  const [likes, setLikes] = useState<Record<string, boolean>>({});
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>({});
  const [openPostId, setOpenPostId] = useState<string | null>(null);

  const filtered = POSTS.filter((p) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.caption.toLowerCase().includes(q) ||
      p.authorHandle.toLowerCase().includes(q) ||
      p.hashtags.some((h) => h.toLowerCase().includes(q))
    );
  });
  const openPost = filtered.find((post) => post.id === openPostId) ?? null;
  const openPostComments = openPost
    ? commentsForPost(
        openPost.id,
        SEED_COMMENTS[openPost.id] ?? [],
        feedComments,
        communityScopeId
      )
    : [];

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-5 sm:py-7">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-text">
            Community
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground-primary">
            Business feed
          </h1>
        </div>
        <p className="text-xs text-foreground-muted">
          {filtered.length} demo {filtered.length === 1 ? "post" : "posts"}
        </p>
      </div>

      <div className="space-y-4">
        {filtered.map((post) => {
          const visibleComments = commentsForPost(
            post.id,
            SEED_COMMENTS[post.id] ?? [],
            feedComments,
            communityScopeId
          );
          const isLiked = Boolean(likes[post.id]);
          const isBookmarked = Boolean(bookmarks[post.id]);

          return (
            <Card key={post.id} className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={post.authorName} src={post.authorAvatar} size="sm" />
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-foreground-primary">
                        {post.authorName}
                      </p>
                      {post.verified && (
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          className="shrink-0 text-accent-text"
                          aria-label="Verified demo account"
                          role="img"
                        >
                          <path d="m9 12 2 2 4-4" />
                          <circle cx="12" cy="12" r="9" />
                        </svg>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-foreground-muted">
                      {post.authorRole} · {post.timeAgo}
                    </p>
                  </div>
                </div>
              </div>

              <div className="relative bg-surface-sunken">
                <img
                  src={post.mediaUrl}
                  alt={post.mediaLabel}
                  width="1024"
                  height="640"
                  className="h-56 w-full object-cover sm:h-72"
                />
                <span className="absolute left-3 top-3 rounded-full border border-border bg-black/65 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-foreground-secondary">
                  {post.mediaKind === "video"
                    ? "Static demo media"
                    : "Demo media"}
                </span>
                {post.priceBadge && (
                  <span className="absolute bottom-3 right-3 rounded-lg border border-border bg-surface/92 px-3 py-1.5 text-xs font-bold text-foreground-primary shadow-card sm:text-sm">
                    {post.priceBadge}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between px-4 pb-2 pt-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={isLiked}
                    aria-label={isLiked ? `Unlike ${post.authorName}'s post` : `Like ${post.authorName}'s post`}
                    onClick={() =>
                      setLikes((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                    }
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 active:scale-[0.97]",
                      isLiked
                        ? "bg-danger-soft text-danger-text"
                        : "text-foreground-muted hover:bg-surface-raised hover:text-foreground-primary"
                    )}
                  >
                    <Heart size={16} className={cn(isLiked && "fill-current")} />
                    {(post.likes + (isLiked ? 1 : 0)).toLocaleString()}
                  </button>

                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={openPostId === post.id}
                    aria-label={`Open comments for ${post.authorName}'s post`}
                    onClick={() => setOpenPostId(post.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-foreground-muted transition-colors hover:bg-surface-raised hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                  >
                    <MessageCircle size={16} />
                    {visibleComments.length}
                  </button>
                </div>

                <button
                  type="button"
                  aria-pressed={isBookmarked}
                  aria-label={isBookmarked ? `Remove ${post.authorName}'s post from saved demo items` : `Save ${post.authorName}'s post for this demo session`}
                  onClick={() =>
                    setBookmarks((prev) => ({
                      ...prev,
                      [post.id]: !prev[post.id],
                    }))
                  }
                  className={cn(
                    "rounded-xl p-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                    isBookmarked
                      ? "bg-accent-soft text-accent-text"
                      : "text-foreground-muted hover:bg-surface-raised hover:text-foreground-primary"
                  )}
                >
                  <Bookmark size={17} className={cn(isBookmarked && "fill-current")} />
                </button>
              </div>

              <div className="px-4 pb-4">
                <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground-secondary">
                  <span className="mr-1.5 font-semibold text-foreground-primary">
                    {post.authorHandle}
                  </span>
                  {post.caption}
                </p>

                {post.location && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-foreground-muted">
                    <MapPin size={13} aria-hidden="true" />
                    {post.location}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap gap-x-2 gap-y-1">
                  {post.hashtags.map((hashtag) => (
                    <span
                      key={hashtag}
                      className="text-xs font-medium text-accent-text"
                    >
                      {hashtag}
                    </span>
                  ))}
                </div>

                <p className="mt-3 text-[10px] text-foreground-faint">
                  Likes and bookmarks are demo-only and disappear on refresh. Comments save {MAX_FEED_COMMENT_LENGTH} characters to this browser.
                </p>
              </div>
            </Card>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <Card className="mt-6 px-6 py-12 text-center">
          <MessageCircle size={24} className="mx-auto text-foreground-faint" />
          <p className="mt-3 text-sm font-semibold text-foreground-primary">
            No posts match “{searchQuery}”
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            Clear the header search to return to the demo feed.
          </p>
        </Card>
      )}

      <CommentsDrawer
        isOpen={Boolean(openPost)}
        onClose={() => setOpenPostId(null)}
        authorName={openPost?.authorName ?? "this post"}
        excerpt={openPost?.caption ?? ""}
        comments={openPostComments}
        onSubmit={(body) =>
          Boolean(openPost && addFeedComment(openPost.id, body))
        }
      />
    </div>
  );
}
