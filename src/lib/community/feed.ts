/**
 * Community feed comments.
 *
 * The feed's seed comments remain in `mockData`; anything the owner writes is
 * stored as a local record next to the rest of the app's state. A record is
 * scoped to the active account so switching to another store page never shows
 * somebody else's local comments.
 */
import type { Comment } from "../../app/data/mockData";
import { formatRelative } from "../domain/format";

export const MAX_FEED_COMMENT_LENGTH = 400;

/**
 * A locally recorded comment.
 *
 * `time` is deliberately not stored: the relative label is derived from
 * `createdAt` when the comment is rendered, so "just now" never becomes a
 * stale "just now" a day later.
 */
export interface FeedCommentRecord extends Omit<Comment, "time"> {
  postId: string;
  /** Persona or store page that wrote the comment. */
  ownerId: string;
  createdAt: string;
}

export interface CreateFeedCommentInput {
  id: string;
  postId: string;
  ownerId: string;
  author: string;
  avatar: string;
  body: string;
  createdAt: string;
}

/** Returns null for a blank/oversized body instead of saving junk. */
export function createFeedComment(
  input: CreateFeedCommentInput
): FeedCommentRecord | null {
  const text = input.body.trim().slice(0, MAX_FEED_COMMENT_LENGTH);
  if (!input.postId.trim() || !input.ownerId.trim() || !input.author.trim()) return null;
  if (!text) return null;

  return {
    id: input.id,
    postId: input.postId,
    ownerId: input.ownerId,
    author: input.author,
    avatar: input.avatar,
    text,
    createdAt: input.createdAt,
  };
}

export function toFeedComment(record: FeedCommentRecord): Comment {
  return {
    id: record.id,
    author: record.author,
    avatar: record.avatar,
    text: record.text,
    time: formatRelative(record.createdAt),
  };
}

/** Local comments for one post, oldest first, for the active account only. */
export function localCommentsForPost(
  records: FeedCommentRecord[],
  postId: string,
  ownerId: string
): FeedCommentRecord[] {
  return records
    .filter((record) => record.postId === postId && record.ownerId === ownerId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Seed comments followed by the owner's locally recorded comments. */
export function commentsForPost(
  postId: string,
  seed: Comment[],
  records: FeedCommentRecord[],
  ownerId: string
): Comment[] {
  return [
    ...seed,
    ...localCommentsForPost(records, postId, ownerId).map(toFeedComment),
  ];
}

export function localCommentCount(
  records: FeedCommentRecord[],
  postId: string,
  ownerId: string
): number {
  return records.filter(
    (record) => record.postId === postId && record.ownerId === ownerId
  ).length;
}
