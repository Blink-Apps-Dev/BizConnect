/**
 * M10.3 — Social Connections Hub.
 *
 * Two kinds of check run here.
 *
 * Behavioural: the provider registry is complete and correctly described, and
 * the connection layer degrades every unusable record to `not-connected`
 * instead of rendering a claim it cannot support — including business
 * isolation, so another tenant's record cannot badge this workspace.
 *
 * Structural: the screens are read as source, the way the auth and catalogue
 * suites already do it. That is what lets these tests hold the honesty rules
 * (no success path, no credential field, no invented account or metric) and
 * the accessibility wiring without a browser.
 *
 * No Next.js runtime, no browser and no Supabase project is involved.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  SOCIAL_CAPABILITY_LABELS,
  SOCIAL_PROVIDER_IDS,
  SOCIAL_PROVIDERS,
  SOCIAL_PROVIDER_BY_ID,
  SOCIAL_STAGE_LABELS,
  PLATFORM_API_SUPPORT_LABELS,
  getSocialProvider,
  isSocialProviderId,
  type SocialCapabilityId,
  type SocialProvider,
  type SocialProviderId,
} from "../src/lib/social/providers";
import {
  CONNECTIONS_UNAVAILABLE_MESSAGE,
  CONNECTION_FILTERS,
  INTEGRATION_GAPS,
  NO_CONNECTIONS,
  actionsFor,
  connectUnavailableText,
  connectionMatchesFilter,
  connectionSummary,
  connectionsForBusiness,
  filterConnections,
  filterCounts,
  normaliseConnections,
  resolveConnections,
  stageLabel,
  statusLabel,
  type ConnectionFilter,
  type SocialConnection,
} from "../src/lib/social/connection";

const REPO_ROOT = path.resolve(__dirname, "..", "..");

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

const BIZ_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const BIZ_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

const EXPECTED_IDS: SocialProviderId[] = [
  "instagram",
  "whatsapp",
  "facebook",
  "youtube",
  "linkedin",
  "x",
];

/** The platforms spell their own names this way; anything else is a typo. */
const EXPECTED_NAMES: Record<SocialProviderId, string> = {
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  facebook: "Facebook",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  x: "X",
};

/** Official developer documentation, per platform. */
const EXPECTED_DOCS: Record<SocialProviderId, string> = {
  instagram: "https://developers.facebook.com/docs/instagram-api",
  whatsapp: "https://developers.facebook.com/docs/whatsapp",
  facebook: "https://developers.facebook.com/docs/graph-api",
  youtube: "https://developers.google.com/youtube",
  linkedin: "https://developer.linkedin.com",
  x: "https://docs.x.com",
};

const CAPABILITY_IDS: SocialCapabilityId[] = ["messaging", "publishing", "analytics"];

const PROVIDER_KEYS = [
  "id",
  "name",
  "blurb",
  "accountRequirement",
  "stage",
  "stageNote",
  "capabilities",
  "enablementPreview",
  "docsUrl",
  "color",
  "inboxChannel",
];

/**
 * Phrases that would describe a finished integration. None of them may appear
 * in the registry or in any copy generated for a platform that is not
 * connected, because no such integration exists.
 */
const COMPLETED_INTEGRATION_CLAIMS = [
  /successfully connected/i,
  /(?:it|the account|this platform) (?:is|was|has been) (?:now )?connected/i,
  /now syncs?/i,
  /auto-publishes?/i,
  /signed in as/i,
  /logged in to/i,
];

function record(overrides: Partial<SocialConnection> = {}): SocialConnection {
  return {
    providerId: "instagram",
    businessId: BIZ_A,
    status: "connected",
    accountLabel: "@bloom.boutique",
    connectedAt: "2026-11-20T09:30:00.000Z",
    ...overrides,
  };
}

/* ------------------------------------------------------------------ */
/* Registry completeness                                             */
/* ------------------------------------------------------------------ */

describe("M10.3 provider registry", () => {
  it("lists exactly the six required platforms, in order", () => {
    assert.deepEqual(
      SOCIAL_PROVIDERS.map((provider) => provider.id),
      EXPECTED_IDS
    );
    assert.deepEqual(SOCIAL_PROVIDER_IDS, EXPECTED_IDS);
  });

  it("has no duplicate id in either export", () => {
    assert.equal(new Set(SOCIAL_PROVIDER_IDS).size, SOCIAL_PROVIDER_IDS.length);
    assert.equal(
      new Set(SOCIAL_PROVIDERS.map((provider) => provider.id)).size,
      SOCIAL_PROVIDERS.length
    );
  });

  it("makes the id map total over the declared id union", () => {
    for (const id of EXPECTED_IDS) {
      assert.equal(SOCIAL_PROVIDER_BY_ID[id].id, id);
    }
    assert.deepEqual(Object.keys(SOCIAL_PROVIDER_BY_ID).sort(), [...EXPECTED_IDS].sort());
  });

  it("spells every platform the way the platform does", () => {
    for (const provider of SOCIAL_PROVIDERS) {
      assert.equal(provider.name, EXPECTED_NAMES[provider.id], provider.id);
    }
  });

  it("never calls X anything but X", () => {
    const serialized = JSON.stringify(SOCIAL_PROVIDERS);
    assert.equal(serialized.includes("Twitter"), false);
    assert.equal(getSocialProvider("x")?.name, "X");
  });

  it("links each platform to its own official developer documentation", () => {
    for (const provider of SOCIAL_PROVIDERS) {
      assert.equal(provider.docsUrl, EXPECTED_DOCS[provider.id], provider.id);
      const url = new URL(provider.docsUrl);
      assert.equal(url.protocol, "https:");
      assert.equal(url.search, "");
      assert.equal(url.hash, "");
    }
  });

  it("rejects an unknown provider id instead of guessing", () => {
    assert.equal(isSocialProviderId("tiktok"), false);
    assert.equal(isSocialProviderId("INSTAGRAM"), false);
    assert.equal(isSocialProviderId(null), false);
    assert.equal(isSocialProviderId(undefined), false);
    assert.equal(getSocialProvider("tiktok"), null);
    assert.equal(getSocialProvider("x")?.name, "X");
  });

  it("describes every platform with usable copy and a brand colour", () => {
    for (const provider of SOCIAL_PROVIDERS) {
      assert.ok(provider.blurb.trim().length > 20, provider.id);
      assert.ok(provider.accountRequirement.trim().length > 20, provider.id);
      assert.ok(provider.stageNote.trim().length > 30, provider.id);
      assert.match(provider.color, /^#[0-9A-Fa-f]{6}$/, provider.id);
      assert.equal(["beta", "coming-soon"].includes(provider.stage), true, provider.id);
      assert.ok(provider.enablementPreview.length >= 3, provider.id);
      for (const line of provider.enablementPreview) {
        assert.ok(line.trim().length > 15, `${provider.id}: ${line}`);
      }
    }
  });

  it("carries no field that could hold a credential", () => {
    for (const provider of SOCIAL_PROVIDERS) {
      for (const key of Object.keys(provider)) {
        assert.equal(PROVIDER_KEYS.includes(key), true, `${provider.id}.${key}`);
      }
    }
  });

  it("gives every platform a complete capability truth table", () => {
    for (const provider of SOCIAL_PROVIDERS) {
      const ids = provider.capabilities.map((capability) => capability.id);
      assert.equal(new Set(ids).size, ids.length, provider.id);
      assert.equal(ids.length, CAPABILITY_IDS.length, provider.id);
      for (const id of CAPABILITY_IDS) {
        assert.equal(ids.includes(id), true, `${provider.id} missing ${id}`);
      }
      for (const capability of provider.capabilities) {
        assert.equal(
          ["documented", "restricted", "none"].includes(capability.support),
          true,
          `${provider.id}.${capability.id}`
        );
        assert.ok(capability.note.trim().length > 25, `${provider.id}.${capability.id}`);
        assert.ok(SOCIAL_CAPABILITY_LABELS[capability.id], capability.id);
        assert.ok(PLATFORM_API_SUPPORT_LABELS[capability.support], capability.support);
      }
    }
  });

  it("keeps capability notes about the platform, never about BizConnect", () => {
    for (const provider of SOCIAL_PROVIDERS) {
      for (const capability of provider.capabilities) {
        assert.equal(
          capability.note.includes("BizConnect"),
          false,
          `${provider.id}.${capability.id}: ${capability.note}`
        );
      }
    }
  });

  it("labels the three API realities distinctly and honestly", () => {
    assert.equal(PLATFORM_API_SUPPORT_LABELS.documented, "Official API");
    assert.equal(PLATFORM_API_SUPPORT_LABELS.restricted, "Needs extra approval");
    assert.equal(PLATFORM_API_SUPPORT_LABELS.none, "No official API");
    assert.equal(SOCIAL_STAGE_LABELS.beta, "Beta");
    assert.equal(SOCIAL_STAGE_LABELS["coming-soon"], "Coming soon");
  });

  it("says the truth about platforms with no API for a capability", () => {
    const noApi: Array<[SocialProviderId, SocialCapabilityId]> = [
      ["whatsapp", "publishing"],
      ["youtube", "messaging"],
      ["linkedin", "messaging"],
    ];
    for (const [id, capabilityId] of noApi) {
      const provider = getSocialProvider(id) as SocialProvider;
      const capability = provider.capabilities.find((item) => item.id === capabilityId);
      assert.equal(capability?.support, "none", `${id}.${capabilityId}`);
    }
  });

  it("marks only the connectors BizConnect is actually building as Beta", () => {
    const beta = SOCIAL_PROVIDERS.filter((p) => p.stage === "beta").map((p) => p.id);
    assert.deepEqual(beta, ["instagram", "whatsapp", "facebook"]);
    const soon = SOCIAL_PROVIDERS.filter((p) => p.stage === "coming-soon").map((p) => p.id);
    assert.deepEqual(soon, ["youtube", "linkedin", "x"]);
  });

  it("relates a platform to an inbox channel without inventing one", () => {
    const withChannel = SOCIAL_PROVIDERS.filter((p) => p.inboxChannel !== undefined);
    assert.deepEqual(
      withChannel.map((p) => [p.id, p.inboxChannel]),
      [
        ["instagram", "instagram"],
        ["whatsapp", "whatsapp"],
        ["facebook", "facebook"],
      ]
    );
    // Website chat is a BizConnect surface, not an external platform.
    assert.equal(SOCIAL_PROVIDER_IDS.includes("web" as SocialProviderId), false);
  });

  it("makes no completed-integration claim anywhere in the registry", () => {
    const serialized = JSON.stringify(SOCIAL_PROVIDERS);
    for (const pattern of COMPLETED_INTEGRATION_CLAIMS) {
      assert.equal(pattern.test(serialized), false, String(pattern));
    }
  });
});

/* ------------------------------------------------------------------ */
/* Connection state                                                  */
/* ------------------------------------------------------------------ */

describe("M10.3 connection state", () => {
  it("starts with no connections at all", () => {
    assert.deepEqual(NO_CONNECTIONS, []);
  });

  it("resolves every platform as not connected when nothing is on file", () => {
    const resolved = resolveConnections(NO_CONNECTIONS, BIZ_A);
    assert.equal(resolved.length, EXPECTED_IDS.length);
    for (const item of resolved) {
      assert.equal(item.status, "not-connected", item.provider.id);
      assert.equal(item.accountLabel, null);
      assert.equal(item.connectedAt, null);
      assert.equal(item.headline, `${item.provider.name} is not connected`);
      assert.equal(item.actions.includes("manage"), false);
    }
  });

  it("refuses to show any record when no business is in scope", () => {
    const scoped = connectionsForBusiness([record()], null);
    assert.deepEqual(scoped, []);
    const resolved = resolveConnections([record()], null);
    assert.equal(resolved[0].status, "not-connected");
    assert.equal(connectionSummary(resolved).connected, 0);
  });

  it("shows a connected account only for the business that owns it", () => {
    const owned = [record({ providerId: "instagram", businessId: BIZ_A })];
    const asOwner = resolveConnections(owned, BIZ_A);
    const instagram = asOwner.find((item) => item.provider.id === "instagram");
    assert.equal(instagram?.status, "connected");
    assert.equal(instagram?.accountLabel, "@bloom.boutique");
    assert.equal(instagram?.headline, "Connected as @bloom.boutique");

    const asOutsider = resolveConnections(owned, BIZ_B);
    assert.equal(
      asOutsider.find((item) => item.provider.id === "instagram")?.status,
      "not-connected"
    );
    assert.equal(
      asOutsider.find((item) => item.provider.id === "instagram")?.accountLabel,
      null
    );
  });

  it("keeps one business's connection out of another business's summary", () => {
    const records = [
      record({ providerId: "instagram", businessId: BIZ_A }),
      record({ providerId: "whatsapp", businessId: BIZ_B }),
    ];
    const summaryA = connectionSummary(resolveConnections(records, BIZ_A));
    const summaryB = connectionSummary(resolveConnections(records, BIZ_B));
    assert.equal(summaryA.connected, 1);
    assert.equal(summaryB.connected, 1);
    assert.equal(summaryA.notConnected, EXPECTED_IDS.length - 1);
    assert.equal(summaryB.notConnected, EXPECTED_IDS.length - 1);
  });

  it("lists every platform for a business even when only one is connected", () => {
    const resolved = resolveConnections([record()], BIZ_A);
    assert.deepEqual(
      resolved.map((item) => item.provider.id),
      EXPECTED_IDS
    );
  });

  it("counts the overview so the four totals describe the same registry", () => {
    const summary = connectionSummary(resolveConnections(NO_CONNECTIONS, BIZ_A));
    assert.equal(summary.total, EXPECTED_IDS.length);
    assert.equal(summary.connected, 0);
    assert.equal(summary.actionRequired, 0);
    assert.equal(summary.notConnected, EXPECTED_IDS.length);
    assert.equal(summary.beta, 3);
    assert.equal(summary.comingSoon, 3);
    assert.equal(summary.connected + summary.actionRequired + summary.notConnected, summary.total);
    assert.equal(summary.beta + summary.comingSoon, summary.total);
  });

  it("maps actions to status, and never offers Manage for a missing account", () => {
    assert.deepEqual(actionsFor("connected", "beta"), ["manage", "learn-more"]);
    assert.deepEqual(actionsFor("connected", "coming-soon"), ["manage", "learn-more"]);
    assert.deepEqual(actionsFor("action-required", "beta"), ["reconnect", "learn-more"]);
    assert.deepEqual(actionsFor("not-connected", "beta"), ["connect", "learn-more"]);
    assert.deepEqual(actionsFor("not-connected", "coming-soon"), ["learn-more"]);
  });

  it("does not offer a Connect control where there is nothing to start", () => {
    const resolved = resolveConnections(NO_CONNECTIONS, BIZ_A);
    for (const item of resolved.filter((entry) => entry.stage === "coming-soon")) {
      assert.equal(item.actions.includes("connect"), false, item.provider.id);
      assert.equal(item.actions.includes("reconnect"), false, item.provider.id);
    }
    for (const item of resolved.filter((entry) => entry.stage === "beta")) {
      assert.equal(item.actions.includes("connect"), true, item.provider.id);
    }
  });

  it("explains a Beta platform as unfinished work, not as a working sign-in", () => {
    const instagram = getSocialProvider("instagram") as SocialProvider;
    const text = connectUnavailableText(instagram);
    assert.match(text, /is in Beta/);
    assert.match(text, /not a working sign-in/);
    assert.match(text, /not available in this build/);
  });

  it("explains a coming-soon platform as not started", () => {
    const youtube = getSocialProvider("youtube") as SocialProvider;
    const text = connectUnavailableText(youtube);
    assert.match(text, /listed so you can see the plan/);
    assert.match(text, /has not built this connector yet/);
    assert.match(text, /nothing to sign in to/);
  });

  it("names the concrete gap instead of hiding behind a vague status", () => {
    assert.ok(INTEGRATION_GAPS.length >= 3);
    const gaps = INTEGRATION_GAPS.join(" ");
    assert.match(gaps, /No OAuth app is registered/);
    assert.match(gaps, /credentials or redirect URLs are configured/);
    assert.match(gaps, /no server-side place to store a token/);
    assert.match(CONNECTIONS_UNAVAILABLE_MESSAGE, /not available in this build/);
    for (const pattern of COMPLETED_INTEGRATION_CLAIMS) {
      assert.equal(pattern.test(gaps), false, String(pattern));
    }
  });

  it("says a not-connected platform cannot deliver anything for it", () => {
    const resolved = resolveConnections(NO_CONNECTIONS, BIZ_A);
    for (const item of resolved) {
      assert.match(item.detail, /not available in this build|has not built this connector/);
      assert.match(item.detail, /To connect later you will need:/);
      assert.equal(item.detail.includes("successfully connected"), false);
    }
  });

  it("labels status and stage with the shared words the UI uses", () => {
    assert.equal(statusLabel("connected"), "Connected");
    assert.equal(statusLabel("action-required"), "Needs your attention");
    assert.equal(statusLabel("not-connected"), "Not connected");
    assert.equal(stageLabel("beta"), "Beta");
    assert.equal(stageLabel("coming-soon"), "Coming soon");
  });
});

/* ------------------------------------------------------------------ */
/* Ingest: a connection must earn the right to be called one         */
/* ------------------------------------------------------------------ */

describe("M10.3 connection ingest", () => {
  it("keeps a record that carries the evidence of a real grant", () => {
    const [only] = normaliseConnections([record()]);
    assert.equal(only.status, "connected");
    assert.equal(only.accountLabel, "@bloom.boutique");
    assert.equal(only.connectedAt, "2026-11-20T09:30:00.000Z");
  });

  it("downgrades a connection with no account named by the provider", () => {
    const [only] = normaliseConnections([record({ accountLabel: "  " })]);
    assert.equal(only.status, "not-connected");
    assert.equal(only.connectedAt, null);
  });

  it("downgrades a connection with no authorisation timestamp", () => {
    const [only] = normaliseConnections([record({ connectedAt: null })]);
    assert.equal(only.status, "not-connected");
    assert.equal(only.accountLabel, null);
  });

  it("downgrades a connection whose timestamp is not a timestamp", () => {
    const [only] = normaliseConnections([
      record({ connectedAt: "sometime last week" }),
    ]);
    assert.equal(only.status, "not-connected");
    // The claim is dropped whole: no handle survives under a Not connected badge.
    assert.equal(only.accountLabel, null);
    assert.equal(only.connectedAt, null);
  });

  it("accepts every ISO instant shape and nothing looser", () => {
    for (const value of [
      "2026-11-20T09:30:00.000Z",
      "2026-11-20T09:30:00Z",
      "2026-11-20T09:30:00+05:30",
      "2026-11-20T09:30Z",
    ]) {
      const [only] = normaliseConnections([record({ connectedAt: value })]);
      assert.equal(only.status, "connected", value);
      assert.equal(only.connectedAt, value);
    }
    for (const value of [
      "sometime last week",
      "2026-11-20",
      "20 Nov 2026",
      "2026-13-45T99:99:99Z",
      "0",
      "yesterday",
    ]) {
      const [only] = normaliseConnections([record({ connectedAt: value })]);
      assert.equal(only.status, "not-connected", value);
      assert.equal(only.accountLabel, null, value);
    }
  });

  it("keeps the label of a record that never claimed to be connected", () => {
    const [only] = normaliseConnections([
      record({ status: "action-required", accountLabel: "@bloom.boutique" }),
    ]);
    assert.equal(only.status, "action-required");
    assert.equal(only.accountLabel, "@bloom.boutique");
    assert.equal(only.connectedAt, null);
  });

  it("drops a credential field instead of carrying it through", () => {
    const smuggled = {
      ...record(),
      accessToken: "secret-token",
      refreshToken: "secret-refresh",
      password: "hunter2",
    };
    const [only] = normaliseConnections([smuggled]);
    const keys = Object.keys(only);
    assert.deepEqual(keys, ["providerId", "businessId", "status", "accountLabel", "connectedAt"]);
    assert.equal(JSON.stringify(only).includes("secret-token"), false);
    assert.equal(JSON.stringify(only).includes("hunter2"), false);
  });

  it("ignores unknown providers, missing businesses and duplicate rows", () => {
    const rows = [
      record({ providerId: "tiktok" as SocialProviderId }),
      record({ providerId: "youtube", businessId: "   " }),
      record({ providerId: "facebook", businessId: BIZ_A }),
      record({ providerId: "facebook", businessId: BIZ_A, accountLabel: "@second" }),
      "not an object",
      null,
      [],
    ];
    const records = normaliseConnections(rows);
    assert.equal(records.length, 1);
    assert.equal(records[0].providerId, "facebook");
  });

  it("returns nothing for input that is not a list", () => {
    for (const input of [undefined, null, "records", 7, {}, { providerId: "x" }]) {
      assert.deepEqual(normaliseConnections(input), []);
    }
  });

  it("treats an unrecognised status as not connected", () => {
    const [only] = normaliseConnections([
      { ...record(), status: "pending-verification" } as unknown as SocialConnection,
    ]);
    assert.equal(only.status, "not-connected");
    assert.equal(only.connectedAt, null);
  });

  it("strips account evidence from a record that is not connected", () => {
    const [only] = normaliseConnections([
      record({ status: "not-connected", accountLabel: "@leftover", connectedAt: "2026-01-01" }),
    ]);
    assert.equal(only.status, "not-connected");
    // The label is still reported by the ingest, but resolve() hides it, so a
    // stale handle can never reach the screen as a connection.
    assert.equal(only.accountLabel, "@leftover");
    assert.equal(only.connectedAt, null);
    const resolved = resolveConnections([only], BIZ_A);
    assert.equal(resolved[0].accountLabel, null);
    assert.equal(resolved[0].headline, "Instagram is not connected");
  });

  it("keeps a needs-attention record visible but never as a live connection", () => {
    const [only] = normaliseConnections([
      record({ status: "action-required", accountLabel: "@bloom.boutique" }),
    ]);
    assert.equal(only.status, "action-required");
    const resolved = resolveConnections([only], BIZ_A);
    const instagram = resolved.find((item) => item.provider.id === "instagram");
    assert.equal(instagram?.accountLabel, "@bloom.boutique");
    assert.equal(instagram?.connectedAt, null);
    assert.deepEqual(instagram?.actions, ["reconnect", "learn-more"]);
    assert.match(instagram?.headline ?? "", /needs you to sign in again/);
  });

  it("hides the account label for a not-connected platform in every copy line", () => {
    const resolved = resolveConnections(
      normaliseConnections([record({ status: "not-connected", accountLabel: "@private" })]),
      BIZ_A
    );
    const instagram = resolved.find((item) => item.provider.id === "instagram");
    const text = `${instagram?.headline} ${instagram?.detail}`;
    assert.equal(text.includes("@private"), false);
  });
});

/* ------------------------------------------------------------------ */
/* Filters                                                           */
/* ------------------------------------------------------------------ */

describe("M10.3 filters", () => {
  it("offers exactly the filters the overview describes", () => {
    assert.deepEqual(
      CONNECTION_FILTERS.map((filter) => filter.id),
      ["all", "connected", "not-connected", "beta", "coming-soon"]
    );
    for (const filter of CONNECTION_FILTERS) {
      assert.ok(filter.label.trim().length > 0, filter.id);
    }
  });

  it("matches a not-connected platform into every bucket it belongs to", () => {
    const resolved = resolveConnections(NO_CONNECTIONS, BIZ_A);
    const instagram = resolved.find((item) => item.provider.id === "instagram");
    const youtube = resolved.find((item) => item.provider.id === "youtube");
    assert.ok(instagram && youtube);
    assert.equal(connectionMatchesFilter(instagram, "all"), true);
    assert.equal(connectionMatchesFilter(instagram, "not-connected"), true);
    assert.equal(connectionMatchesFilter(instagram, "beta"), true);
    assert.equal(connectionMatchesFilter(instagram, "coming-soon"), false);
    assert.equal(connectionMatchesFilter(instagram, "connected"), false);
    assert.equal(connectionMatchesFilter(youtube, "connected"), false);
    assert.equal(connectionMatchesFilter(youtube, "coming-soon"), true);
    assert.equal(connectionMatchesFilter(youtube, "beta"), false);
  });

  it("counts every filter from the same resolved list", () => {
    const resolved = resolveConnections(
      [record({ providerId: "instagram" }), record({ providerId: "x", businessId: BIZ_B })],
      BIZ_A
    );
    const counts = filterCounts(resolved);
    assert.equal(counts.all, EXPECTED_IDS.length);
    assert.equal(counts.connected, 1);
    assert.equal(counts["not-connected"], EXPECTED_IDS.length - 1);
    assert.equal(counts.beta, 3);
    assert.equal(counts["coming-soon"], 3);
    for (const filter of CONNECTION_FILTERS) {
      assert.equal(
        filterConnections(resolved, filter.id as ConnectionFilter).length,
        counts[filter.id],
        filter.id
      );
    }
  });

  it("shows an empty connected list today, which is the accurate picture", () => {
    const resolved = resolveConnections(NO_CONNECTIONS, BIZ_A);
    assert.deepEqual(filterConnections(resolved, "connected"), []);
    assert.equal(filterCounts(resolved).connected, 0);
  });
});

/* ------------------------------------------------------------------ */
/* Screens: honesty and wiring, read as source                       */
/* ------------------------------------------------------------------ */

const VIEW = "src/app/components/views/ConnectionsView.tsx";
const CARD = "src/app/components/social/ConnectionCard.tsx";
const DIALOG = "src/app/components/social/ConnectionDialog.tsx";
const MARKS = "src/app/components/brands/marks.ts";
const MARK_COMPONENT = "src/app/components/brands/ProviderMark.tsx";

describe("M10.3 hub screens", () => {
  it("renders the hub from the registry and the connection layer only", () => {
    const source = readSource(VIEW);
    assert.match(source, /from "@\/lib\/social\/providers"/);
    assert.match(source, /from "@\/lib\/social\/connection"/);
    assert.match(source, /resolveConnections\(NO_CONNECTIONS, null\)/);
    assert.match(source, /import \{ ConnectionCard \}/);
    assert.match(source, /import \{ ConnectionDialog \}/);
  });

  it("titles the page and explains it in one sentence", () => {
    const source = readSource(VIEW);
    assert.match(source, /Social Connections\s*<\/h1>/);
    assert.match(source, /One place to see every platform/);
    assert.match(source, /What connecting an account would enable/);
  });

  it("labels the page as Beta up front", () => {
    const source = readSource(VIEW);
    assert.match(source, /<Badge variant="warning">Beta<\/Badge>/);
  });

  it("states plainly that nothing is connected in this build", () => {
    const source = readSource(VIEW);
    assert.match(source, /No external account is connected in this build/);
    assert.match(source, /no provider credentials/);
    assert.match(source, /nothing here asks for a password/);
  });

  it("shows an overview of connected, not connected and beta platforms", () => {
    const source = readSource(VIEW);
    assert.match(source, /label: "Connected"/);
    assert.match(source, /label: "Not connected"/);
    assert.match(source, /SOCIAL_STAGE_LABELS\.beta/);
    assert.match(source, /SOCIAL_STAGE_LABELS\["coming-soon"\]/);
    assert.match(source, /summary\.connected/);
    assert.match(source, /summary\.notConnected/);
  });

  it("has a useful empty state and a filter-empty state", () => {
    const source = readSource(VIEW);
    assert.match(source, /Nothing is connected yet/);
    assert.match(source, /CONNECTIONS_UNAVAILABLE_MESSAGE/);
    assert.match(source, /No platform matches this filter/);
    assert.match(source, /Show all platforms/);
    assert.match(source, /summary\.connected === 0 && <EmptyConnections \/>/);
  });

  it("keeps the hub conceptually separate from the other BizConnect surfaces", () => {
    const source = readSource(VIEW);
    assert.match(source, /Kept separate on purpose/);
    assert.match(source, /BizConnect\s*\n?\s*Community/);
    assert.match(source, /Business Inbox/);
    assert.match(source, /AI assistant/);
  });

  it("never fabricates an account, audience or metric anywhere on the hub", () => {
    for (const file of [VIEW, CARD, DIALOG]) {
      const source = readSource(file);
      assert.equal(/followers/i.test(source), false, file);
      assert.equal(/reach of \d/i.test(source), false, file);
      assert.equal(/engagement rate/i.test(source), false, file);
      assert.equal(/impressions: \d/i.test(source), false, file);
      assert.equal(/@bloom/i.test(source), false, file);
    }
  });

  it("has no success path: nothing can report a completed connection", () => {
    for (const file of [VIEW, CARD, DIALOG]) {
      const source = readSource(file);
      assert.equal(/successfully connected/i.test(source), false, file);
      assert.equal(/status: "connected"/.test(source), false, file);
      assert.equal(/Connection established/i.test(source), false, file);
      assert.equal(/setConnected\(true\)/.test(source), false, file);
    }
  });

  it("never asks for or stores a credential on the client", () => {
    for (const file of [VIEW, CARD, DIALOG, MARK_COMPONENT]) {
      const source = readSource(file);
      assert.equal(/type="password"/.test(source), false, file);
      assert.equal(/localStorage/.test(source), false, file);
      assert.equal(/sessionStorage/.test(source), false, file);
      assert.equal(/access_token/i.test(source), false, file);
      assert.equal(/service_role/i.test(source), false, file);
    }
    assert.match(readSource(DIALOG), /never ask for your/);
  });

  it("opens no endpoint that does not exist", () => {
    for (const file of [VIEW, CARD, DIALOG]) {
      assert.equal(/fetch\(/.test(readSource(file)), false, file);
    }
    assert.equal(fs.existsSync(path.join(REPO_ROOT, "src/app/api/social")), false);
  });

  it("mounts the dialog the Connect control opens", () => {
    const view = readSource(VIEW);
    assert.match(view, /setDialogItem\(item\)/);
    assert.match(
      view,
      /<ConnectionDialog\s+item=\{dialogItem\}\s+onClose=\{\(\) => setDialogItem\(null\)\}/
    );
  });

  it("builds status, stage and support labels from the shared words", () => {
    const card = readSource(CARD);
    assert.match(card, /statusLabel\(item\.status\)/);
    assert.match(card, /stageLabel\(provider\.stage\)/);
    assert.match(card, /PLATFORM_API_SUPPORT_LABELS\[capability\.support\]/);
    assert.match(card, /SOCIAL_CAPABILITY_LABELS\[capability\.id\]/);
    // The pills describe the platform, so the card has to say that out loud.
    assert.match(card, /The platform's own API rules — not something BizConnect can do yet/);
  });

  it("describes the inbox relationship as simulated, not connected", () => {
    const card = readSource(CARD);
    assert.match(card, /PLATFORM_LABELS\[provider\.inboxChannel\]/);
    assert.match(card, /simulated today, not a connected account/);
  });

  it("links out to the official documentation safely", () => {
    for (const file of [CARD, DIALOG]) {
      const source = readSource(file);
      assert.match(source, /href=\{provider\.docsUrl\}/);
      const blankTargets = (source.match(/target="_blank"/g) ?? []).length;
      const safeRels = (source.match(/rel="noopener noreferrer"/g) ?? []).length;
      assert.ok(blankTargets > 0, file);
      assert.equal(blankTargets, safeRels, file);
    }
  });

  it("gives Connect and Manage the same honest dialog instead of a flow", () => {
    const dialog = readSource(DIALOG);
    assert.match(dialog, /What is missing/);
    assert.match(dialog, /INTEGRATION_GAPS/);
    assert.match(dialog, /What a real connection would enable/);
    assert.match(dialog, /What \{provider\.name\} requires/);
    assert.match(dialog, /provider\.accountRequirement/);
    assert.match(dialog, /<Button variant="secondary" size="sm" onClick=\{onClose\}>/);
    // No submit handler exists on the dialog at all.
    assert.equal(/<form/.test(dialog), false);
    assert.equal(/onSubmit/.test(dialog), false);
  });

  it("is keyboard and screen-reader reachable", () => {
    const dialog = readSource(DIALOG);
    const modal = readSource("src/app/components/ui/Modal.tsx");
    assert.match(dialog, /labelId=\{titleId\}/);
    assert.match(dialog, /headingRef\.current\?\.focus\(\)/);
    assert.match(dialog, /tabIndex=\{-1\}/);
    assert.match(modal, /role=\{labelId \? "dialog" : undefined\}/);
    assert.match(modal, /aria-modal=\{labelId \? true : undefined\}/);
    assert.match(modal, /if \(e\.key === "Escape"\) onClose\(\)/);
    const view = readSource(VIEW);
    assert.match(view, /role="group"/);
    assert.match(view, /aria-label="Filter platforms"/);
    assert.match(view, /aria-pressed=\{active\}/);
    const card = readSource(CARD);
    assert.match(card, /aria-label=\{`Why \$\{provider\.name\} cannot be connected yet`\}/);
    assert.match(card, /aria-label=\{`\$\{provider\.name\} developer documentation \(opens in a new tab\)`\}/);
  });

  it("lays out the hub without forcing a wide canvas", () => {
    const view = readSource(VIEW);
    assert.match(view, /max-w-5xl mx-auto px-4/);
    assert.match(view, /grid grid-cols-1 lg:grid-cols-2/);
    assert.match(view, /grid grid-cols-2 sm:grid-cols-4/);
    assert.match(view, /flex gap-1\.5 flex-wrap min-w-0/);
    assert.match(view, /space-y-5 min-w-0/);
    const card = readSource(CARD);
    assert.match(card, /flex flex-col gap-3 min-w-0/);
    assert.match(card, /min-w-0 flex-1/);
  });

  it("marks the brand glyphs as decorative", () => {
    const component = readSource(MARK_COMPONENT);
    assert.match(component, /aria-hidden="true"/);
    assert.match(component, /focusable="false"/);
    assert.match(component, /viewBox=\{BRAND_VIEWBOX\}/);
    assert.match(component, /BRAND_PATHS\[id\]/);
  });

  it("has a glyph for every platform in the registry and none extra", () => {
    const marks = readSource(MARKS);
    for (const id of EXPECTED_IDS) {
      assert.match(marks, new RegExp(`  ${id}: \\{ d: "M`), id);
    }
    assert.match(marks, /export const BRAND_VIEWBOX = "0 0 24 24"/);
    const keys = [...marks.matchAll(/^  ([a-z]+): \{ d: "/gm)].map((match) => match[1]);
    assert.deepEqual(keys, EXPECTED_IDS);
  });

  it("reaches the hub from the desktop nav and from a mobile route", () => {
    assert.match(readSource("src/app/page.tsx"), /social: ConnectionsView,/);
    assert.match(readSource("src/app/context/AppContext.tsx"), /\| "social"/);
    assert.match(readSource("src/app/context/AppContext.tsx"), /social: "radial-gradient/);
    assert.match(
      readSource("src/app/components/layout/Sidebar.tsx"),
      /\{ id: "social", label: "Connections", icon: Plug \}/
    );
    // The sidebar is hidden below lg, so Profile carries the phone route.
    assert.match(
      readSource("src/app/components/views/ProfileSettingsView.tsx"),
      /setActiveView\("social"\)/
    );
  });
});
