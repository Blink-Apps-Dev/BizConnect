import type { EnquiryAttribution, EnquiryScenario } from "../domain/types";

/**
 * Controlled demo enquiries. Nothing here arrives on a timer — the presenter
 * explicitly introduces one from the "Simulate enquiry" dialog, so a live
 * demo can never be interrupted by a surprise message.
 *
 * Every scenario carries the touchpoint it came from, so the Inbox can show
 * where an enquiry originated (Community post, comment, campaign, product or
 * service) and keep that attribution on the lead it produces.
 */
export const ENQUIRY_SCENARIOS: EnquiryScenario[] = [
  {
    id: "scn_price",
    label: "Price enquiry",
    description: "A customer asks the price of a specific dress.",
    customer: {
      id: "cust_priya",
      name: "Priya Sharma",
      handle: "@priya.sharma",
      city: "Mumbai",
      phoneMasked: "+91 ••••• 1184",
    },
    platform: "instagram",
    message: "Hi! How much is the Summer Floral Dress?",
    minutesAgo: 1,
    expectedIntent: "price",
    attribution: {
      kind: "product",
      refId: "prod_floral",
      label: "Summer Floral Dress",
    },
  },
  {
    id: "scn_sizes",
    label: "Size & fit",
    description: "A customer checks whether her size is available.",
    customer: {
      id: "cust_ananya",
      name: "Ananya Iyer",
      handle: "@ananya_iyer",
      city: "Bengaluru",
      phoneMasked: "+91 ••••• 5527",
    },
    platform: "whatsapp",
    message: "Do you have the Classic Cotton Kurti in XL? Which sizes do you stock?",
    minutesAgo: 2,
    expectedIntent: "sizes",
    attribution: {
      kind: "product",
      refId: "prod_kurti",
      label: "Classic Cotton Kurti",
    },
  },
  {
    id: "scn_delivery",
    label: "Delivery timeline",
    description: "A customer wants to know how soon it will arrive.",
    customer: {
      id: "cust_rahul",
      name: "Rahul Verma",
      handle: "@rahul.v",
      city: "Pune",
      phoneMasked: "+91 ••••• 8036",
    },
    platform: "instagram",
    message: "I'm in Pune. How long will delivery take for the Premium Casual Set, and is it free?",
    minutesAgo: 3,
    expectedIntent: "delivery",
    attribution: {
      kind: "product",
      refId: "prod_casual",
      label: "Premium Casual Set",
      campaign: "Monsoon Essentials",
    },
  },
  {
    id: "scn_returns",
    label: "Returns & exchanges",
    description: "A customer asks what happens if the fit is wrong.",
    customer: {
      id: "cust_meera",
      name: "Meera Nair",
      handle: "@meera.nair",
      city: "Kochi",
      phoneMasked: "+91 ••••• 9042",
    },
    platform: "facebook",
    message: "If the Elegant Party Wear Dress doesn't fit, can I return or exchange it?",
    minutesAgo: 4,
    expectedIntent: "returns",
    attribution: {
      kind: "community_post",
      refId: "post_reception_looks",
      label: "Reception-ready looks post",
      campaign: "Festive Drop 2026",
    },
  },
  {
    id: "scn_discount",
    label: "Discount request",
    description: "A customer asks for an offer before a wedding.",
    customer: {
      id: "cust_karan",
      name: "Karan Malhotra",
      handle: "@karan.m",
      city: "Delhi",
      phoneMasked: "+91 ••••• 3390",
    },
    platform: "instagram",
    message: "Any discount running on the Traditional Collection? My sister's wedding is coming up.",
    minutesAgo: 5,
    expectedIntent: "discount",
    attribution: {
      kind: "campaign",
      refId: "cmp_festive_drop",
      label: "Festive Drop 2026",
    },
  },
  {
    id: "scn_damaged",
    label: "Damaged item (escalation)",
    description: "A sensitive complaint that must reach the owner.",
    customer: {
      id: "cust_fatima",
      name: "Fatima Sheikh",
      handle: "@fatima.s",
      city: "Hyderabad",
      phoneMasked: "+91 ••••• 2261",
    },
    platform: "instagram",
    message: "The Everyday Cotton Top I received is damaged. I want a refund.",
    minutesAgo: 6,
    expectedIntent: "returns",
    attribution: {
      kind: "product",
      refId: "prod_top",
      label: "Everyday Cotton Top",
    },
  },
  {
    id: "scn_bulk",
    label: "Bulk order (escalation)",
    description: "A wholesale request the assistant should not quote for.",
    customer: {
      id: "cust_devansh",
      name: "Devansh Patel",
      handle: "@devansh.p",
      city: "Surat",
      phoneMasked: "+91 ••••• 7712",
    },
    platform: "whatsapp",
    message: "Do you take bulk orders for a boutique in Surat? We need 40 kurtis.",
    minutesAgo: 7,
    expectedIntent: "support",
    attribution: {
      kind: "service",
      refId: "svc_bulk",
      label: "Bulk & wholesale orders",
    },
  },
  {
    id: "scn_returning",
    label: "Returning customer",
    description:
      "The same person writes again from another channel — the inbox must match her to the existing thread instead of creating a second conversation and a second lead.",
    customer: {
      // A different workspace id on purpose: matching has to fall back to the
      // handle and the masked contact that are already on file.
      id: "cust_priya_alt",
      name: "Priya Sharma",
      handle: "@priya.sharma",
      city: "Mumbai",
      phoneMasked: "+91 ••••• 1184",
    },
    platform: "whatsapp",
    message:
      "Hi again! I asked about the Summer Floral Dress earlier. Can you tell me the delivery window, and is it free above ₹999?",
    minutesAgo: 8,
    expectedIntent: "delivery",
    attribution: {
      kind: "product",
      refId: "prod_floral",
      label: "Summer Floral Dress",
    },
  },
];

export function scenarioById(id: string): EnquiryScenario | undefined {
  return ENQUIRY_SCENARIOS.find((scenario) => scenario.id === id);
}

/** Attribution helper used by the scenarios above. */
export function scenarioAttribution(
  id: string
): EnquiryAttribution | null {
  return scenarioById(id)?.attribution ?? null;
}
