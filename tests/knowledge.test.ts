/**
 * Milestone 9.5 — Knowledge Centre and business intelligence foundation.
 *
 * Exercises the knowledge CRUD builders/reducer, search, persistence,
 * deterministic retrieval (updated product/policy/FAQ/service), business
 * isolation and the Inbox draft flow. No second knowledge store is involved:
 * these tests use the same workspace records the UI edits.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import type {
  BusinessPolicy,
  BusinessService,
  Product,
  WorkspaceState,
} from "../src/lib/domain/types";
import { createSeedWorkspace } from "../src/lib/domain/seed";
import { createIdFactory } from "../src/lib/domain/ids";
import { reduceWorkspace, type WorkspaceAction } from "../src/lib/workspace/reducer";
import { scenarioById } from "../src/lib/workspace/scenarios";
import {
  latestDraftForConversation,
} from "../src/lib/workspace/selectors";
import {
  buildBusinessKnowledge,
  buildPolicy,
  buildProduct,
  buildService,
  filterPolicies,
  filterProducts,
  filterServices,
  knowledgeCounts,
  scopedPolicies,
  scopedProducts,
  scopedServices,
} from "../src/lib/workspace/knowledge";
import { generateDeterministicReply } from "../src/lib/ai/replyEngine";
import { migrateWorkspace, parseWorkspace } from "../src/lib/workspace/storage";

const id = createIdFactory("m95");
const AT = "2026-11-16T12:00:00.000Z";
const LATER = "2026-11-16T12:30:00.000Z";
const OTHER_BIZ = "biz_other_shop";

function apply(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  return reduceWorkspace(state, action, { id });
}

function draftFor(
  state: WorkspaceState,
  message: string,
  conversationId = "conv_neha"
) {
  return generateDeterministicReply(
    {
      message,
      business: state.business,
      profile: state.profile,
      products: state.products,
      policies: state.policies,
      services: state.services,
      conversation: state.conversations.find((c) => c.id === conversationId),
    },
    AT
  );
}

function addProduct(
  state: WorkspaceState,
  overrides: Partial<Parameters<typeof buildProduct>[0]> = {}
): { state: WorkspaceState; product: Product } {
  const result = buildProduct(
    {
      name: "Linen Shirt",
      sku: "BB-LS-001",
      category: "Tops",
      description: "Breathable linen shirt.",
      priceInr: 1299,
      sizes: ["S", "M", "L"],
      fitNote: "Relaxed fit.",
      stock: "in_stock",
      ...overrides,
    },
    { id: "prod_linen", businessId: state.business.id, at: AT }
  );
  assert.ok(result.ok);
  return {
    state: apply(state, { type: "product_saved", product: result.value, at: AT }),
    product: result.value,
  };
}

function addService(
  state: WorkspaceState,
  overrides: Partial<Parameters<typeof buildService>[0]> = {}
): { state: WorkspaceState; service: BusinessService } {
  const result = buildService(
    {
      name: "Gift wrapping",
      description: "We wrap gifts in-store for ₹99.",
      requires: ["Order number"],
      ...overrides,
    },
    { id: "svc_gift", businessId: state.business.id, at: AT }
  );
  assert.ok(result.ok);
  return {
    state: apply(state, { type: "service_saved", service: result.value, at: AT }),
    service: result.value,
  };
}

function addPolicy(
  state: WorkspaceState,
  overrides: Partial<Parameters<typeof buildPolicy>[0]> = {}
): { state: WorkspaceState; policy: BusinessPolicy } {
  const result = buildPolicy(
    {
      kind: "faq",
      title: "Do you offer gift wrapping?",
      summary: "Free gift wrap on request.",
      details: ["Do you offer gift wrapping?", "Yes, gift wrapping is free on request."],
      ...overrides,
    },
    { id: "pol_gift", businessId: state.business.id, at: AT }
  );
  assert.ok(result.ok);
  return {
    state: apply(state, { type: "policy_saved", policy: result.value, at: AT }),
    policy: result.value,
  };
}

describe("M9.5 — knowledge CRUD", () => {
  it("adds a product and keeps the existing product model", () => {
    const base = createSeedWorkspace();
    const { state, product } = addProduct(base);

    assert.equal(scopedProducts(state).length, scopedProducts(base).length + 1);
    assert.equal(product.businessId, state.business.id);
    assert.equal(product.priceInr, 1299);
    assert.deepEqual(product.sizes, ["S", "M", "L"]);
    assert.equal(product.updatedAt, AT);
    assert.equal(state.conversations.length, base.conversations.length);
  });

  it("edits a product in place, preserving its id and created date", () => {
    const base = createSeedWorkspace();
    const original = scopedProducts(base).find((p) => p.id === "prod_floral");
    assert.ok(original);

    const result = buildProduct(
      {
        id: original.id,
        name: original.name,
        sku: original.sku,
        category: original.category,
        description: original.description,
        priceInr: 1999,
        sizes: original.sizes,
        fitNote: original.fitNote,
        stock: "low_stock",
      },
      {
        id: "ignored",
        businessId: base.business.id,
        at: LATER,
        existing: original,
      }
    );
    assert.ok(result.ok);
    const state = apply(base, { type: "product_saved", product: result.value, at: LATER });
    const saved = scopedProducts(state).find((p) => p.id === original.id);
    assert.ok(saved);
    assert.equal(saved.priceInr, 1999);
    assert.equal(saved.stock, "low_stock");
    assert.equal(saved.createdAt, original.createdAt);
    assert.equal(saved.updatedAt, LATER);
    assert.equal(scopedProducts(state).length, scopedProducts(base).length);
  });

  it("refuses invalid product input and deletes an existing product", () => {
    const base = createSeedWorkspace();
    const context = { id: "prod_bad", businessId: base.business.id, at: AT };

    assert.equal(
      buildProduct(
        { ...addProduct(base).product, name: " ", id: undefined },
        context
      ).ok,
      false
    );
    assert.equal(
      buildProduct(
        { ...addProduct(base).product, priceInr: -1, id: undefined },
        context
      ).ok,
      false
    );
    assert.equal(
      buildProduct(
        { ...addProduct(base).product, sizes: [], id: undefined },
        context
      ).ok,
      false
    );

    const deleted = apply(base, {
      type: "product_deleted",
      productId: "prod_floral",
      at: LATER,
    });
    assert.equal(
      scopedProducts(deleted).some((product) => product.id === "prod_floral"),
      false
    );
  });

  it("adds, edits and deletes a service", () => {
    const base = createSeedWorkspace();
    const added = addService(base);
    assert.ok(scopedServices(added.state).some((s) => s.id === "svc_gift"));

    const edited = buildService(
      { ...added.service, description: "Gift wrap with a handwritten note." },
      {
        id: "ignored",
        businessId: added.state.business.id,
        at: LATER,
        existing: added.service,
      }
    );
    assert.ok(edited.ok);
    const saved = apply(added.state, { type: "service_saved", service: edited.value, at: LATER });
    assert.match(
      scopedServices(saved).find((s) => s.id === "svc_gift")?.description ?? "",
      /handwritten note/
    );

    const deleted = apply(saved, { type: "service_deleted", serviceId: "svc_gift", at: LATER });
    assert.equal(scopedServices(deleted).some((s) => s.id === "svc_gift"), false);
  });

  it("adds an FAQ with the answer in details[1], edits it and deletes it", () => {
    const base = createSeedWorkspace();
    const added = addPolicy(base);
    assert.equal(added.policy.kind, "faq");
    assert.deepEqual(added.policy.details, [
      "Do you offer gift wrapping?",
      "Yes, gift wrapping is free on request.",
    ]);

    const edited = buildPolicy(
      {
        kind: "faq",
        title: "Do you offer gift wrapping?",
        summary: "Gift wrap costs ₹49.",
        details: ["Do you offer gift wrapping?", "Gift wrapping costs ₹49."],
      },
      {
        id: "ignored",
        businessId: added.state.business.id,
        at: LATER,
        existing: added.policy,
      }
    );
    assert.ok(edited.ok);
    const saved = apply(added.state, { type: "policy_saved", policy: edited.value, at: LATER });
    assert.match(
      scopedPolicies(saved).find((p) => p.id === "pol_gift")?.details[1] ?? "",
      /₹49/
    );

    const deleted = apply(saved, { type: "policy_deleted", policyId: "pol_gift", at: LATER });
    assert.equal(scopedPolicies(deleted).some((p) => p.id === "pol_gift"), false);
  });

  it("validates policies and business profile input", () => {
    const base = createSeedWorkspace();
    const context = { id: "pol_bad", businessId: base.business.id, at: AT };

    assert.equal(
      buildPolicy({ kind: "faq", title: "Q", summary: "", details: [] }, context).ok,
      false
    );
    assert.equal(
      buildPolicy(
        { kind: "delivery", title: "Delivery", summary: "", details: [] },
        context
      ).ok,
      false
    );

    const business = buildBusinessKnowledge(
      {
        name: base.business.name,
        handle: "no-at-sign",
        category: base.business.category,
        city: base.business.city,
        tagline: base.profile.tagline,
        storeType: base.profile.storeType,
        phoneMasked: base.profile.phoneMasked,
        email: base.profile.email,
        region: base.profile.region,
        days: base.profile.days,
      },
      { business: base.business, profile: base.profile },
      AT
    );
    assert.equal(business.ok, false);
  });
});

describe("M9.5 — business profile knowledge", () => {
  it("saves editable business/profile fields while preserving shell-owned fields", () => {
    const base = createSeedWorkspace();
    const built = buildBusinessKnowledge(
      {
        name: "Bloom Boutique Studio",
        handle: "@bloom.studio",
        category: "Apparel & Accessories",
        city: "Pune",
        tagline: "Thoughtful everyday wear.",
        storeType: "Dressing / Apparel",
        phoneMasked: "+91 ••••• 0000",
        email: "hello@bloom.demo",
        region: "Maharashtra",
        days: "Monday to Friday",
      },
      { business: base.business, profile: base.profile },
      LATER
    );
    assert.ok(built.ok);

    const tampered = {
      ...built.value.profile,
      ownerName: "Not The Owner",
      hours: { open: "00:00", close: "01:00" },
    };
    const state = apply(base, {
      type: "business_profile_saved",
      business: built.value.business,
      profile: tampered,
      at: LATER,
    });

    assert.equal(state.business.name, "Bloom Boutique Studio");
    assert.equal(state.business.handle, "@bloom.studio");
    assert.equal(state.profile.tagline, "Thoughtful everyday wear.");
    assert.equal(state.profile.city, "Pune");
    assert.equal(state.profile.days, "Monday to Friday");
    // Owned by the Community shell / Profile screen.
    assert.equal(state.profile.ownerName, base.profile.ownerName);
    assert.deepEqual(state.profile.hours, base.profile.hours);
  });

  it("changes the hours answer in the next draft", () => {
    const base = createSeedWorkspace();
    const built = buildBusinessKnowledge(
      {
        name: base.business.name,
        handle: base.business.handle,
        category: base.business.category,
        city: base.business.city,
        tagline: base.profile.tagline,
        storeType: base.profile.storeType,
        phoneMasked: base.profile.phoneMasked,
        email: base.profile.email,
        region: base.profile.region,
        days: "Monday to Friday",
      },
      { business: base.business, profile: base.profile },
      LATER
    );
    assert.ok(built.ok);
    const state = apply(base, {
      type: "business_profile_saved",
      business: built.value.business,
      profile: built.value.profile,
      at: LATER,
    });

    const output = draftFor(state, "What are your store hours?");
    assert.match(output.body, /Monday to Friday/);
    assert.ok(output.sources.some((source) => source.kind === "profile"));
  });
});

describe("M9.5 — search and counts", () => {
  it("filters products by name, SKU, price and description", () => {
    const state = createSeedWorkspace();
    const products = scopedProducts(state);

    assert.equal(filterProducts(products, "floral").length, 1);
    assert.equal(filterProducts(products, "BB-KU-204").length, 1);
    assert.equal(filterProducts(products, "1499").length, 1);
    assert.equal(filterProducts(products, "occassion-with-a-typo").length, 0);
    assert.equal(filterProducts(products, "").length, products.length);
  });

  it("filters services and policies, including FAQ wording", () => {
    const state = createSeedWorkspace();
    const services = scopedServices(state);
    const policies = scopedPolicies(state);

    assert.equal(filterServices(services, "styling").length, 1);
    assert.equal(filterServices(services, "measurements").length, 1);
    assert.ok(filterPolicies(policies, "cash on delivery").length >= 1);
    assert.ok(filterPolicies(policies, "FAQ").every((policy) => policy.kind === "faq"));
  });

  it("counts scoped knowledge without foreign rows", () => {
    const state = createSeedWorkspace();
    const counts = knowledgeCounts(state);
    assert.equal(counts.products, scopedProducts(state).length);
    assert.equal(counts.services, scopedServices(state).length);
    assert.equal(
      counts.policies + counts.faqs,
      scopedPolicies(state).length
    );
    assert.ok(counts.faqs > 0);
  });
});

describe("M9.5 — retrieval accuracy and missing knowledge", () => {
  it("uses an edited product price in the next draft and source detail", () => {
    const base = createSeedWorkspace();
    const original = scopedProducts(base).find((p) => p.id === "prod_floral");
    assert.ok(original);

    const built = buildProduct(
      {
        id: original.id,
        name: original.name,
        sku: original.sku,
        category: original.category,
        description: original.description,
        priceInr: 2345,
        sizes: original.sizes,
        fitNote: original.fitNote,
        stock: original.stock,
      },
      { id: "ignored", businessId: base.business.id, at: AT, existing: original }
    );
    assert.ok(built.ok);
    const state = apply(base, { type: "product_saved", product: built.value, at: AT });

    const output = draftFor(state, "How much is the Summer Floral Dress?");
    assert.match(output.body, /₹2,345/);
    assert.ok(
      output.sources.some(
        (source) =>
          source.kind === "product" &&
          source.id === "prod_floral" &&
          source.detail.includes("₹2,345")
      )
    );
    assert.equal(output.requiresOwnerConfirmation, false);
  });

  it("retrieves a newly added product by its name", () => {
    const { state } = addProduct(createSeedWorkspace(), {
      name: "Linen Shirt",
      description: "Breathable linen shirt for summer.",
      priceInr: 1499,
    });
    const output = draftFor(state, "What is the price of the Linen Shirt?");
    assert.match(output.body, /₹1,499/);
    assert.match(output.body, /Linen Shirt/);
    assert.ok(output.sources.some((source) => source.id === "prod_linen"));
  });

  it("uses an edited delivery policy and escalates when it is deleted", () => {
    const base = createSeedWorkspace();
    const delivery = scopedPolicies(base).find((policy) => policy.id === "pol_delivery");
    assert.ok(delivery);
    const built = buildPolicy(
      {
        kind: "delivery",
        title: "Delivery",
        summary: "2 business days across India.",
        details: [
          "Standard delivery takes 2 business days across India.",
          "Delivery is free on all orders.",
        ],
      },
      { id: "ignored", businessId: base.business.id, at: AT, existing: delivery }
    );
    assert.ok(built.ok);
    const updated = apply(base, { type: "policy_saved", policy: built.value, at: AT });

    const answer = draftFor(updated, "How long does delivery take?");
    assert.match(answer.body, /2 business days/);
    assert.ok(answer.sources.some((source) => source.id === "pol_delivery"));
    assert.equal(answer.requiresOwnerConfirmation, false);

    const removed = apply(updated, {
      type: "policy_deleted",
      policyId: "pol_delivery",
      at: LATER,
    });
    const escalated = draftFor(removed, "How long does delivery take?");
    assert.equal(escalated.requiresOwnerConfirmation, true);
    assert.doesNotMatch(escalated.body, /2 business days/);
    assert.match(escalated.escalatedReason ?? "", /knowledge base/i);
  });

  it("quotes a newly added FAQ when the customer wording matches", () => {
    const { state } = addPolicy(createSeedWorkspace());
    const output = draftFor(state, "Can you gift wrap my order?");
    assert.match(output.body, /gift wrapping is free on request/i);
    assert.ok(output.sources.some((source) => source.id === "pol_gift"));
    assert.equal(output.requiresOwnerConfirmation, false);
    assert.match(output.summary, /FAQ answer/);
  });

  it("answers a service question from the service record", () => {
    const { state } = addService(createSeedWorkspace());
    const output = draftFor(state, "Tell me about gift wrapping");
    assert.match(output.body, /wrap gifts in-store/);
    assert.match(output.body, /order number/i);
    assert.ok(output.sources.some((source) => source.kind === "service" && source.id === "svc_gift"));
  });

  it("escalates an unsupported question instead of inventing an answer", () => {
    const state = createSeedWorkspace();
    const output = draftFor(state, "Do you sell gift cards?");
    assert.equal(output.requiresOwnerConfirmation, true);
    assert.match(output.escalatedReason ?? "", /Outside the business knowledge base/);
    assert.match(output.body, /don't have a confirmed answer/);
    assert.doesNotMatch(output.body, /yes|gift card|₹/i);
    assert.ok(output.sources.length > 0, "the support policy explains the escalation");
  });

  it("escalates a price question for a deleted product rather than quoting a stale price", () => {
    const base = createSeedWorkspace();
    const removed = apply(base, {
      type: "product_deleted",
      productId: "prod_floral",
      at: LATER,
    });
    // No conversation context: the deleted product's id cannot be resolved.
    const output = draftFor(removed, "How much is the Summer Floral Dress?", "conv_none");
    assert.equal(output.requiresOwnerConfirmation, true);
    assert.doesNotMatch(output.body, /₹1,499/);
    assert.match(output.escalatedReason ?? "", /Product could not be identified/);
  });
});

describe("M9.5 — business isolation", () => {
  it("refuses reducer writes and deletes for another business", () => {
    const base = createSeedWorkspace();
    const foreignProduct: Product = {
      ...scopedProducts(base)[0],
      id: "prod_foreign",
      businessId: OTHER_BIZ,
      name: "Foreign Product",
    };
    const foreignService: BusinessService = {
      ...scopedServices(base)[0],
      id: "svc_foreign",
      businessId: OTHER_BIZ,
      name: "Foreign Service",
    };
    const foreignPolicy: BusinessPolicy = {
      ...scopedPolicies(base)[0],
      id: "pol_foreign",
      businessId: OTHER_BIZ,
      title: "Foreign Policy",
    };

    assert.equal(
      apply(base, { type: "product_saved", product: foreignProduct, at: AT }),
      base
    );
    assert.equal(
      apply(base, { type: "service_saved", service: foreignService, at: AT }),
      base
    );
    assert.equal(
      apply(base, { type: "policy_saved", policy: foreignPolicy, at: AT }),
      base
    );
    assert.equal(
      apply(base, { type: "product_deleted", productId: "prod_foreign", at: AT }),
      base
    );
    assert.equal(
      apply(base, { type: "business_profile_saved", business: { ...base.business, id: OTHER_BIZ }, profile: base.profile, at: AT }),
      base
    );
  });

  it("never retrieves a foreign product, FAQ or service", () => {
    const base = createSeedWorkspace();
    const foreignProduct: Product = {
      ...scopedProducts(base)[0],
      id: "prod_foreign",
      businessId: OTHER_BIZ,
      name: "Foreign Linen Shirt",
      priceInr: 11,
    };
    const foreignFaq: BusinessPolicy = {
      ...scopedPolicies(base).find((p) => p.kind === "faq")!,
      id: "pol_foreign_faq",
      businessId: OTHER_BIZ,
      kind: "faq",
      title: "Do you sell gift cards?",
      details: ["Do you sell gift cards?", "Yes, foreign store gift cards exist."],
    };
    const foreignService: BusinessService = {
      ...scopedServices(base)[0],
      id: "svc_foreign",
      businessId: OTHER_BIZ,
      name: "Foreign concierge",
      description: "A foreign service that must never be quoted.",
    };
    const mixed: WorkspaceState = {
      ...base,
      products: [...base.products, foreignProduct],
      policies: [...base.policies, foreignFaq],
      services: [...base.services, foreignService],
    };

    const price = draftFor(mixed, "How much is the Foreign Linen Shirt?", "conv_none");
    assert.equal(price.requiresOwnerConfirmation, true);
    assert.doesNotMatch(price.body, /₹11/);
    assert.equal(
      price.sources.some((source) => source.id === "prod_foreign"),
      false
    );

    const gift = draftFor(mixed, "Do you sell gift cards?");
    assert.equal(gift.requiresOwnerConfirmation, true);
    assert.doesNotMatch(gift.body, /foreign store gift cards/i);
    assert.equal(
      gift.sources.some((source) => source.id === "pol_foreign_faq"),
      false
    );

    const service = draftFor(mixed, "Tell me about the foreign concierge");
    assert.equal(
      service.sources.some((source) => source.id === "svc_foreign"),
      false
    );
  });

  it("keeps scoped selectors and counts free of foreign rows", () => {
    const base = createSeedWorkspace();
    const mixed: WorkspaceState = {
      ...base,
      products: [
        ...base.products,
        { ...scopedProducts(base)[0], id: "prod_foreign", businessId: OTHER_BIZ },
      ],
      policies: [
        ...base.policies,
        { ...scopedPolicies(base)[0], id: "pol_foreign", businessId: OTHER_BIZ },
      ],
      services: [
        ...base.services,
        { ...scopedServices(base)[0], id: "svc_foreign", businessId: OTHER_BIZ },
      ],
    };

    assert.equal(scopedProducts(mixed).length, scopedProducts(base).length);
    assert.equal(scopedPolicies(mixed).length, scopedPolicies(base).length);
    assert.equal(scopedServices(mixed).length, scopedServices(base).length);
    assert.deepEqual(knowledgeCounts(mixed), knowledgeCounts(base));
  });
});

describe("M9.5 — persistence and Inbox integration", () => {
  it("persists knowledge edits through a storage round trip", () => {
    let state = createSeedWorkspace();
    state = addProduct(state).state;
    state = addService(state).state;
    state = addPolicy(state).state;
    const built = buildBusinessKnowledge(
      {
        name: "Bloom Boutique Studio",
        handle: "@bloom.studio",
        category: state.business.category,
        city: state.business.city,
        tagline: "Saved knowledge.",
        storeType: state.profile.storeType,
        phoneMasked: state.profile.phoneMasked,
        email: state.profile.email,
        region: state.profile.region,
        days: "Monday to Friday",
      },
      { business: state.business, profile: state.profile },
      AT
    );
    assert.ok(built.ok);
    state = apply(state, {
      type: "business_profile_saved",
      business: built.value.business,
      profile: built.value.profile,
      at: AT,
    });

    const restored = migrateWorkspace(JSON.parse(JSON.stringify(state)));
    assert.ok(restored);
    assert.ok(restored.products.some((product) => product.id === "prod_linen"));
    assert.ok(restored.services.some((service) => service.id === "svc_gift"));
    assert.ok(restored.policies.some((policy) => policy.id === "pol_gift"));
    assert.equal(restored.business.name, "Bloom Boutique Studio");
    assert.equal(restored.profile.days, "Monday to Friday");

    const fromJson = parseWorkspace(JSON.stringify(state));
    assert.ok(fromJson);
    assert.equal(
      fromJson.products.find((product) => product.id === "prod_linen")?.priceInr,
      1299
    );
  });

  it("feeds an edited price into a real enquiry draft", () => {
    let state = createSeedWorkspace();
    const original = scopedProducts(state).find((p) => p.id === "prod_floral");
    assert.ok(original);
    const built = buildProduct(
      {
        id: original.id,
        name: original.name,
        sku: original.sku,
        category: original.category,
        description: original.description,
        priceInr: 1599,
        sizes: original.sizes,
        fitNote: original.fitNote,
        stock: original.stock,
      },
      { id: "ignored", businessId: state.business.id, at: AT, existing: original }
    );
    assert.ok(built.ok);
    state = apply(state, { type: "product_saved", product: built.value, at: AT });

    const scenario = scenarioById("scn_price");
    assert.ok(scenario);
    state = apply(state, {
      type: "enquiry_received",
      scenario,
      conversationId: "conv_knowledge",
      at: AT,
    });

    const output = draftFor(state, scenario.message, "conv_knowledge");
    state = apply(state, {
      type: "draft_generated",
      conversationId: "conv_knowledge",
      output,
      at: AT,
    });

    const draft = latestDraftForConversation(state, "conv_knowledge");
    assert.ok(draft);
    assert.match(draft.body, /₹1,599/);
    assert.ok(draft.sources.some((source) => source.id === "prod_floral"));
    assert.equal(draft.providerLabel, "BizConnect draft engine (template)");
    assert.equal(draft.modelLabel, "deterministic-template");
  });

  it("escalates the next Inbox draft after the needed knowledge is deleted", () => {
    let state = createSeedWorkspace();
    state = apply(state, {
      type: "product_deleted",
      productId: "prod_floral",
      at: LATER,
    });

    const scenario = scenarioById("scn_price");
    assert.ok(scenario);
    state = apply(state, {
      type: "enquiry_received",
      scenario,
      conversationId: "conv_missing",
      at: LATER,
    });
    const output = draftFor(state, scenario.message, "conv_missing");
    state = apply(state, {
      type: "draft_generated",
      conversationId: "conv_missing",
      output,
      at: LATER,
    });

    const draft = latestDraftForConversation(state, "conv_missing");
    assert.ok(draft);
    assert.equal(draft.status, "escalated");
    assert.equal(draft.requiresOwnerConfirmation, true);
    assert.doesNotMatch(draft.body, /₹1,499/);
    assert.ok(state.activity.some((activity) => activity.type === "draft_escalated"));
  });
});
