import type { ISODate } from "./types";

/**
 * Where an enquiry came from.
 *
 * Attribution keeps the Community, campaign, catalogue and service context
 * attached to a conversation and to the lead it produces, so a lead can always
 * be traced back to the touchpoint that generated it. It references existing
 * Community ids — it never copies the Community post or comment itself.
 */
export type AttributionKind =
  | "community_post"
  | "community_comment"
  | "campaign"
  | "product"
  | "service"
  | "direct";

export const ATTRIBUTION_KIND_LABELS: Record<AttributionKind, string> = {
  community_post: "Community post",
  community_comment: "Community comment",
  campaign: "Campaign",
  product: "Product",
  service: "Service",
  direct: "Direct enquiry",
};

export interface EnquiryAttribution {
  kind: AttributionKind;
  /** Id of the referenced post, comment, campaign, product or service. */
  refId: string | null;
  /** Human-readable name of the touchpoint. */
  label: string;
  /** Campaign the touchpoint belongs to, when it is part of one. */
  campaign?: string | null;
}

/**
 * A service the business sells.
 *
 * Services are not products: they have no price or stock, only a promise the
 * owner fulfils. A bulk-order enquiry is therefore attributed to a service,
 * while a single-dress enquiry is attributed to a product.
 */
export interface BusinessService {
  id: string;
  businessId: string;
  name: string;
  description: string;
  /** What the owner needs from the customer to deliver the service. */
  requires: string[];
}

export interface Campaign {
  id: string;
  businessId: string;
  name: string;
  /** Where the campaign runs. */
  channel: string;
  startsAt: ISODate;
  endsAt: ISODate;
  note: string;
}

export function attributionLabel(attribution?: EnquiryAttribution | null): string {
  if (!attribution) return ATTRIBUTION_KIND_LABELS.direct;
  return attribution.label;
}

/** Attribution used when nothing else is known about the touchpoint. */
export function directAttribution(): EnquiryAttribution {
  return { kind: "direct", refId: null, label: ATTRIBUTION_KIND_LABELS.direct };
}
