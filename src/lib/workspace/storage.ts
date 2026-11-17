import type { WorkspaceState } from "../domain/types";
import { createSeedWorkspace, WORKSPACE_VERSION } from "../domain/seed";

/**
 * Workspace persistence.
 *
 * The onboarding/subscription state in AppContext keeps its own key, so this
 * store can never overwrite a returning user's persona, tier or store hours.
 * `migrateWorkspace` fills missing collections from the seed and refuses data
 * written by a newer, unknown version instead of corrupting it.
 */

export const WORKSPACE_STORAGE_KEY = "bizconnect.workspace.v1";

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function arrayOrNull<T>(value: unknown): T[] | null {
  return Array.isArray(value) ? (value as T[]) : null;
}

export function migrateWorkspace(
  raw: unknown,
  seed: WorkspaceState = createSeedWorkspace()
): WorkspaceState | null {
  if (!isRecord(raw)) return null;

  const version = typeof raw.version === "number" ? raw.version : 0;
  // A future version may contain fields this build cannot understand.
  if (version > WORKSPACE_VERSION) return null;

  const business = isRecord(raw.business)
    ? ({ ...seed.business, ...raw.business } as WorkspaceState["business"])
    : seed.business;

  const profile = isRecord(raw.profile)
    ? ({
        ...seed.profile,
        ...raw.profile,
        hours: isRecord(raw.profile.hours)
          ? { ...seed.profile.hours, ...raw.profile.hours }
          : seed.profile.hours,
      } as WorkspaceState["profile"])
    : seed.profile;

  const usage = isRecord(raw.usage)
    ? {
        dayKey:
          typeof raw.usage.dayKey === "string" ? raw.usage.dayKey : seed.usage.dayKey,
        aiDrafts:
          typeof raw.usage.aiDrafts === "number"
            ? Math.max(0, Math.floor(raw.usage.aiDrafts))
            : 0,
      }
    : seed.usage;

  const next: WorkspaceState = {
    version: WORKSPACE_VERSION,
    business,
    profile,
    products: arrayOrNull(raw.products) ?? seed.products,
    policies: arrayOrNull(raw.policies) ?? seed.policies,
    services: arrayOrNull(raw.services) ?? seed.services,
    campaigns: arrayOrNull(raw.campaigns) ?? seed.campaigns,
    conversations: arrayOrNull(raw.conversations) ?? seed.conversations,
    messages: arrayOrNull(raw.messages) ?? seed.messages,
    drafts: arrayOrNull(raw.drafts) ?? seed.drafts,
    approvals: arrayOrNull(raw.approvals) ?? seed.approvals,
    leads: arrayOrNull(raw.leads) ?? seed.leads,
    activity: arrayOrNull(raw.activity) ?? seed.activity,
    // v1 payloads have no read marks; the seed's marks cover the seeded events
    // and any newer event simply starts out unread.
    notifications: arrayOrNull(raw.notifications) ?? seed.notifications,
    runs: arrayOrNull(raw.runs) ?? seed.runs,
    usage,
  };

  return next;
}

export function parseWorkspace(raw: string | null): WorkspaceState | null {
  if (!raw) return null;
  try {
    return migrateWorkspace(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function loadWorkspace(): WorkspaceState | null {
  if (typeof window === "undefined") return null;
  try {
    return parseWorkspace(window.localStorage.getItem(WORKSPACE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveWorkspace(state: WorkspaceState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked — the demo keeps working in memory */
  }
}

export function clearWorkspace(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
