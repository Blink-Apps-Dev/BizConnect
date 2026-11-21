/**
 * M10.3 — connection state for the Social Connections Hub.
 *
 * A connection is a claim about the outside world, so this module treats it as
 * untrusted input on the way in and as a degraded claim on the way out:
 *
 *   - Records are scoped to one business. A record belonging to another tenant
 *     is dropped before it can badge this workspace, so isolation cannot depend
 *     on the list view remembering to filter.
 *   - A record may only present itself as `connected` when it carries the
 *     evidence a real OAuth callback produces: the account label the provider
 *     returned and the moment it was authorised. Anything else is downgraded to
 *     `not-connected` rather than displayed as a connection.
 *   - Credential-shaped fields (tokens, secrets, cookies) are not part of the
 *     record at all, so nothing here can persist or render one by accident.
 *     Passwords are never collected: sign-in for these platforms happens on the
 *     provider's own site, which is why the browser has no field for it.
 *
 * No code path in this build can create a `connected` record. `NO_CONNECTIONS`
 * is what the hub renders today, and it is empty for a reason.
 */

import {
  SOCIAL_PROVIDERS,
  SOCIAL_STAGE_LABELS,
  getSocialProvider,
  type SocialProvider,
  type SocialProviderId,
  type SocialStage,
} from "./providers";

/* ------------------------------------------------------------------ */
/* State                                                             */
/* ------------------------------------------------------------------ */

export type ConnectionStatus = "not-connected" | "action-required" | "connected";

export const CONNECTION_STATUS_LABELS: Record<ConnectionStatus, string> = {
  "not-connected": "Not connected",
  "action-required": "Needs your attention",
  connected: "Connected",
};

/**
 * The only fields BizConnect may know about an external account. Everything a
 * real integration needs to keep secret (access token, refresh token, app
 * secret) is deliberately absent, and stays on the server if one is ever added.
 */
export interface SocialConnection {
  providerId: SocialProviderId;
  businessId: string;
  status: ConnectionStatus;
  /** The account the provider itself named, e.g. the handle it returned. */
  accountLabel: string | null;
  /** When the authorisation happened, from the provider's response. */
  connectedAt: string | null;
}

export type ConnectionAction = "connect" | "reconnect" | "manage" | "learn-more";

export interface ResolvedConnection {
  provider: SocialProvider;
  status: ConnectionStatus;
  stage: SocialStage;
  /** Never a guess: null unless a verified record said so. */
  accountLabel: string | null;
  connectedAt: string | null;
  actions: ConnectionAction[];
  headline: string;
  detail: string;
}

/** What the hub is showing today: nothing is authorised anywhere. */
export const NO_CONNECTIONS: SocialConnection[] = [];

/**
 * Why no provider can be connected in this build. Stated once instead of
 * per-provider so the copy cannot drift out of sync with reality.
 */
export const INTEGRATION_GAPS: string[] = [
  "No OAuth app is registered with any of these platforms for BizConnect.",
  "No provider credentials or redirect URLs are configured in this deployment.",
  "There is no server-side place to store a token, so a token has nowhere to go.",
  "Nothing in this build can read, post to or report on an external account.",
];

export const CONNECTIONS_UNAVAILABLE_MESSAGE =
  "Connecting an account is not available in this build. BizConnect has no approved OAuth app or server-side token storage for any platform, so nothing here can be connected yet.";

/* ------------------------------------------------------------------ */
/* Ingest: refuse to invent a connection                            */
/* ------------------------------------------------------------------ */

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const CONNECTION_STATUSES: ConnectionStatus[] = [
  "not-connected",
  "action-required",
  "connected",
];

const ISO_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/;

/** Same rule the rest of the domain uses: an ISO-8601 instant and nothing else. */
function isIsoTimestamp(value: string | null): boolean {
  if (value === null) return false;
  if (!ISO_TIMESTAMP.test(value)) return false;
  return !Number.isNaN(Date.parse(value));
}

/**
 * Reads an untrusted list of connection records.
 *
 * A row may only present itself as connected when it carries the evidence a
 * real authorisation leaves behind: the account label the provider named and
 * an ISO-8601 instant for when the grant happened. A claim that fails that
 * check loses the claim *and* its evidence, so a half-written row cannot leave
 * a handle on screen under a "Not connected" badge. Unknown providers,
 * unusable business ids and duplicate rows are dropped.
 */
export function normaliseConnections(input: unknown): SocialConnection[] {
  if (!Array.isArray(input)) return [];

  const records: SocialConnection[] = [];
  const seen = new Set<string>();

  for (const item of input) {
    const raw = asRecord(item);
    if (!raw) continue;

    const provider = getSocialProvider(raw.providerId);
    if (!provider) continue;

    const businessId = nonEmptyString(raw.businessId);
    if (businessId === null) continue;

    const key = `${provider.id}:${businessId}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const accountLabel = nonEmptyString(raw.accountLabel);
    const rawConnectedAt = nonEmptyString(raw.connectedAt);
    const claimed = CONNECTION_STATUSES.includes(
      raw.status as ConnectionStatus
    )
      ? (raw.status as ConnectionStatus)
      : "not-connected";

    const proven =
      claimed === "connected" &&
      accountLabel !== null &&
      isIsoTimestamp(rawConnectedAt);
    const rejectedClaim = claimed === "connected" && !proven;

    const status: ConnectionStatus = rejectedClaim ? "not-connected" : claimed;

    records.push({
      providerId: provider.id,
      businessId,
      status,
      // An unverifiable connection claim is dropped whole, not half-shown.
      accountLabel: rejectedClaim ? null : accountLabel,
      connectedAt: status === "connected" ? rawConnectedAt : null,
    });
  }

  return records;
}

/* ------------------------------------------------------------------ */
/* Scope: one business at a time                                      */
/* ------------------------------------------------------------------ */

/**
 * Records for exactly one business.
 *
 * `businessId === null` returns nothing on purpose: with no selected business
 * there is no tenant whose connections could be shown, and defaulting to "all
 * records" would leak another business's accounts into this screen.
 */
export function connectionsForBusiness(
  records: readonly SocialConnection[],
  businessId: string | null
): SocialConnection[] {
  if (businessId === null) return [];
  return records.filter(
    (record) => record.businessId === businessId && getSocialProvider(record.providerId) !== null
  );
}

/* ------------------------------------------------------------------ */
/* Resolution                                                        */
/* ------------------------------------------------------------------ */

/**
 * Connect is offered where a connector is actually being built. Where it is not,
 * the card explains the stage instead of showing a button that could not do
 * anything — a control that leads nowhere is not an action.
 */
export function actionsFor(status: ConnectionStatus, stage: SocialStage): ConnectionAction[] {
  if (status === "connected") return ["manage", "learn-more"];
  if (status === "action-required") return ["reconnect", "learn-more"];
  if (stage === "beta") return ["connect", "learn-more"];
  return ["learn-more"];
}

export function connectUnavailableText(provider: SocialProvider): string {
  if (provider.stage === "coming-soon") {
    return `${provider.name} is listed so you can see the plan. BizConnect has not built this connector yet, so there is nothing to sign in to.`;
  }
  return `${provider.name} is in Beta, which describes BizConnect's work on it — not a working sign-in. ${CONNECTIONS_UNAVAILABLE_MESSAGE}`;
}

function headlineFor(
  provider: SocialProvider,
  status: ConnectionStatus,
  accountLabel: string | null
): string {
  if (status === "connected") {
    return `Connected as ${accountLabel ?? provider.name}`;
  }
  if (status === "action-required") {
    return `${provider.name} needs you to sign in again`;
  }
  return `${provider.name} is not connected`;
}

function detailFor(
  provider: SocialProvider,
  status: ConnectionStatus
): string {
  if (status === "connected") {
    // Only ever reached from a record that carried evidence of the grant.
    return "This account is authorised. Manage what BizConnect may do with it, or disconnect it.";
  }
  if (status === "action-required") {
    return "The authorisation on file can no longer be used. Reconnect to grant it again.";
  }
  return `${connectUnavailableText(provider)} To connect later you will need: ${provider.accountRequirement}`;
}

function resolve(
  provider: SocialProvider,
  record: SocialConnection | undefined
): ResolvedConnection {
  const status: ConnectionStatus = record?.status ?? "not-connected";
  const evidence = status === "connected" || status === "action-required";

  return {
    provider,
    status,
    stage: provider.stage,
    accountLabel: evidence ? record?.accountLabel ?? null : null,
    connectedAt: evidence ? record?.connectedAt ?? null : null,
    actions: actionsFor(status, provider.stage),
    headline: headlineFor(provider, status, record?.accountLabel ?? null),
    detail: detailFor(provider, status),
  };
}

/** Every platform in the registry, in registry order, for one business. */
export function resolveConnections(
  records: readonly SocialConnection[],
  businessId: string | null
): ResolvedConnection[] {
  const scoped = connectionsForBusiness(records, businessId);
  return SOCIAL_PROVIDERS.map((provider) =>
    resolve(
      provider,
      scoped.find((record) => record.providerId === provider.id)
    )
  );
}

/* ------------------------------------------------------------------ */
/* Overview                                                          */
/* ------------------------------------------------------------------ */

export interface ConnectionSummary {
  total: number;
  connected: number;
  actionRequired: number;
  notConnected: number;
  beta: number;
  comingSoon: number;
}

/**
 * Counts used by the overview strip. Derived from the resolved list, so a
 * filtered view and a badge can never disagree with each other.
 */
export function connectionSummary(
  resolved: readonly ResolvedConnection[]
): ConnectionSummary {
  const summary: ConnectionSummary = {
    total: resolved.length,
    connected: 0,
    actionRequired: 0,
    notConnected: 0,
    beta: 0,
    comingSoon: 0,
  };

  for (const item of resolved) {
    if (item.status === "connected") summary.connected += 1;
    else if (item.status === "action-required") summary.actionRequired += 1;
    else summary.notConnected += 1;

    if (item.stage === "beta") summary.beta += 1;
    else summary.comingSoon += 1;
  }

  return summary;
}

export type ConnectionFilter =
  | "all"
  | "connected"
  | "not-connected"
  | "beta"
  | "coming-soon";

export const CONNECTION_FILTERS: { id: ConnectionFilter; label: string }[] = [
  { id: "all", label: "All platforms" },
  { id: "connected", label: "Connected" },
  { id: "not-connected", label: "Not connected" },
  { id: "beta", label: "Beta" },
  { id: "coming-soon", label: "Coming soon" },
];

export function connectionMatchesFilter(
  item: ResolvedConnection,
  filter: ConnectionFilter
): boolean {
  switch (filter) {
    case "connected":
      return item.status === "connected";
    case "not-connected":
      return item.status !== "connected";
    case "beta":
      return item.stage === "beta";
    case "coming-soon":
      return item.stage === "coming-soon";
    case "all":
    default:
      return true;
  }
}

export function filterConnections(
  resolved: readonly ResolvedConnection[],
  filter: ConnectionFilter
): ResolvedConnection[] {
  return resolved.filter((item) => connectionMatchesFilter(item, filter));
}

export function filterCounts(
  resolved: readonly ResolvedConnection[]
): Record<ConnectionFilter, number> {
  const counts = {
    all: resolved.length,
    connected: 0,
    "not-connected": 0,
    beta: 0,
    "coming-soon": 0,
  } as Record<ConnectionFilter, number>;

  for (const item of resolved) {
    if (item.status === "connected") counts.connected += 1;
    else counts["not-connected"] += 1;
    if (item.stage === "beta") counts.beta += 1;
    else counts["coming-soon"] += 1;
  }

  return counts;
}

export function stageLabel(stage: SocialStage): string {
  return SOCIAL_STAGE_LABELS[stage];
}

export function statusLabel(status: ConnectionStatus): string {
  return CONNECTION_STATUS_LABELS[status];
}
