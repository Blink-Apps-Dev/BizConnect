"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MessageSquare, Send, X } from "lucide-react";
import type { Comment } from "@/app/data/mockData";
import { Avatar } from "@/components/ui";
import { MAX_FEED_COMMENT_LENGTH } from "@/lib/community/feed";
import { cn } from "@/lib/utils";

interface CommentsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  authorName: string;
  excerpt: string;
  comments: Comment[];
  onSubmit: (body: string) => boolean;
}

export function CommentsDrawer({
  isOpen,
  onClose,
  authorName,
  excerpt,
  comments,
  onSubmit,
}: CommentsDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    returnFocusRef.current = document.activeElement;
    closeButtonRef.current?.focus();
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;

      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;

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
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) return;
    setDraft("");
    setError("");
    const previous = returnFocusRef.current;
    if (previous instanceof HTMLElement) previous.focus();
  }, [isOpen]);

  function submit() {
    if (!onSubmit(draft)) {
      setError(
        `Write something between 1 and ${MAX_FEED_COMMENT_LENGTH} characters.`
      );
      return;
    }
    setDraft("");
    setError("");
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[70]">
          <motion.button
            type="button"
            aria-label="Close comments"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/72"
          />

          <motion.aside
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Comments on ${authorName}'s post`}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 280 }}
            className="absolute inset-y-0 right-0 flex h-full w-full max-w-[28rem] flex-col border-l border-border bg-surface shadow-floating"
          >
            <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-accent-text">
                  <MessageSquare size={14} aria-hidden="true" />
                  Comments
                </p>
                <h2 className="mt-1 truncate text-base font-bold text-foreground-primary">
                  {authorName}
                </h2>
                <p className="mt-0.5 line-clamp-1 text-xs text-foreground-muted">
                  {excerpt}
                </p>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Close comments panel"
                className="-mr-1 rounded-xl p-2 text-foreground-muted transition-colors hover:bg-surface-raised hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              >
                <X size={18} />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              {comments.length === 0 ? (
                <div className="mt-12 text-center">
                  <MessageSquare
                    size={24}
                    className="mx-auto text-foreground-faint"
                    aria-hidden="true"
                  />
                  <p className="mt-3 text-sm font-semibold text-foreground-primary">
                    No comments yet
                  </p>
                  <p className="mt-1 text-xs text-foreground-muted">
                    Be the first to reply in this demo workspace.
                  </p>
                </div>
              ) : (
                <ul className="space-y-4">
                  {comments.map((comment) => (
                    <li key={comment.id} className="flex gap-3">
                      <Avatar name={comment.author} src={comment.avatar} size="sm" />
                      <div className="min-w-0 flex-1 rounded-2xl border border-border bg-surface-raised px-3 py-2.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="truncate text-sm font-semibold text-foreground-primary">
                            {comment.author}
                          </p>
                          <time className="shrink-0 text-[10px] text-foreground-faint">
                            {comment.time}
                          </time>
                        </div>
                        <p className="mt-1 break-words text-sm leading-relaxed text-foreground-secondary">
                          {comment.text}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <footer className="shrink-0 border-t border-border bg-surface px-5 py-4">
              <div className="flex items-end gap-2">
                <input
                  value={draft}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    if (error) setError("");
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  aria-label={`Comment on ${authorName}'s post`}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "comments-drawer-error" : undefined}
                  maxLength={MAX_FEED_COMMENT_LENGTH}
                  placeholder="Write a comment…"
                  className={cn(
                    "min-w-0 flex-1 rounded-xl border bg-surface-sunken px-3 py-2.5 text-sm text-foreground-primary placeholder:text-foreground-faint",
                    "focus:outline-none focus:ring-2 focus:ring-accent/30",
                    error ? "border-danger focus:border-danger" : "border-border"
                  )}
                />
                <button
                  type="button"
                  onClick={submit}
                  disabled={!draft.trim()}
                  aria-label="Post comment"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-white transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 disabled:opacity-40"
                >
                  <Send size={16} />
                </button>
              </div>
              {error && (
                <p id="comments-drawer-error" className="mt-2 text-xs text-danger-text">
                  {error}
                </p>
              )}
              <p className="mt-2 text-[10px] leading-relaxed text-foreground-faint">
                Saved in this browser for this demo account. Replies stay flat in the current demo data.
              </p>
            </footer>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
