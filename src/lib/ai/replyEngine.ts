import type {
  Business,
  BusinessPolicy,
  BusinessProfile,
  BusinessService,
  Conversation,
  EnquiryIntent,
  KnowledgeSource,
  Product,
} from "../domain/types";
import { INTENT_LABELS } from "../domain/types";
import { formatInr, formatTimeRange, stockLabel } from "../domain/format";
import { detectIntent, requestedSize } from "./intent";
import {
  faqAnswer,
  faqForMessage,
  matchService,
  policyByKind,
  resolveProduct,
  retrieveKnowledge,
} from "./knowledge";

export interface ReplyEngineInput {
  message: string;
  business: Business;
  profile: BusinessProfile;
  products: Product[];
  policies: BusinessPolicy[];
  services?: BusinessService[];
  conversation?: Conversation;
}

export interface ReplyEngineOutput {
  intent: EnquiryIntent;
  intentLabel: string;
  productIds: string[];
  interestedProductId: string | null;
  sources: KnowledgeSource[];
  body: string;
  confidence: number;
  summary: string;
  signals: string[];
  requiresOwnerConfirmation: boolean;
  escalatedReason: string | null;
  providerId: string;
  providerLabel: string;
  modelLabel: string;
  generatedAt: string;
}

const PRODUCT_INTENTS: EnquiryIntent[] = ["price", "sizes", "stock"];

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function stockSentence(product: Product): string {
  if (product.stock === "in_stock") return "It is in stock right now.";
  if (product.stock === "low_stock") return "Only a few pieces are left in stock.";
  return "It is currently out of stock, so I don't want to accept an order yet.";
}

function sizeSentence(product: Product): string {
  return `It is available in ${listJoin(product.sizes)}.`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Intents whose FAQ adds something the policy answer does not already say.
 *
 * Where the policy already covers the question (payment methods, for example)
 * the FAQ is still listed as a source but is not repeated in the reply.
 */
const FAQ_QUOTED_INTENTS: EnquiryIntent[] = ["delivery", "returns", "discount", "sizes"];

/**
 * Deterministic, source-grounded draft generation.
 *
 * Every sentence is derived from a Product or BusinessPolicy that is also
 * returned in `sources`, so the owner can audit exactly what the draft is
 * based on. When the catalogue cannot answer, the draft escalates instead of
 * inventing a price, a promise or a discount.
 */
export function generateDeterministicReply(
  input: ReplyEngineInput,
  now: string = new Date().toISOString()
): ReplyEngineOutput {
  const { message, profile, conversation } = input;
  // Defence in depth: the store already passes this business's collections,
  // and the engine refuses to retrieve anything from another tenant even if a
  // foreign row reaches it.
  const products = input.products.filter(
    (product) => product.businessId === input.business.id
  );
  const policies = input.policies.filter(
    (policy) => policy.businessId === input.business.id
  );
  const services = (input.services ?? []).filter(
    (service) => service.businessId === input.business.id
  );

  const detection = detectIntent(message);
  const intent = detection.intent;
  const product = resolveProduct(message, products, conversation);
  const service = matchService(message, services);
  const owner = profile.ownerName;
  const hello = `Hi ${firstName(conversation?.customer.name ?? "there")}!`;

  const sources = retrieveKnowledge({
    intent,
    message,
    product,
    policies,
    profile,
    service,
  });
  const supportPolicy = policyByKind(policies, "support");
  const faq = faqForMessage(message, policies, intent);
  const faqAnswerText = faqAnswer(faq);
  const faqLine =
    faq && faqAnswerText ? `${faq.title} ${faqAnswerText}`.trim() : null;
  const quotedFaq = faqLine && FAQ_QUOTED_INTENTS.includes(intent) ? faqLine : null;

  let body = "";
  let confidence = 0.55;
  let requiresOwnerConfirmation = false;
  let escalatedReason: string | null = null;
  let summary = "";

  if (intent !== "support" && intent !== "unknown") confidence += 0.12;
  if (product) confidence += 0.16;
  if (service) confidence += 0.06;
  if (sources.some((source) => source.kind === "policy")) confidence += 0.08;

  /* ---------------------------------------------------------------- */
  /* 1. Sensitive messages never get an automatic answer.             */
  /* ---------------------------------------------------------------- */
  if (detection.sensitiveReason) {
    requiresOwnerConfirmation = true;
    escalatedReason = detection.sensitiveReason;
    confidence = 0.4;

    const serviceNote = service
      ? ` To move it forward we still need ${listJoin(
          service.requires.map((item) => item.toLowerCase())
        )}.`
      : "";

    if (/damaged|refund|defective|wrong item|broken|torn/i.test(detection.sensitiveReason)) {
      body =
        `${hello} I'm really sorry about that. I don't want to guess at a resolution, so I've passed this to ${owner}, ` +
        `who will confirm the refund or replacement personally and get back to you shortly.${serviceNote}`;
    } else if (/bulk|wholesale/i.test(detection.sensitiveReason)) {
      body =
        `${hello} Thanks for thinking of us. Bulk and wholesale pricing needs ${owner}'s confirmation, ` +
        `so I've passed your requirement on. ${owner} will get back to you with availability and pricing.${serviceNote}`;
    } else {
      body =
        `${hello} Thanks for reaching out. I don't want to give you the wrong answer on this, ` +
        `so I've flagged it for ${owner} to confirm personally. They will get back to you shortly.${serviceNote}`;
    }

    if (supportPolicy && !sources.some((source) => source.id === supportPolicy.id)) {
      sources.push({
        kind: "policy",
        id: supportPolicy.id,
        label: supportPolicy.title,
        detail: supportPolicy.summary,
      });
    }
    confidence = Math.min(confidence, 0.45);
    summary = `${detection.sensitiveReason} — owner confirmation required.`;
  }

  /* ---------------------------------------------------------------- */
  /* 2. Product questions with no identifiable product.               */
  /* ---------------------------------------------------------------- */
  else if (PRODUCT_INTENTS.includes(intent) && !product) {
    requiresOwnerConfirmation = true;
    escalatedReason = "Product could not be identified confidently";
    confidence = Math.min(confidence, 0.42);
    body =
      `${hello} I want to make sure I quote the right piece — could you share the product name or a photo? ` +
      `I'll confirm the exact details with ${owner} before promising anything.`;
    summary = "Product not identified — asked the customer for the product name and escalated.";
  }

  /* ---------------------------------------------------------------- */
  /* 3. Price / size / stock — answered from the catalogue only.      */
  /* ---------------------------------------------------------------- */
  else if (intent === "price" && product) {
    body =
      `${hello} The ${product.name} is ${formatInr(product.priceInr)}, inclusive of all taxes.\n\n` +
      `${stockSentence(product)} ${sizeSentence(product)}\n\n` +
      `Would you like me to keep one aside for you?`;
    confidence = clamp(confidence + 0.1, 0.35, 0.95);
    summary = `Price enquiry about the ${product.name} — answered from the product catalogue.`;
  } else if (intent === "sizes" && product) {
    const wanted = requestedSize(message);
    const unavailable = wanted !== null && !product.sizes.includes(wanted);

    if (unavailable) {
      requiresOwnerConfirmation = true;
      escalatedReason = `Size ${wanted} is not in the catalogue`;
      confidence = Math.min(confidence, 0.58);
      body =
        `${hello} The ${product.name} comes in ${listJoin(product.sizes)}. ` +
        `We don't currently stock size ${wanted}, so I won't promise it — ${owner} can confirm whether a restock is coming.`;
      summary = `Size availability question — ${wanted} is not stocked, owner confirmation required.`;
    } else {
      body =
        `${hello} The ${product.name} comes in ${listJoin(product.sizes)}. ${product.fitNote}\n\n` +
        `${stockSentence(product)}${wanted ? ` Size ${wanted} is available right now.` : ""}\n\n` +
        `${quotedFaq ? `${quotedFaq}\n\n` : ""}` +
        `Would you like me to hold your size?`;
      confidence = clamp(confidence + 0.12, 0.35, 0.95);
      summary = `Size and fit question about the ${product.name} — answered from the product catalogue.`;
    }
  } else if (intent === "stock" && product) {
    body =
      `${hello} The ${product.name} is ${formatInr(product.priceInr)} and ${stockSentence(product).toLowerCase()}\n\n` +
      `${sizeSentence(product)} Would you like me to reserve one for you?`;
    confidence = clamp(confidence + 0.1, 0.35, 0.95);
    summary = `Stock question about the ${product.name} — answered from the product catalogue.`;
  }

  /* ---------------------------------------------------------------- */
  /* 4. Policy questions — quoted from the policy, never paraphrased   */
  /*    into a promise that the policy does not make.                  */
  /* ---------------------------------------------------------------- */
  else if (intent === "delivery") {
    const policy = policyByKind(policies, "delivery");
    if (policy) {
      body =
        `${hello} ${policy.details[0]} ${policy.details[1]}\n\n` +
        `${policy.details[2]}\n\n` +
        `${quotedFaq ? `${quotedFaq}\n\n` : ""}` +
        `Share your PIN code and ${owner} will confirm the exact delivery date${conversation?.customer.city ? ` for ${conversation.customer.city}` : ""}.`;
      confidence = clamp(confidence + 0.12, 0.35, 0.95);
      summary = "Delivery timeline — answered from the delivery policy.";
    }
  } else if (intent === "returns") {
    const returns = policyByKind(policies, "returns");
    const exchanges = policyByKind(policies, "exchanges");
    if (returns) {
      body =
        `${hello} ${returns.details[0]} ${returns.details[1]}\n\n` +
        `${exchanges ? exchanges.details[0] : ""}\n\n` +
        `${quotedFaq ?? `${owner} can confirm the exchange or pickup once you share your order number.`}`;
      confidence = clamp(confidence + 0.1, 0.35, 0.95);
      summary = "Return and exchange question — answered from the returns policy.";
    }
  } else if (intent === "discount") {
    const policy = policyByKind(policies, "discounts");
    if (policy) {
      body =
        `${hello} ${policy.details.join(" ")}\n\n` +
        `${quotedFaq ? `${quotedFaq}\n\n` : ""}` +
        `Would you like me to check the offer on your specific order?`;
      confidence = clamp(confidence + 0.08, 0.35, 0.92);
      summary = "Discount request — answered from the offers policy.";
    }
  } else if (intent === "payment") {
    const policy = policyByKind(policies, "payment");
    if (policy) {
      body = `${hello} ${policy.details[0]} ${policy.details[1]}`;
      confidence = clamp(confidence + 0.1, 0.35, 0.93);
      summary = "Payment methods — answered from the payments policy.";
    }
  } else if (intent === "hours") {
    const policy = policyByKind(policies, "hours");
    body = policy
      ? `${hello} Our store hours are ${formatTimeRange(profile.hours.open, profile.hours.close)}, ${profile.days}. ${policy.details[1]}`
      : `${hello} Our store hours are ${formatTimeRange(profile.hours.open, profile.hours.close)}, ${profile.days}.`;
    confidence = clamp(confidence + 0.1, 0.35, 0.93);
    summary = "Store hours — answered from the business profile.";
  }

  /* ---------------------------------------------------------------- */
  /* 5. A matched FAQ or service adds an approved answer.             */
  /* ---------------------------------------------------------------- */
  if (
    !body &&
    faq &&
    faqAnswerText &&
    (intent === "support" || intent === "unknown")
  ) {
    body = `${hello} ${faqAnswerText}`;
    confidence = clamp(confidence + 0.08, 0.35, 0.92);
    summary = `FAQ answer — matched “${faq.title}” in the knowledge base.`;
  }

  if (!body && service && (intent === "support" || intent === "unknown")) {
    const needs =
      service.requires.length > 0
        ? ` To get started, share ${listJoin(
            service.requires.map((item) => item.toLowerCase())
          )}.`
        : "";
    body = `${hello} Yes — ${service.description}${needs}`;
    confidence = clamp(confidence + 0.06, 0.35, 0.9);
    summary = `Service question — answered from “${service.name}”.`;
  }

  /* ---------------------------------------------------------------- */
  /* 6. Fallback: never invent an answer.                             */
  /* ---------------------------------------------------------------- */
  if (!body) {
    requiresOwnerConfirmation = true;
    escalatedReason = escalatedReason ?? "Outside the business knowledge base";
    confidence = Math.min(confidence, 0.4);
    body =
      `${hello} Thanks for reaching out. I don't have a confirmed answer for this yet, so I've flagged it for ` +
      `${owner} to confirm personally. They will get back to you shortly.`;
    summary = "No confident answer in the knowledge base — escalated to the owner.";
  }

  if (requiresOwnerConfirmation) confidence = Math.min(confidence, 0.45);

  return {
    intent,
    intentLabel: INTENT_LABELS[intent],
    productIds: product ? [product.id] : [],
    interestedProductId: product ? product.id : null,
    sources,
    body,
    confidence: Number(clamp(confidence, 0.3, 0.95).toFixed(2)),
    summary,
    signals: detection.signals,
    requiresOwnerConfirmation,
    escalatedReason: requiresOwnerConfirmation ? escalatedReason : null,
    providerId: "deterministic-template",
    providerLabel: "BizConnect draft engine (template)",
    modelLabel: "deterministic-template",
    generatedAt: now,
  };
}

export function stockDescription(product: Product): string {
  return `${stockLabel(product.stock)} · ${product.sizes.join(", ")}`;
}
