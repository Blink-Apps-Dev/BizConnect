/**
 * M10.4 — knowledge-grounded reply assistance for the persistent inbox.
 *
 * Rule-based, deterministic and offline. It reuses the intent classifier that
 * the demo workspace already uses (`src/lib/ai/intent.ts`) but composes its own
 * sentences because it may only quote facts this schema actually stores: the
 * enquiry text, the linked catalogue item's name, description, price, currency
 * and availability, and the business name. There is no policy, shipping or
 * knowledge table behind these rows, so a delivery, return, payment or discount
 * question is escalated with a plain explanation instead of an invented answer
 * — exactly the failure mode the old engine avoided by reading seeded FAQs.
 *
 * Nothing here sends anything. The owner edits the draft, then `reply_to_enquiry`
 * records it as a message in BizConnect.
 */

import { detectIntent } from "../ai/intent";
import { INTENT_LABELS, type EnquiryIntent } from "../domain/types";
import { formatMinorUnits } from "../catalog/validation";
import type { EnquiryItem } from "./service";
import type { PipelineStatus } from "./validation";

/** Shown next to every draft so the owner is never told a model wrote this. */
export const DRAFT_ENGINE_LABEL = "Rule-based draft (no external AI)";

export interface EnquiryDraftInput {
  subject: string;
  message: string;
  /** The catalogue row the enquiry was filed against, when there is one. */
  item?: EnquiryItem | null;
  customerName?: string;
  businessName?: string;
  status?: PipelineStatus;
}

export interface EnquiryDraft {
  body: string;
  intent: EnquiryIntent;
  intentLabel: string;
  signals: string[];
  /** Labels of the rows the wording is taken from, for the owner's audit. */
  sourceLabels: string[];
  /** True when at least one stored fact answered the question. */
  grounded: boolean;
  /** Always true: an owner reviews and approves every draft before it is recorded. */
  requiresOwnerReview: boolean;
  escalationReason: string | null;
  confidence: number;
}

const GREETING_NAME_MIN = 2;

function addressAs(customerName: string | undefined): string {
  const trimmed = (customerName ?? "").trim();
  if (trimmed.length < GREETING_NAME_MIN) return "there";
  return trimmed.split(/\s+/)[0];
}

function itemName(item: EnquiryItem): string {
  return item.name.trim() || "that item";
}

function priceSentence(item: EnquiryItem): string | null {
  if (item.archivedAt) return null;
  if (!Number.isSafeInteger(item.priceMinorUnits) || item.priceMinorUnits < 0) return null;
  return `It is listed at ${formatMinorUnits(item.priceMinorUnits, item.currency)}.`;
}

function availabilitySentence(item: EnquiryItem): string {
  if (item.archivedAt) return "It is no longer in the catalogue, so I have noted your interest for the owner.";
  if (!item.isAvailable) return "It is marked unavailable right now, so I won't promise one.";
  return "It is listed as available.";
}

/** Topics this schema has no stored answer for — the honest escalations. */
const UNANSWERABLE_TOPICS: Partial<Record<EnquiryIntent, string>> = {
  delivery: "delivery timing",
  returns: "returns and refunds",
  payment: "payment options",
  hours: "opening hours",
  discount: "discounts and offers",
  sizes: "size availability",
};

/**
 * Builds the draft. Pure: same input, same sentence, no clock and no network.
 */
export function buildEnquiryDraft(input: EnquiryDraftInput): EnquiryDraft {
  const haystack = `${input.subject} ${input.message}`.trim();
  const detection = detectIntent(haystack);
  const greeting = `Hi ${addressAs(input.customerName)}!`;
  const business = (input.businessName ?? "").trim();
  const owner = business.length > 0 ? business : "the owner";
  const item = input.item ?? null;

  const sourceLabels: string[] = [];
  if (item) {
    sourceLabels.push(`Catalogue item — ${itemName(item)}`);
  }
  sourceLabels.push(`Enquiry — ${input.subject.trim() || "untitled"}`);

  const escalate = (reason: string, body: string, confidence: number): EnquiryDraft => ({
    body,
    intent: detection.intent,
    intentLabel: INTENT_LABELS[detection.intent],
    signals: detection.signals,
    sourceLabels,
    grounded: false,
    requiresOwnerReview: true,
    escalationReason: reason,
    confidence,
  });

  /* 1. A complaint, a bulk order or a request for a human: a person answers. */
  if (detection.sensitiveReason) {
    return escalate(
      `${detection.sensitiveReason} — needs a personal answer.`,
      `${greeting} Thanks for writing in. ${detection.sensitiveReason.toLowerCase()} isn't something I'll guess at, ` +
        `so I've passed your message to ${owner}, who will come back to you directly.`,
      0.4,
    );
  }

  /* 2. Price and stock are facts this schema really holds. */
  if ((detection.intent === "price" || detection.intent === "stock") && item) {
    const price = priceSentence(item);
    const availability = availabilitySentence(item);
    const detail = item.description.trim();

    if (!price && !item.archivedAt) {
      return escalate(
        "The linked item has no usable price.",
        `${greeting} Thanks for asking about ${itemName(item)}. I don't want to quote a figure that isn't on ` +
          `the listing, so I've asked ${owner} to confirm the price with you.`,
        0.42,
      );
    }

    const body =
      `${greeting} Thanks for your interest in ${itemName(item)}.\n\n` +
      `${price ? `${price} ` : ""}${availability}\n\n` +
      `${detail ? `${detail}\n\n` : ""}` +
      `Would you like ${owner} to keep one aside for you?`;

    return {
      body,
      intent: detection.intent,
      intentLabel: INTENT_LABELS[detection.intent],
      signals: detection.signals,
      sourceLabels,
      grounded: true,
      requiresOwnerReview: true,
      escalationReason: null,
      confidence: detection.intent === "price" && price ? 0.66 : 0.6,
    };
  }

  /* 3. A product question with no item attached: ask which one, don't guess. */
  if ((detection.intent === "price" || detection.intent === "stock") && !item) {
    return escalate(
      "No catalogue item is attached to this enquiry.",
      `${greeting} Thanks for reaching out. Could you tell me which item you mean — a name or a link to the ` +
        `listing is enough? Then ${owner} can confirm the exact details before anything is promised.`,
      0.4,
    );
  }

  /* 4. Topics with no stored policy: say so plainly. */
  const topic = UNANSWERABLE_TOPICS[detection.intent];
  if (topic) {
    const itemLine = item
      ? ` Your question is about ${itemName(item)}, which ${
          item.isAvailable && !item.archivedAt ? "is listed as available" : "isn't currently listed"
        }.\n\n`
      : "";
    return escalate(
      `No recorded ${topic} information for this business.`,
      `${greeting} Thanks for asking about ${topic}. I only repeat what ${owner} has recorded, and I don't have a ` +
        `confirmed ${topic} answer yet, so I've flagged this for them to reply personally.\n\n${itemLine}` +
        `${owner} will get back to you shortly.`,
      0.44,
    );
  }

  /* 5. Something else, with an item to talk about. */
  if (item) {
    const price = priceSentence(item);
    const detail = item.description.trim();
    return {
      body:
        `${greeting} Thanks for writing about ${itemName(item)}.\n\n` +
        `${detail ? `${detail}\n\n` : ""}` +
        `${price ? `${price} ` : ""}${availabilitySentence(item)}\n\n` +
        `I've shared your message with ${owner}, who will confirm the details you asked about.`,
      intent: detection.intent,
      intentLabel: INTENT_LABELS[detection.intent],
      signals: detection.signals,
      sourceLabels,
      grounded: Boolean(price || detail),
      requiresOwnerReview: true,
      escalationReason: price || detail ? null : "The linked item has no description or price to quote.",
      confidence: price || detail ? 0.55 : 0.4,
    };
  }

  /* 6. Nothing grounded: escalate rather than invent. */
  return escalate(
    "Nothing in this business's catalogue answers the message.",
    `${greeting} Thanks for reaching out. I don't have a confirmed answer for this in ${owner}'s recorded ` +
      `details, so I've flagged it for them to reply personally. They will get back to you shortly.`,
    0.38,
  );
}

/**
 * Why the assistant offered what it offered, in one line for the UI. Keeps the
 * escalation reason and the engine label together so the panel cannot forget
 * to say the draft was not sent anywhere.
 */
export function draftExplanation(draft: EnquiryDraft): string {
  if (draft.grounded) {
    return "Written from this business's catalogue data. Review and edit it before you record a reply.";
  }
  const reason = draft.escalationReason ?? "No stored answer.";
  return `${reason} The draft asks the customer to wait for a person instead of guessing.`;
}

/** True when the UI should offer the draft as a starting point at all. */
export function draftIsUseful(draft: EnquiryDraft, status?: PipelineStatus): boolean {
  if (status === "converted" || status === "closed") return false;
  return draft.body.trim().length > 0;
}
