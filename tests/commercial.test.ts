/**
 * Milestone 9.4 — commercial and interaction consistency.
 *
 * Covers the one canonical price ladder, the repaired Feed/Marketplace
 * interactions, their local persistence and account isolation. These tests
 * exercise the same pure helpers the UI calls, so a regression in the local
 * actions shows up without a browser.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  PLANS,
  PLAN_ORDER,
  canUseFeature,
  limitFor,
  migrateTier,
  planFor,
} from "../src/lib/billing/plans";
import {
  MAX_FEED_COMMENT_LENGTH,
  commentsForPost,
  createFeedComment,
  localCommentCount,
  localCommentsForPost,
} from "../src/lib/community/feed";
import {
  MARKETPLACE_CATEGORIES,
  addItemToCart,
  buildLocalListing,
  cartCount,
  cartLinesFor,
  cartTotalInr,
  createMarketplaceInquiry,
  inquiriesFor,
  localListingsFor,
  removeCartLine,
} from "../src/lib/community/marketplace";
import {
  emptyCommunityRecords,
  normaliseCommunityRecords,
} from "../src/lib/community/storage";
import { MARKETPLACE_ITEMS, type Comment } from "../src/app/data/mockData";

const AT = "2026-11-16T10:00:00.000Z";
const LATER = "2026-11-16T10:05:00.000Z";
const OWNER = "store:store-boutique";
const OTHER = "persona:sam-founder";
const ITEM = MARKETPLACE_ITEMS[0];

function comment(
  id: string,
  ownerId: string,
  postId = "p1",
  body = "Looks great!"
) {
  const record = createFeedComment({
    id,
    postId,
    ownerId,
    author: ownerId === OWNER ? "Bloom Boutique" : "Sam Founder",
    avatar: "",
    body,
    createdAt: AT,
  });
  assert.ok(record);
  return record;
}

function listing(ownerId = OWNER, id = "lst_1") {
  const result = buildLocalListing(
    {
      title: "Local Automation Pack",
      description: "Saved in this browser.",
      priceInr: 1299,
      category: "Ready-Made Apps",
      tags: ["automation", "local"],
    },
    {
      id,
      ownerId,
      sellerName: "Bloom Boutique",
      sellerAvatar: "",
      createdAt: AT,
    }
  );
  assert.ok(result.ok);
  return result.listing;
}

describe("M9.4 — one canonical price ladder", () => {
  it("exposes exactly the three canonical tiers in order", () => {
    assert.deepEqual(PLAN_ORDER, ["free", "pro", "premium"]);
    assert.equal(new Set(PLAN_ORDER).size, 3);
  });

  it("derives every price label from the numeric plan price", () => {
    for (const id of PLAN_ORDER) {
      const plan = PLANS[id];
      assert.equal(
        plan.priceLabel,
        `₹${plan.limits.monthlyPriceInr.toLocaleString("en-IN")}`
      );
      if (plan.limits.yearlyPriceInr > 0) {
        assert.ok(plan.yearlyLabel);
        assert.match(
          plan.yearlyLabel,
          new RegExp(`₹${plan.limits.yearlyPriceInr.toLocaleString("en-IN")}`)
        );
      } else {
        assert.equal(plan.yearlyLabel, undefined);
      }
      assert.equal(plan.id, id);
    }
  });

  it("keeps the old Pro and Premium prices instead of the removed ₹299/₹999 ladder", () => {
    assert.equal(PLANS.pro.limits.monthlyPriceInr, 499);
    assert.equal(PLANS.premium.limits.monthlyPriceInr, 1299);
    assert.equal(PLANS.free.limits.monthlyPriceInr, 0);
  });

  it("exposes limits and entitlements from the same plan object", () => {
    assert.equal(limitFor("free", "activeLeads"), 15);
    assert.equal(limitFor("pro", "activeLeads"), 150);
    assert.equal(limitFor("premium", "conversations"), 5000);

    assert.equal(canUseFeature("free", "modelSwitcher"), false);
    assert.equal(canUseFeature("pro", "modelSwitcher"), true);
    assert.equal(canUseFeature("pro", "subAgents"), false);
    assert.equal(canUseFeature("premium", "subAgents"), true);
    assert.equal(canUseFeature("premium", "multiBusiness"), true);
  });

  it("forwards a legacy 'plus' selection to Pro without inventing a fourth tier", () => {
    assert.equal(migrateTier("plus"), "pro");
    assert.equal(migrateTier("premium"), "premium");
    assert.equal(planFor(migrateTier("plus")).name, "Pro");
    assert.equal("plus" in PLANS, false);
  });
});

describe("M9.4 — Feed comments are saved and displayed", () => {
  it("records a trimmed comment for the current account", () => {
    const record = comment("cmt_1", OWNER, "p2", "  First local comment  ");
    assert.equal(record.text, "First local comment");
    assert.equal(record.postId, "p2");
    assert.equal(record.ownerId, OWNER);
    assert.equal(localCommentCount([record], "p2", OWNER), 1);
  });

  it("rejects a blank comment and caps an oversized one", () => {
    assert.equal(
      createFeedComment({
        id: "cmt_blank",
        postId: "p1",
        ownerId: OWNER,
        author: "Bloom Boutique",
        avatar: "",
        body: "   ",
        createdAt: AT,
      }),
      null
    );

    const long = comment("cmt_long", OWNER, "p1", "x".repeat(900));
    assert.equal(long.text.length, MAX_FEED_COMMENT_LENGTH);
  });

  it("appends local comments after the seed comments, oldest first", () => {
    const seed: Comment[] = [
      { id: "seed_1", author: "Nora", avatar: "", text: "Seed", time: "1h" },
    ];
    /* The label is derived from the clock at read time, so these two fixtures are anchored
       to now: a frozen calendar date drifts past formatRelative's seven-day window. */
    const a = {
      ...comment("cmt_a", OWNER, "p1", "First"),
      createdAt: new Date(Date.now() - 20 * 60_000).toISOString(),
    };
    const b = {
      ...comment("cmt_b", OWNER, "p1", "Second"),
      createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    };

    const merged = commentsForPost("p1", seed, [b, a], OWNER);
    assert.deepEqual(
      merged.map((row) => row.id),
      ["seed_1", "cmt_a", "cmt_b"]
    );
    // The label is derived when rendered, never frozen into storage.
    assert.match(merged[merged.length - 1].time, /ago|just now/);
  });

  it("never shows another account's local comments", () => {
    const mine = comment("cmt_mine", OWNER, "p1", "Mine");
    const theirs = comment("cmt_theirs", OTHER, "p1", "Theirs");

    assert.equal(localCommentCount([mine, theirs], "p1", OWNER), 1);
    assert.deepEqual(
      localCommentsForPost([mine, theirs], "p1", OWNER).map((row) => row.id),
      ["cmt_mine"]
    );
    assert.equal(
      commentsForPost("p1", [], [mine, theirs], OWNER).some(
        (row) => row.id === "cmt_theirs"
      ),
      false
    );
  });

  it("keeps a comment attached to its post", () => {
    const a = comment("cmt_a", OWNER, "p1");
    const b = comment("cmt_b", OWNER, "p2");
    assert.equal(localCommentCount([a, b], "p1", OWNER), 1);
    assert.equal(localCommentCount([a, b], "p3", OWNER), 0);
  });
});

describe("M9.4 — Marketplace Publish is a local record", () => {
  it("converts a valid draft into the existing MarketplaceItem shape", () => {
    const saved = listing();
    assert.equal(saved.item.name, "Local Automation Pack");
    assert.equal(saved.item.priceINR, 1299);
    assert.equal(saved.item.price, Math.round(1299 / 83));
    assert.equal(saved.item.category, "Ready-Made Apps");
    assert.equal(saved.item.sales, 0);
    assert.equal(saved.item.rating, 0);
    assert.deepEqual(saved.tags, ["automation", "local"]);
    assert.equal(saved.ownerId, OWNER);
  });

  it("refuses a blank title, an invalid price or an unknown category", () => {
    const base = {
      title: "Valid title",
      description: "",
      priceInr: 100,
      category: "Ready-Made Apps" as const,
      tags: [],
    };
    const context = {
      id: "lst_x",
      ownerId: OWNER,
      sellerName: "Bloom Boutique",
      sellerAvatar: "",
      createdAt: AT,
    };

    assert.equal(buildLocalListing({ ...base, title: "  " }, context).ok, false);
    assert.equal(buildLocalListing({ ...base, priceInr: -1 }, context).ok, false);
    assert.equal(buildLocalListing({ ...base, priceInr: Number.NaN }, context).ok, false);
    assert.equal(
      buildLocalListing(
        { ...base, category: "Not a category" as never },
        context
      ).ok,
      false
    );
  });

  it("keeps a published listing private to its account", () => {
    const mine = listing(OWNER, "lst_mine");
    const theirs = listing(OTHER, "lst_theirs");

    assert.deepEqual(
      localListingsFor([mine, theirs], OWNER).map((row) => row.id),
      ["lst_mine"]
    );
    assert.deepEqual(
      localListingsFor([mine, theirs], OTHER).map((row) => row.id),
      ["lst_theirs"]
    );
  });

  it("exposes the same four marketplace categories used by the UI", () => {
    assert.deepEqual(
      [...MARKETPLACE_CATEGORIES],
      [
        "Ready-Made Apps",
        "Custom AI Chatbots",
        "Website Setups",
        "E-Commerce Scripts",
      ]
    );
  });
});

describe("M9.4 — Inquire and Add to Cart are meaningful local actions", () => {
  it("records an inquiry snapshot with explicit no-message wording", () => {
    const inquiry = createMarketplaceInquiry(ITEM, {
      id: "inq_1",
      ownerId: OWNER,
      createdAt: AT,
    });

    assert.equal(inquiry.itemId, ITEM.id);
    assert.equal(inquiry.itemName, ITEM.name);
    assert.equal(inquiry.sellerName, ITEM.sellerName);
    assert.equal(inquiry.priceInr, ITEM.priceINR);
    assert.match(inquiry.note, /Recorded locally/);
    assert.match(inquiry.note, /no message was sent/);
    assert.match(inquiry.note, new RegExp(ITEM.sellerName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  });

  it("keeps recorded inquiries private and newest first", () => {
    const a = createMarketplaceInquiry(ITEM, {
      id: "inq_a",
      ownerId: OWNER,
      createdAt: AT,
    });
    const b = {
      ...createMarketplaceInquiry(MARKETPLACE_ITEMS[1], {
        id: "inq_b",
        ownerId: OWNER,
        createdAt: LATER,
      }),
    };
    const foreign = createMarketplaceInquiry(ITEM, {
      id: "inq_foreign",
      ownerId: OTHER,
      createdAt: LATER,
    });

    assert.deepEqual(
      inquiriesFor([a, b, foreign], OWNER).map((row) => row.id),
      ["inq_b", "inq_a"]
    );
    assert.deepEqual(
      inquiriesFor([a, b, foreign], OTHER).map((row) => row.id),
      ["inq_foreign"]
    );
  });

  it("merges a repeated cart item into one line", () => {
    let lines = addItemToCart([], ITEM, {
      id: "cart_1",
      ownerId: OWNER,
      at: AT,
    });
    assert.equal(lines.length, 1);
    assert.equal(cartCount(lines), 1);

    lines = addItemToCart(lines, ITEM, {
      id: "cart_2",
      ownerId: OWNER,
      at: LATER,
    });
    assert.equal(lines.length, 1);
    assert.equal(cartCount(lines), 2);
    assert.equal(lines[0].quantity, 2);
    assert.equal(cartTotalInr(lines), ITEM.priceINR * 2);
  });

  it("adds a different item as its own line and totals the local cart", () => {
    let lines = addItemToCart([], ITEM, {
      id: "cart_1",
      ownerId: OWNER,
      at: AT,
    });
    const other = MARKETPLACE_ITEMS[1];
    lines = addItemToCart(lines, other, {
      id: "cart_2",
      ownerId: OWNER,
      at: LATER,
    });

    assert.equal(cartLinesFor(lines, OWNER).length, 2);
    assert.equal(cartCount(lines), 2);
    assert.equal(cartTotalInr(lines), ITEM.priceINR + other.priceINR);
  });

  it("isolates the cart by account and only removes the owner's line", () => {
    const mine = addItemToCart([], ITEM, {
      id: "cart_mine",
      ownerId: OWNER,
      at: AT,
    });
    const theirs = addItemToCart([], ITEM, {
      id: "cart_theirs",
      ownerId: OTHER,
      at: AT,
    });
    const lines = [...mine, ...theirs];

    assert.deepEqual(
      cartLinesFor(lines, OWNER).map((line) => line.id),
      ["cart_mine"]
    );

    const after = removeCartLine(lines, OWNER, "cart_theirs");
    assert.equal(after.length, 2, "another account's line is never removed");
    assert.equal(removeCartLine(lines, OWNER, "cart_mine").length, 1);
  });
});

describe("M9.4 — local persistence and isolation", () => {
  it("round-trips all Community records through storage", () => {
    const commentRecord = comment("cmt_persist", OWNER, "p1", "Saved locally");
    const saved = listing();
    const inquiry = createMarketplaceInquiry(ITEM, {
      id: "inq_persist",
      ownerId: OWNER,
      createdAt: AT,
    });
    const cart = addItemToCart([], ITEM, {
      id: "cart_persist",
      ownerId: OWNER,
      at: AT,
    });

    const before = {
      feedComments: [commentRecord],
      marketplaceListings: [saved],
      marketplaceInquiries: [inquiry],
      marketplaceCart: cart,
    };
    const restored = normaliseCommunityRecords(
      JSON.parse(JSON.stringify(before))
    );

    assert.deepEqual(restored, before);
    assert.equal(localCommentCount(restored.feedComments, "p1", OWNER), 1);
    assert.equal(localListingsFor(restored.marketplaceListings, OWNER).length, 1);
    assert.equal(inquiriesFor(restored.marketplaceInquiries, OWNER).length, 1);
    assert.equal(cartCount(restored.marketplaceCart), 1);
  });

  it("restores missing Community fields from an older payload as empty", () => {
    assert.deepEqual(normaliseCommunityRecords({ tier: "pro" }), emptyCommunityRecords());
    assert.deepEqual(normaliseCommunityRecords(null), emptyCommunityRecords());
    assert.deepEqual(normaliseCommunityRecords("nope"), emptyCommunityRecords());
  });

  it("drops malformed rows but keeps every valid record", () => {
    const valid = listing();
    const restored = normaliseCommunityRecords({
      feedComments: [comment("cmt_ok", OWNER), { id: "broken" }],
      marketplaceListings: [valid, { id: "lst_broken", ownerId: OWNER }],
      marketplaceInquiries: [
        createMarketplaceInquiry(ITEM, {
          id: "inq_ok",
          ownerId: OWNER,
          createdAt: AT,
        }),
        { id: "inq_broken" },
      ],
      marketplaceCart: [
        ...addItemToCart([], ITEM, {
          id: "cart_ok",
          ownerId: OWNER,
          at: AT,
        }),
        { id: "cart_broken" },
      ],
    });

    assert.equal(restored.feedComments.length, 1);
    assert.equal(restored.marketplaceListings.length, 1);
    assert.equal(restored.marketplaceInquiries.length, 1);
    assert.equal(restored.marketplaceCart.length, 1);
  });

  it("preserves another account's stored records without exposing them", () => {
    const mine = listing(OWNER, "lst_mine");
    const theirs = listing(OTHER, "lst_theirs");
    const restored = normaliseCommunityRecords({
      marketplaceListings: [mine, theirs],
      feedComments: [
        comment("cmt_mine", OWNER),
        comment("cmt_theirs", OTHER),
      ],
    });

    assert.equal(restored.marketplaceListings.length, 2);
    assert.equal(restored.feedComments.length, 2);
    assert.equal(localListingsFor(restored.marketplaceListings, OWNER).length, 1);
    assert.equal(localCommentCount(restored.feedComments, "p1", OWNER), 1);
  });
});
