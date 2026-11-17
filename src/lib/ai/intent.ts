import type { EnquiryIntent } from "../domain/types";

export interface IntentDetection {
  intent: EnquiryIntent;
  /** Human-readable signals that matched, shown in the UI for transparency. */
  signals: string[];
  /** Set when the message must not be answered automatically. */
  sensitiveReason: string | null;
}

interface Rule {
  intent: EnquiryIntent;
  pattern: RegExp;
  signal: string;
}

/**
 * Order matters: sensitive checks run first, then the most specific business
 * intents, and `price` is last because "how much" appears in many questions.
 */
const RULES: Rule[] = [
  { intent: "discount", pattern: /\b(discount|discounts|offer|offers|sale|coupon|promo|promocode|code|percent)\b|\d{1,2}\s*%|\boff\b/i, signal: "discount language" },
  { intent: "returns", pattern: /\b(return|returns|refund|refunds|exchange|exchanges|swap|replace)\b/i, signal: "return/refund language" },
  { intent: "delivery", pattern: /\b(delivery|deliver|delivers|shipping|ship|courier|dispatch|arrive|arrival|pincode|tracking)\b|how long|kitne din/i, signal: "delivery language" },
  { intent: "sizes", pattern: /\b(sizes?|fit|fitting|measurements?|xs|xxl|xl)\b|\bsmall\b|\bmedium\b|\blarge\b/i, signal: "size language" },
  { intent: "stock", pattern: /\b(stock|available|availability|left|colour|color|colours|colors)\b/i, signal: "stock language" },
  { intent: "payment", pattern: /\b(payment|pay|upi|gpay|card|cod|cash on delivery|net banking|emi)\b/i, signal: "payment language" },
  { intent: "hours", pattern: /\b(open|opening|close|closing|timing|timings|hours)\b|kab tak|kab khulta/i, signal: "store-hours language" },
  { intent: "price", pattern: /\b(price|prices|pricing|cost|rate|rates|mrp|rupees?)\b|how much|kitna|kitne ka|₹|\brs\.?\b/i, signal: "price language" },
];

const SENSITIVE: Array<{ pattern: RegExp; reason: string; intent: EnquiryIntent }> = [
  { pattern: /\b(refund|damaged|damage|defective|broken|torn|wrong item|stained)\b/i, reason: "Refund or damaged-item complaint", intent: "returns" },
  { pattern: /\b(bulk|wholesale|reseller|distributor|40 kurtis|in bulk)\b/i, reason: "Bulk or wholesale request", intent: "support" },
  { pattern: /\b(cancel|cancellation)\b/i, reason: "Order cancellation", intent: "support" },
  { pattern: /\b(lawyer|legal|consumer court|police|sue)\b/i, reason: "Legal escalation", intent: "support" },
  { pattern: /\b(talk to owner|speak to owner|call me|manager|human)\b/i, reason: "Customer asked for a human", intent: "support" },
  { pattern: /\b(custom|bespoke|tailor made|tailor-made)\b/i, reason: "Custom order request", intent: "support" },
];

export function detectIntent(text: string): IntentDetection {
  const normalised = text.toLowerCase();

  for (const rule of SENSITIVE) {
    if (rule.pattern.test(normalised)) {
      return {
        intent: rule.intent,
        signals: [rule.reason.toLowerCase()],
        sensitiveReason: rule.reason,
      };
    }
  }

  const signals: string[] = [];
  let matched: EnquiryIntent = "unknown";

  for (const rule of RULES) {
    if (rule.pattern.test(normalised)) {
      signals.push(rule.signal);
      if (matched === "unknown") matched = rule.intent;
    }
  }

  return {
    intent: matched === "unknown" ? "support" : matched,
    signals,
    sensitiveReason: null,
  };
}

/** Finds a size the customer explicitly asked about, e.g. "in XL". */
export function requestedSize(text: string): string | null {
  const match = text.match(/\b(xxl|xl|xs|s|m|l)\b/i);
  return match ? match[1].toUpperCase() : null;
}
