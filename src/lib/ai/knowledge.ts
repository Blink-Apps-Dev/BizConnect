import type {
  BusinessPolicy,
  BusinessProfile,
  BusinessService,
  Conversation,
  EnquiryIntent,
  KnowledgeSource,
  Product,
} from "../domain/types";
import { formatTimeRange, stockLabel } from "../domain/format";

/**
 * Product recognition is alias-based on purpose: generic words like "dress"
 * or "top" are intentionally excluded so the assistant never attaches a reply
 * to the wrong product.
 */
const PRODUCT_ALIASES: Record<string, string[]> = {
  prod_floral: ["summer floral dress", "summer floral", "floral dress", "floral"],
  prod_kurti: ["classic cotton kurti", "cotton kurti", "kurti", "kurtis"],
  prod_casual: ["premium casual set", "casual set", "co-ord set", "coord set", "co-ord", "coord"],
  prod_top: ["everyday cotton top", "cotton top", "everyday top"],
  prod_party: ["elegant party wear dress", "party wear dress", "party wear", "party dress"],
  prod_traditional: ["traditional collection", "traditional", "ethnic set", "ethnic"],
};

export function productById(products: Product[], id?: string | null): Product | undefined {
  if (!id) return undefined;
  return products.find((product) => product.id === id);
}

export function matchProduct(text: string, products: Product[]): Product | null {
  const normalised = text.toLowerCase();
  let best: { product: Product; score: number } | null = null;

  for (const product of products) {
    const aliases = PRODUCT_ALIASES[product.id] ?? [product.name.toLowerCase()];
    for (const alias of aliases) {
      if (normalised.includes(alias) && (!best || alias.length > best.score)) {
        best = { product, score: alias.length };
      }
    }
  }

  return best ? best.product : null;
}

/**
 * Conversation context: "and what is the price?" should stay on the product
 * the customer already asked about.
 */
export function resolveProduct(
  text: string,
  products: Product[],
  conversation?: Pick<Conversation, "interestedProductId">
): Product | null {
  return matchProduct(text, products) ?? productById(products, conversation?.interestedProductId) ?? null;
}

const POLICY_INTENTS: Record<EnquiryIntent, string[]> = {
  price: [],
  sizes: [],
  stock: [],
  delivery: ["delivery"],
  returns: ["returns", "exchanges"],
  discount: ["discounts"],
  payment: ["payment"],
  hours: ["hours"],
  support: ["support"],
  unknown: ["support"],
};

/**
 * FAQ matching.
 *
 * An FAQ is a customer question with an approved answer. The answer may only
 * be quoted when the customer's question maps to it, so the keywords are
 * deliberately distinctive — a phrase like "offer" alone would match the
 * cash-on-delivery question as well as the discount one.
 */
const FAQ_KEYWORDS: Record<EnquiryIntent, string[]> = {
  price: ["how much", "what price"],
  sizes: ["fit note", "between sizes", "measurements"],
  stock: ["in stock", "availability"],
  delivery: ["tracking", "track my order", "shipment", "courier"],
  returns: ["arrange the pickup", "start a return", "refund"],
  discount: ["offer code", "discount code", "checkout"],
  payment: ["cash on delivery", "payment method", "upi"],
  hours: ["store hours", "what time", "timing"],
  support: [],
  unknown: [],
};

/**
 * Service matching.
 *
 * Services (bulk orders, bespoke tailoring, pop-up stalls) have no price or
 * stock, so they are recognised by the words customers actually use.
 */
const SERVICE_ALIASES: Record<string, string[]> = {
  svc_bulk: ["bulk", "wholesale", "reseller", "distributor", "in bulk"],
  svc_custom: ["custom", "bespoke", "tailor", "tailor-made", "made to order"],
  svc_styling: ["styling", "stylist", "appointment", "personalise"],
  svc_stall: ["stall", "pop-up", "popup", "stall sale"],
};

export function matchService(
  text: string,
  services: BusinessService[]
): BusinessService | null {
  const normalised = text.toLowerCase();
  let best: { service: BusinessService; score: number } | null = null;

  for (const service of services) {
    const aliases = SERVICE_ALIASES[service.id] ?? [service.name.toLowerCase()];
    for (const alias of aliases) {
      if (normalised.includes(alias) && (!best || alias.length > best.score)) {
        best = { service, score: alias.length };
      }
    }
  }

  return best ? best.service : null;
}

export function serviceSource(service: BusinessService): KnowledgeSource {
  return {
    kind: "service",
    id: service.id,
    label: service.name,
    detail: service.description,
  };
}

/**
 * The FAQ that answers this intent, if the knowledge base holds one.
 *
 * The first matching FAQ wins so the answer stays stable for a given
 * knowledge base and intent.
 */
export function faqForIntent(
  policies: BusinessPolicy[],
  intent: EnquiryIntent
): BusinessPolicy | undefined {
  const keywords = FAQ_KEYWORDS[intent] ?? [];
  if (keywords.length === 0) return undefined;

  return policies.find((policy) => {
    if (policy.kind !== "faq") return false;
    const question = `${policy.title} ${policy.details.join(" ")}`.toLowerCase();
    return keywords.some((keyword) => question.includes(keyword));
  });
}

const FAQ_STOPWORDS = new Set([
  "a", "an", "and", "are", "can", "do", "does", "for", "from", "how",
  "i", "in", "is", "it", "my", "of", "on", "or", "our", "the", "this",
  "to", "we", "what", "when", "where", "which", "who", "why", "with",
  "you", "your", "have", "has", "will", "would", "should", "could",
]);

function faqTokens(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9₹%\s]/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && !FAQ_STOPWORDS.has(token));
}

function tokensOverlap(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  return a.includes(b) || b.includes(a);
}

/**
 * Match a customer's actual wording to an FAQ question.
 *
 * Intent keywords are tried first so existing answers stay stable. New FAQs
 * are then matched by significant word overlap, which is what makes a question
 * added in the Knowledge Centre retrievable in the next draft. One long,
 * distinctive word (e.g. "parking") is enough; generic short words are not.
 */
export function faqForMessage(
  message: string,
  policies: BusinessPolicy[],
  intent: EnquiryIntent
): BusinessPolicy | undefined {
  const byIntent = faqForIntent(policies, intent);
  if (byIntent) return byIntent;

  const messageTokens = faqTokens(message);
  if (messageTokens.length === 0) return undefined;

  let best: { faq: BusinessPolicy; score: number } | null = null;
  for (const policy of policies) {
    if (policy.kind !== "faq") continue;
    const questionTokens = faqTokens(
      `${policy.title} ${policy.details[0] ?? ""}`
    );
    const overlaps = questionTokens.filter((token) =>
      messageTokens.some((other) => tokensOverlap(token, other))
    );
    const longest = overlaps.reduce((max, token) => Math.max(max, token.length), 0);
    const score = overlaps.length;

    if (score < 2 && longest < 6) continue;
    if (!best || score > best.score) best = { faq: policy, score };
  }

  return best?.faq;
}

/** The approved answer of an FAQ, if it carries one. */
export function faqAnswer(faq?: BusinessPolicy): string | null {
  if (!faq) return null;
  const answer = faq.details[1] ?? faq.details[0];
  return answer?.trim() ? answer.trim() : null;
}

function policySource(policy: BusinessPolicy): KnowledgeSource {
  return {
    kind: "policy",
    id: policy.id,
    label: policy.title,
    detail: policy.summary,
  };
}

export function productSource(product: Product): KnowledgeSource {
  return {
    kind: "product",
    id: product.id,
    label: product.name,
    detail: `₹${product.priceInr.toLocaleString("en-IN")} · ${stockLabel(product.stock)} · ${product.sizes.join(", ")}`,
  };
}

export function profileSource(profile: BusinessProfile): KnowledgeSource {
  return {
    kind: "profile",
    id: profile.id,
    label: "Business profile",
    detail: `${formatTimeRange(profile.hours.open, profile.hours.close)} · ${profile.days}`,
  };
}

export function retrieveKnowledge(input: {
  intent: EnquiryIntent;
  message?: string;
  product: Product | null;
  policies: BusinessPolicy[];
  profile: BusinessProfile;
  service?: BusinessService | null;
}): KnowledgeSource[] {
  const sources: KnowledgeSource[] = [];

  if (input.product) sources.push(productSource(input.product));
  if (input.service) sources.push(serviceSource(input.service));

  const wanted = POLICY_INTENTS[input.intent] ?? [];
  for (const policy of input.policies) {
    if (wanted.includes(policy.kind)) sources.push(policySource(policy));
  }

  const faq = faqForMessage(
    input.message ?? "",
    input.policies,
    input.intent
  );
  if (faq) sources.push(policySource(faq));

  if (input.intent === "hours") sources.push(profileSource(input.profile));

  // Never leave the panel empty: the support policy explains how the owner
  // handles anything the assistant cannot confirm.
  if (sources.length === 0) {
    const support = input.policies.find((policy) => policy.kind === "support");
    if (support) sources.push(policySource(support));
  }

  return sources;
}

export function policyByKind(
  policies: BusinessPolicy[],
  kind: BusinessPolicy["kind"]
): BusinessPolicy | undefined {
  return policies.find((policy) => policy.kind === kind);
}
