/**
 * M10.2B.4 — personal-profile service.
 *
 * The functions here depend on a small structural `ProfileStore` rather than on
 * `SupabaseClient`, so loading, backfilling and saving a profile can be tested
 * with a fake store and no network.
 *
 * Two rules are enforced structurally:
 *
 *   1. the row identity always arrives as an argument that the caller obtained
 *      from `getVerifiedUser()`, never from a request body;
 *   2. only `display_name` is ever written, matching the column-level update
 *      grant in the committed RLS migration.
 */

import { validateProfileUpdate, type ProfileFieldError } from "./validation";

export interface ProfileRecord {
  user_id: string;
  display_name: string | null;
  handle: string | null;
  locale: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

/** Non-sensitive profile data safe to send to the owning user's browser. */
export interface ProfileView {
  displayName: string;
  handle: string | null;
  locale: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ProfileStore {
  /** Reads the caller's own row. The id comes from the verified session. */
  read(userId: string): Promise<{ data: ProfileRecord | null; error: unknown }>;
  /** Idempotent, auth.uid()-scoped backfill. Takes no arguments by design. */
  ensure(): Promise<{ error: unknown }>;
  update(
    userId: string,
    patch: { display_name: string },
  ): Promise<{ data: ProfileRecord | null; error: unknown }>;
}

export type ProfileLoadOutcome =
  | { kind: "ok"; profile: ProfileView }
  | { kind: "unavailable" };

export type ProfileSaveOutcome =
  | { kind: "updated"; profile: ProfileView }
  | {
      kind: "invalid";
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: ProfileFieldError[];
    }
  | { kind: "unavailable" };

export const EMPTY_PROFILE: ProfileView = {
  displayName: "",
  handle: null,
  locale: "en-IN",
  createdAt: null,
  updatedAt: null,
};

export function toProfileView(record: ProfileRecord | null): ProfileView {
  if (!record) return { ...EMPTY_PROFILE };
  return {
    displayName: record.display_name ?? "",
    handle: record.handle ?? null,
    locale: record.locale ?? EMPTY_PROFILE.locale,
    createdAt: record.created_at ?? null,
    updatedAt: record.updated_at ?? null,
  };
}

type ReadResult =
  | { kind: "ok"; data: ProfileRecord | null }
  | { kind: "error" };

async function read(store: ProfileStore, userId: string): Promise<ReadResult> {
  try {
    const result = await store.read(userId);
    if (result.error) return { kind: "error" };
    return { kind: "ok", data: result.data ?? null };
  } catch {
    return { kind: "error" };
  }
}

type UpdateResult =
  | { kind: "ok"; data: ProfileRecord | null }
  | { kind: "error" };

async function update(
  store: ProfileStore,
  userId: string,
  patch: { display_name: string },
): Promise<UpdateResult> {
  try {
    const result = await store.update(userId, patch);
    if (result.error) return { kind: "error" };
    return { kind: "ok", data: result.data ?? null };
  } catch {
    return { kind: "error" };
  }
}

async function ensure(store: ProfileStore): Promise<boolean> {
  try {
    const result = await store.ensure();
    return !result.error;
  } catch {
    return false;
  }
}

/**
 * Reads the caller's profile, backfilling a missing row through the existing
 * `ensure_user_profile()` database function.
 *
 * A provider error is reported as `unavailable` so the UI can distinguish "we
 * could not reach the database" from "this account has no name yet". A row that
 * is still missing after a successful backfill is not an error: the caller gets
 * an empty, editable profile rather than a broken page.
 */
export async function loadProfile(
  store: ProfileStore,
  userId: string,
): Promise<ProfileLoadOutcome> {
  const first = await read(store, userId);
  if (first.kind === "error") return { kind: "unavailable" };
  if (first.data) return { kind: "ok", profile: toProfileView(first.data) };

  if (!(await ensure(store))) return { kind: "unavailable" };

  const second = await read(store, userId);
  if (second.kind === "error") return { kind: "unavailable" };
  return { kind: "ok", profile: toProfileView(second.data) };
}

/**
 * Saves the display name for the verified user.
 *
 * Validation runs first, so an invalid or mass-assignment payload never reaches
 * the database. If the row is missing, the idempotent backfill runs once and the
 * update is retried; a second miss is reported as `unavailable` instead of a
 * silent success.
 */
export async function saveDisplayName(
  store: ProfileStore,
  userId: string,
  input: unknown,
): Promise<ProfileSaveOutcome> {
  const parsed = validateProfileUpdate(input);
  if (!parsed.ok) {
    return {
      kind: "invalid",
      code: parsed.code,
      message: parsed.message,
      errors: parsed.errors,
    };
  }

  const patch = { display_name: parsed.value.displayName };

  const first = await update(store, userId, patch);
  if (first.kind === "error") return { kind: "unavailable" };
  if (first.data) return { kind: "updated", profile: toProfileView(first.data) };

  if (!(await ensure(store))) return { kind: "unavailable" };

  const second = await update(store, userId, patch);
  if (second.kind === "error" || !second.data) return { kind: "unavailable" };

  return { kind: "updated", profile: toProfileView(second.data) };
}
