/**
 * Milestone 9.6 — reliability and consistency regressions.
 *
 * The AI Hub and Inbox share one daily allowance; the Marketplace refuses an
 * inquiry against the active account's own listing; and shared AI usage
 * survives the workspace storage round trip.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createSeedWorkspace } from "../src/lib/domain/seed";
import { createIdFactory } from "../src/lib/domain/ids";
import { dayKeyOf } from "../src/lib/domain/format";
import {
  aiQuotaNotice,
  planFor,
  remainingAiRequests,
} from "../src/lib/billing/plans";
import {
  reduceWorkspace,
  type WorkspaceAction,
} from "../src/lib/workspace/reducer";
import { aiDraftsUsedToday } from "../src/lib/workspace/selectors";
import { migrateWorkspace } from "../src/lib/workspace/storage";
import {
  buildLocalListing,
  isOwnMarketplaceItem,
  localListingsFor,
  type LocalMarketplaceListing,
} from "../src/lib/community/marketplace";
import type { WorkspaceState } from "../src/lib/domain/types";

const id = createIdFactory("m96");
const AT = "2026-11-16T12:00:00.000Z";
const NEXT_DAY = "2026-11-17T09:00:00.000Z";

function apply(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  return reduceWorkspace(state, action, { id });
}

function listing(ownerId: string, itemId = "lst_own"): LocalMarketplaceListing {
  const result = buildLocalListing(
    {
      title: "My local automation pack",
      description: "Saved by this account.",
      priceInr: 999,
      category: "Ready-Made Apps",
      tags: ["local"],
    },
    {
      id: itemId,
      ownerId,
      sellerName: "Bloom Boutique",
      sellerAvatar: "",
      createdAt: AT,
    }
  );
  assert.ok(result.ok);
  return result.listing;
}

describe("M9.6 — one shared AI allowance", () => {
  it("records an AI Hub request in the same daily usage as Inbox drafts", () => {
    const base = createSeedWorkspace();
    assert.equal(base.usage.aiDrafts, 0);
    const next = apply(base, { type: "ai_usage_recorded", at: AT });

    assert.equal(next.usage.aiDrafts, 1);
    assert.equal(next.usage.dayKey, dayKeyOf(new Date(AT).getTime()));
    assert.equal(aiDraftsUsedToday(next, dayKeyOf(new Date(AT).getTime())), 1);
    // Usage only: no fake conversation, draft or activity event is created.
    assert.equal(next.conversations.length, base.conversations.length);
    assert.equal(next.drafts.length, base.drafts.length);
    assert.equal(next.activity.length, base.activity.length);
  });

  it("increments off the same counter and resets on a new local day", () => {
    let state = createSeedWorkspace();
    state = apply(state, { type: "ai_usage_recorded", at: AT });
    state = apply(state, { type: "ai_usage_recorded", at: AT });
    assert.equal(state.usage.aiDrafts, 2);

    state = apply(state, { type: "ai_usage_recorded", at: NEXT_DAY });
    assert.equal(state.usage.aiDrafts, 1);
    assert.equal(state.usage.dayKey, dayKeyOf(new Date(NEXT_DAY).getTime()));
  });

  it("derives remaining requests from the canonical plan ladder", () => {
    assert.equal(remainingAiRequests("free", 0), 3);
    assert.equal(remainingAiRequests("free", 2), 1);
    assert.equal(remainingAiRequests("free", 3), 0);
    assert.equal(remainingAiRequests("free", 9), 0);
    assert.equal(remainingAiRequests("free", -4), 3);
    assert.equal(remainingAiRequests("pro", 0), 25);
    assert.equal(remainingAiRequests("premium", 0), 100);
  });

  it("has one explanatory quota message for both surfaces", () => {
    const free = aiQuotaNotice("free");
    assert.match(free, /Free plan includes 3 AI requests per day/);
    assert.match(free, /shared by Inbox drafts and AI Hub replies/);
    assert.match(free, /Pro includes 25/);

    const pro = aiQuotaNotice("pro");
    assert.match(pro, /25 AI requests per day/);
    assert.match(pro, /Premium includes 100/);

    const premium = aiQuotaNotice("premium");
    assert.match(premium, /100 AI requests per day/);
    assert.doesNotMatch(premium, /includes 25/);
  });

  it("keeps the plan numbers and shared wording in the canonical plan object", () => {
    assert.equal(planFor("free").limits.aiDraftsPerDay, 3);
    assert.equal(planFor("pro").limits.aiDraftsPerDay, 25);
    assert.equal(planFor("premium").limits.aiDraftsPerDay, 100);
    assert.ok(
      planFor("free").highlights.some((line) =>
        line.includes("Inbox + AI Hub")
      )
    );
  });

  it("workspace reset restores the seed and clears the shared AI counter", () => {
    let state = createSeedWorkspace();
    state = apply(state, { type: "ai_usage_recorded", at: AT });
    assert.equal(state.usage.aiDrafts, 1);

    const seeded = createSeedWorkspace();
    state = apply(state, { type: "workspace_reset", state: seeded });
    assert.equal(state.usage.aiDrafts, 0);
    assert.equal(state.conversations.length, seeded.conversations.length);
    assert.equal(state.products.length, seeded.products.length);
  });

  it("persists shared AI usage through the workspace storage migration", () => {
    let state = createSeedWorkspace();
    state = apply(state, { type: "ai_usage_recorded", at: AT });
    state = apply(state, { type: "ai_usage_recorded", at: AT });

    const restored = migrateWorkspace(JSON.parse(JSON.stringify(state)));
    assert.ok(restored);
    assert.equal(restored.usage.dayKey, state.usage.dayKey);
    assert.equal(restored.usage.aiDrafts, 2);
    assert.equal(
      aiDraftsUsedToday(restored, dayKeyOf(new Date(AT).getTime())),
      2
    );
  });
});

describe("M9.6 — Marketplace self-inquiry", () => {
  const OWNER = "persona:alex-retail";
  const OTHER = "store:store-boutique";

  it("recognises the active account's own local listing", () => {
    const own = listing(OWNER);
    assert.equal(isOwnMarketplaceItem([own], OWNER, own.item.id), true);
    assert.equal(isOwnMarketplaceItem([own], OTHER, own.item.id), false);
    assert.equal(isOwnMarketplaceItem([own], OWNER, "mock_item"), false);
    assert.equal(isOwnMarketplaceItem([], OWNER, own.item.id), false);
  });

  it("does not confuse another account's listing with the active account", () => {
    const theirs = listing(OTHER, "lst_other");
    assert.equal(isOwnMarketplaceItem([theirs], OWNER, theirs.item.id), false);
    assert.deepEqual(
      localListingsFor([theirs], OWNER).map((row) => row.id),
      []
    );
    assert.deepEqual(
      localListingsFor([theirs], OTHER).map((row) => row.id),
      ["lst_other"]
    );
  });

  it("still recognises a published listing even after the owner switch", () => {
    const own = listing(OWNER);
    // The guard compares the record owner, not the item's seller display name.
    assert.equal(isOwnMarketplaceItem([own], OWNER, own.item.id), true);
    assert.equal(isOwnMarketplaceItem([own], "persona:sam-founder", own.item.id), false);
  });
});
