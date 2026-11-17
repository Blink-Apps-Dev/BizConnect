import type {
  ActivityEvent,
  AIReplyDraft,
  AutomationRun,
  Business,
  BusinessPolicy,
  BusinessProfile,
  BusinessService,
  Campaign,
  Conversation,
  EnquiryAttribution,
  Lead,
  Message,
  NotificationRead,
  Product,
  WorkspaceState,
} from "./types";
import { isoTimestamp } from "./ids";
import { dayKeyOf } from "./format";
import { SIMULATED_LABEL } from "./types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const BUSINESS_ID = "biz_bloom_boutique";
/**
 * 2 adds the notification read marks (M9.3). `migrateWorkspace` fills the
 * collection from this seed when an older payload has none.
 */
export const WORKSPACE_VERSION = 2;

/* ------------------------------------------------------------------ */
/* Attribution of the seeded conversations                             */
/* ------------------------------------------------------------------ */

const ATTR_RECEPTION_POST: EnquiryAttribution = {
  kind: "community_post",
  refId: "post_reception_looks",
  label: "Reception-ready looks post",
  campaign: "Festive Drop 2026",
};

const ATTR_KURTI_PRODUCT: EnquiryAttribution = {
  kind: "product",
  refId: "prod_kurti",
  label: "Classic Cotton Kurti",
};

const ATTR_SAGE_COMMENT: EnquiryAttribution = {
  kind: "community_comment",
  refId: "comment_sage_green_drop",
  label: "Comment on the sage-green drop post",
  campaign: "Monsoon Essentials",
};

const ATTR_STALL_SERVICE: EnquiryAttribution = {
  kind: "service",
  refId: "svc_stall",
  label: "Pop-up stall sales",
  campaign: "Monsoon Essentials",
};

const ATTR_FESTIVE_CAMPAIGN: EnquiryAttribution = {
  kind: "campaign",
  refId: "cmp_festive_drop",
  label: "Festive Drop 2026",
};

/* ------------------------------------------------------------------ */
/* Knowledge base — the only source of truth the AI may quote from.    */
/* ------------------------------------------------------------------ */

function buildProducts(baseMs: number): Product[] {
  const at = isoTimestamp(baseMs - 90 * DAY);
  const rows: Array<
    Pick<
      Product,
      | "id"
      | "sku"
      | "name"
      | "description"
      | "category"
      | "priceInr"
      | "sizes"
      | "fitNote"
      | "stock"
    >
  > = [
    {
      id: "prod_floral",
      sku: "BB-DR-101",
      name: "Summer Floral Dress",
      description: "Breezy floral midi dress in soft rayon, with a fitted waist and side zip.",
      category: "Dresses",
      priceInr: 1499,
      sizes: ["XS", "S", "M", "L", "XL"],
      fitNote: "Runs true to size; the waist is fitted.",
      stock: "in_stock",
    },
    {
      id: "prod_kurti",
      sku: "BB-KU-204",
      name: "Classic Cotton Kurti",
      description: "Everyday straight-cut cotton kurti with side pockets and a mandarin collar.",
      category: "Kurtis",
      priceInr: 899,
      sizes: ["S", "M", "L", "XL", "XXL"],
      fitNote: "Relaxed fit; order your usual size.",
      stock: "in_stock",
    },
    {
      id: "prod_casual",
      sku: "BB-CO-312",
      name: "Premium Casual Set",
      description: "Two-piece cotton co-ord set with a relaxed shirt and tapered trousers.",
      category: "Co-ord Sets",
      priceInr: 1799,
      sizes: ["S", "M", "L", "XL"],
      fitNote: "Relaxed co-ord set; size down for a sharper fit.",
      stock: "low_stock",
    },
    {
      id: "prod_top",
      sku: "BB-TO-118",
      name: "Everyday Cotton Top",
      description: "Soft crew-neck cotton top that layers easily for work or weekends.",
      category: "Tops",
      priceInr: 699,
      sizes: ["XS", "S", "M", "L"],
      fitNote: "Regular fit.",
      stock: "in_stock",
    },
    {
      id: "prod_party",
      sku: "BB-DR-405",
      name: "Elegant Party Wear Dress",
      description: "Occasion dress with a satin finish, lined bodice and a subtle side slit.",
      category: "Dresses",
      priceInr: 2499,
      sizes: ["XS", "S", "M", "L"],
      fitNote: "Tailored fit; size up if you are between sizes.",
      stock: "low_stock",
    },
    {
      id: "prod_traditional",
      sku: "BB-ET-509",
      name: "Traditional Collection",
      description: "Hand-block printed ethnic set with a straight kurta and matching dupatta.",
      category: "Ethnic Wear",
      priceInr: 1299,
      sizes: ["S", "M", "L", "XL", "XXL"],
      fitNote: "Classic straight fit.",
      stock: "in_stock",
    },
  ];

  return rows.map((row) => ({
    ...row,
    businessId: BUSINESS_ID,
    imageUrl: null,
    createdAt: at,
    updatedAt: at,
  }));
}

/**
 * The demo opens with the last two days of events unread and everything older
 * already read, so the bell shows a real backlog rather than fourteen marks.
 */
function buildNotifications(
  activity: ActivityEvent[],
  baseMs: number
): NotificationRead[] {
  const cutoff = baseMs - 2 * DAY;
  return activity
    .filter((event) => new Date(event.at).getTime() < cutoff)
    .map((event) => ({ id: event.id, readAt: event.at }));
}

function buildServices(baseMs: number): BusinessService[] {
  const rows: Array<Pick<BusinessService, "id" | "name" | "description" | "requires">> = [
    {
      id: "svc_bulk",
      name: "Bulk & wholesale orders",
      description:
        "Orders of 20 units or more for boutiques and resellers, priced per order by the owner.",
      requires: ["Number of units", "Delivery city", "Deadline"],
    },
    {
      id: "svc_custom",
      name: "Custom tailoring & bespoke orders",
      description:
        "Made-to-order pieces cut for the customer, confirmed personally before the order is placed.",
      requires: ["Fabric preference", "Measurements", "Event date"],
    },
    {
      id: "svc_styling",
      name: "Personal styling appointments",
      description:
        "One-to-one styling sessions in the store or over a video call, booked by the owner.",
      requires: ["Preferred date", "Occasion"],
    },
    {
      id: "svc_stall",
      name: "Pop-up stall sales",
      description:
        "Weekly stall pop-ups across Mumbai and Thane where the collection is sold in person.",
      requires: ["Stall location", "Slot"],
    },
  ];

  return rows.map((row) => ({ ...row, businessId: BUSINESS_ID }));
}

function buildCampaigns(baseMs: number): Campaign[] {
  return [
    {
      id: "cmp_festive_drop",
      businessId: BUSINESS_ID,
      name: "Festive Drop 2026",
      channel: "Instagram + website chat",
      startsAt: isoTimestamp(baseMs - 30 * DAY),
      endsAt: isoTimestamp(baseMs + 30 * DAY),
      note: "Festive offer: 10% off above ₹1,299 with code BLOOM10.",
    },
    {
      id: "cmp_monsoon",
      businessId: BUSINESS_ID,
      name: "Monsoon Essentials",
      channel: "Instagram",
      startsAt: isoTimestamp(baseMs - 45 * DAY),
      endsAt: isoTimestamp(baseMs - 5 * DAY),
      note: "Cotton kurtis and everyday tops pushed in the monsoon slot.",
    },
  ];
}

function buildPolicies(baseMs: number, profile: BusinessProfile): BusinessPolicy[] {
  const at = isoTimestamp(baseMs - 30 * DAY);
  const rows: Array<Pick<BusinessPolicy, "id" | "kind" | "title" | "summary" | "details">> = [
    {
      id: "pol_delivery",
      kind: "delivery",
      title: "Delivery",
      summary: "3–5 business days across India; free above ₹999.",
      details: [
        "Standard delivery takes 3–5 business days across India.",
        "Delivery is ₹49, and it is free on orders above ₹999.",
        "Express next-day delivery is available in Mumbai, Pune, Delhi and Bengaluru for ₹149.",
        "Orders placed before 4 PM are dispatched the same day.",
      ],
    },
    {
      id: "pol_returns",
      kind: "returns",
      title: "Returns",
      summary: "7-day returns on unused items with original tags.",
      details: [
        "Returns are accepted within 7 days of delivery.",
        "Items must be unused, unwashed and have the original tags attached.",
        "Return pickup is free for damaged or wrong items; otherwise ₹99 is deducted from the refund.",
        "Refunds are processed within 5–7 business days after the quality check.",
      ],
    },
    {
      id: "pol_exchanges",
      kind: "exchanges",
      title: "Exchanges",
      summary: "Free size exchanges within 7 days, subject to stock.",
      details: [
        "Size exchanges are free within 7 days, subject to stock availability.",
        "We do not offer exchanges on discounted or customised items.",
      ],
    },
    {
      id: "pol_payment",
      kind: "payment",
      title: "Payment methods",
      summary: "UPI, cards, net banking and cash on delivery.",
      details: [
        "UPI, credit/debit cards and net banking are accepted.",
        "Cash on delivery is available for orders up to ₹5,000, with a ₹49 handling fee.",
        "All online payments are processed by our payment partner; we never store card details.",
      ],
    },
    {
      id: "pol_hours",
      kind: "hours",
      title: "Store hours",
      summary: "Monday to Saturday, 9:00 AM – 8:00 PM.",
      details: [
        `Store hours are ${profile.hours.open} to ${profile.hours.close}, ${profile.days}.`,
        "Messages that arrive outside these hours are reviewed the next morning.",
      ],
    },
    {
      id: "pol_discounts",
      kind: "discounts",
      title: "Discounts & offers",
      summary: "Festive 10% offer above ₹1,299 with code BLOOM10.",
      details: [
        "There is no blanket discount on the collection.",
        "Festive offer: 10% off on orders above ₹1,299 with code BLOOM10, valid till 30 November.",
        "Discounts cannot be combined with other offers.",
      ],
    },
    {
      id: "pol_support",
      kind: "support",
      title: "Customer support",
      summary: "Owner-confirmed answers for refunds, complaints and custom orders.",
      details: [
        "For order-specific help, share your order number and the owner will confirm the details.",
        "The owner personally reviews refunds, complaints, bulk orders and custom requests.",
      ],
    },
    {
      id: "pol_faq_track",
      kind: "faq",
      title: "Can I track my order?",
      summary: "Share your order number and the owner shares the courier tracking link.",
      details: [
        "Can I track my order?",
        "Yes — share your order number and the owner will share the courier tracking link with you.",
      ],
    },
    {
      id: "pol_faq_cod",
      kind: "faq",
      title: "Do you offer cash on delivery?",
      summary: "Cash on delivery up to ₹5,000 with a ₹49 handling fee.",
      details: [
        "Do you offer cash on delivery?",
        "Cash on delivery is available on orders up to ₹5,000, with a ₹49 handling fee.",
      ],
    },
    {
      id: "pol_faq_size",
      kind: "faq",
      title: "How do I know which size to order?",
      summary: "Every product lists its fit note; the owner confirms the best fit.",
      details: [
        "How do I know which size to order?",
        "Every product lists its fit note; if you are between sizes, the owner confirms the best fit before you order.",
      ],
    },
    {
      id: "pol_faq_return",
      kind: "faq",
      title: "How do I start a return?",
      summary: "Share your order number within 7 days and the owner arranges the pickup.",
      details: [
        "How do I start a return?",
        "Message us with your order number within 7 days of delivery and the owner will arrange the pickup.",
      ],
    },
    {
      id: "pol_faq_offer",
      kind: "faq",
      title: "How do I apply the festive offer code?",
      summary: "Add code BLOOM10 at checkout above ₹1,299; it cannot be combined.",
      details: [
        "How do I apply the festive offer code?",
        "Add code BLOOM10 at checkout on orders above ₹1,299. It cannot be combined with other offers.",
      ],
    },
  ];

  return rows.map((row) => ({
    ...row,
    businessId: BUSINESS_ID,
    updatedAt: at,
  }));
}

/* ------------------------------------------------------------------ */
/* Seeded workspace                                                    */
/* ------------------------------------------------------------------ */

export function createSeedWorkspace(baseMs: number = Date.now()): WorkspaceState {
  const at = isoTimestamp(baseMs);
  const ago = (minutes: number) => isoTimestamp(baseMs - minutes * MINUTE);

  const business: Business = {
    id: BUSINESS_ID,
    name: "Bloom Boutique",
    handle: "@bloom.boutique",
    category: "Apparel & Accessories",
    city: "Mumbai",
    createdAt: isoTimestamp(baseMs - 400 * DAY),
    updatedAt: at,
  };

  const profile: BusinessProfile = {
    id: "profile_bloom",
    businessId: BUSINESS_ID,
    ownerName: "Alex Retail",
    ownerRole: "Small Business / Retail",
    storeType: "Dressing / Apparel",
    tagline: "Everyday Indian wear, thoughtfully made.",
    phoneMasked: "+91 ••••• 3210",
    email: "hello@bloomboutique.demo",
    city: "Mumbai",
    region: "Maharashtra",
    currency: "INR",
    hours: { open: "09:00", close: "20:00" },
    days: "Monday to Saturday",
    updatedAt: at,
  };

  const products = buildProducts(baseMs);
  const policies = buildPolicies(baseMs, profile);

  const conversations: Conversation[] = [
    {
      id: "conv_neha",
      businessId: BUSINESS_ID,
      customer: {
        id: "cust_neha",
        name: "Neha Gupta",
        handle: "@neha.gupta",
        city: "Mumbai",
        phoneMasked: "+91 ••••• 4410",
      },
      platform: "instagram",
      label: SIMULATED_LABEL,
      status: "open",
      needsReply: true,
      escalated: false,
      unread: 2,
      intent: "sizes",
      confidence: 0.9,
      interestedProductId: "prod_party",
      attribution: ATTR_RECEPTION_POST,
      leadId: null,
      lastMessageAt: ago(125),
      createdAt: ago(140),
    },
    {
      id: "conv_rohit",
      businessId: BUSINESS_ID,
      customer: {
        id: "cust_rohit",
        name: "Rohit Deshmukh",
        handle: "@rohit.d",
        city: "Nashik",
        phoneMasked: "+91 ••••• 7741",
      },
      platform: "whatsapp",
      label: SIMULATED_LABEL,
      status: "open",
      needsReply: false,
      escalated: false,
      unread: 0,
      intent: "delivery",
      confidence: 0.91,
      interestedProductId: "prod_kurti",
      attribution: ATTR_KURTI_PRODUCT,
      leadId: "lead_rohit",
      lastMessageAt: ago(60 * 25),
      createdAt: ago(60 * 27),
    },
    {
      id: "conv_sneha",
      businessId: BUSINESS_ID,
      customer: {
        id: "cust_sneha",
        name: "Sneha Patil",
        handle: "@sneha.patil",
        city: "Pune",
        phoneMasked: "+91 ••••• 2208",
      },
      platform: "instagram",
      label: SIMULATED_LABEL,
      status: "open",
      needsReply: false,
      escalated: false,
      unread: 0,
      intent: "stock",
      confidence: 0.92,
      interestedProductId: "prod_floral",
      attribution: ATTR_SAGE_COMMENT,
      leadId: "lead_sneha",
      lastMessageAt: ago(60 * 50),
      createdAt: ago(60 * 52),
    },
    {
      id: "conv_aarti",
      businessId: BUSINESS_ID,
      customer: {
        id: "cust_aarti",
        name: "Aarti Kulkarni",
        handle: "@aarti.k",
        city: "Thane",
        phoneMasked: "+91 ••••• 9915",
      },
      platform: "instagram",
      label: SIMULATED_LABEL,
      status: "resolved",
      needsReply: false,
      escalated: false,
      unread: 0,
      intent: "price",
      confidence: 0.93,
      interestedProductId: "prod_floral",
      attribution: ATTR_STALL_SERVICE,
      leadId: "lead_aarti",
      lastMessageAt: ago(60 * 24 * 5),
      createdAt: ago(60 * 24 * 5 + 40),
    },
    {
      id: "conv_imran",
      businessId: BUSINESS_ID,
      customer: {
        id: "cust_imran",
        name: "Imran Qureshi",
        handle: "@imran.q",
        city: "Delhi",
        phoneMasked: "+91 ••••• 6632",
      },
      platform: "facebook",
      label: SIMULATED_LABEL,
      status: "open",
      needsReply: true,
      escalated: true,
      escalationReason: "Discount approval needs the owner",
      unread: 1,
      intent: "discount",
      confidence: 0.42,
      interestedProductId: "prod_traditional",
      attribution: ATTR_FESTIVE_CAMPAIGN,
      leadId: null,
      lastMessageAt: ago(60 * 24 * 3),
      createdAt: ago(60 * 24 * 3 + 30),
    },
  ];

  const messages: Message[] = [
    {
      id: "msg_neha_1",
      businessId: BUSINESS_ID,
      conversationId: "conv_neha",
      direction: "inbound",
      authorName: "Neha Gupta",
      body: "Hi! Is the Elegant Party Wear Dress available in size M? I need it for a reception on the 24th.",
      platform: "instagram",
      at: ago(125),
      simulated: true,
    },
    {
      id: "msg_rohit_1",
      businessId: BUSINESS_ID,
      conversationId: "conv_rohit",
      direction: "inbound",
      authorName: "Rohit Deshmukh",
      body: "Ordered the Classic Cotton Kurti yesterday. When will it reach Nashik?",
      platform: "whatsapp",
      at: ago(60 * 26),
      simulated: true,
    },
    {
      id: "msg_rohit_2",
      businessId: BUSINESS_ID,
      conversationId: "conv_rohit",
      direction: "outbound",
      authorName: "Bloom Boutique",
      body: "Hi Rohit! Standard delivery takes 3–5 business days across India. Delivery is ₹49, and it is free on orders above ₹999. Your Nashik address is covered by our standard network.",
      platform: "whatsapp",
      at: ago(60 * 25),
      // Stored reply — recorded inside BizConnect, never transmitted.
      simulated: false,
    },
    {
      id: "msg_sneha_1",
      businessId: BUSINESS_ID,
      conversationId: "conv_sneha",
      direction: "inbound",
      authorName: "Sneha Patil",
      body: "Do you have the Summer Floral Dress in sage green? I'll take it if it's in stock.",
      platform: "instagram",
      at: ago(60 * 51),
      simulated: true,
    },
    {
      id: "msg_sneha_2",
      businessId: BUSINESS_ID,
      conversationId: "conv_sneha",
      direction: "outbound",
      authorName: "Bloom Boutique",
      body: "Hi Sneha! The Summer Floral Dress is ₹1,499 and it's in stock right now. Sage green is available in XS, S, M, L and XL. Would you like me to keep one aside for you?",
      platform: "instagram",
      at: ago(60 * 50),
      // Stored reply — recorded inside BizConnect, never transmitted.
      simulated: false,
    },
    {
      id: "msg_aarti_1",
      businessId: BUSINESS_ID,
      conversationId: "conv_aarti",
      direction: "inbound",
      authorName: "Aarti Kulkarni",
      body: "I saw the floral dress at your stall in Thane. Is it available in size L, and what is the price?",
      platform: "instagram",
      at: ago(60 * 24 * 5 + 35),
      simulated: true,
    },
    {
      id: "msg_aarti_2",
      businessId: BUSINESS_ID,
      conversationId: "conv_aarti",
      direction: "outbound",
      authorName: "Bloom Boutique",
      body: "Hi Aarti! The Summer Floral Dress is ₹1,499 and size L is in stock. I've kept one aside for you at the Thane pickup point.",
      platform: "instagram",
      at: ago(60 * 24 * 5),
      // Stored reply — recorded inside BizConnect, never transmitted.
      simulated: false,
    },
    {
      id: "msg_imran_1",
      businessId: BUSINESS_ID,
      conversationId: "conv_imran",
      direction: "inbound",
      authorName: "Imran Qureshi",
      body: "Any festive discount on the Traditional Collection? Ordering for a family wedding next month.",
      platform: "facebook",
      at: ago(60 * 24 * 3),
      simulated: true,
    },
  ];

  const drafts: AIReplyDraft[] = [
    {
      id: "draft_imran_1",
      businessId: BUSINESS_ID,
      conversationId: "conv_imran",
      body:
        "Hi Imran! There is no blanket discount on the collection. Festive offer: 10% off on orders above ₹1,299 with code BLOOM10, valid till 30 November. Discounts cannot be combined with other offers.\n\nFor a wedding order, Alex will confirm personally whether anything else is possible.",
      intent: "discount",
      confidence: 0.42,
      summary: "Discount request on Traditional Collection — owner confirmation requested.",
      sources: [
        {
          kind: "policy",
          id: "pol_discounts",
          label: "Discounts & offers",
          detail: "Festive 10% above ₹1,299 with BLOOM10; no blanket discount.",
        },
      ],
      status: "escalated",
      providerId: "deterministic-template",
      providerLabel: "BizConnect draft engine (template)",
      modelLabel: "deterministic-template",
      edited: false,
      requiresOwnerConfirmation: true,
      escalatedReason: "Discount approval needs the owner",
      createdAt: ago(60 * 24 * 3 - 5),
      updatedAt: ago(60 * 24 * 3 - 5),
    },
  ];

  const leads: Lead[] = [
    {
      id: "lead_rohit",
      businessId: BUSINESS_ID,
      conversationId: "conv_rohit",
      customerId: "cust_rohit",
      customerName: "Rohit Deshmukh",
      contact: "+91 ••••• 7741",
      source: "whatsapp",
      interestedProductId: "prod_kurti",
      attribution: ATTR_KURTI_PRODUCT,
      intent: "delivery",
      potentialValueInr: 899,
      status: "CONTACTED",
      owner: "Alex Retail",
      createdAt: ago(60 * 25),
      updatedAt: ago(60 * 25),
      lastInteractionAt: ago(60 * 25),
      notes: [
        {
          id: "note_rohit_1",
          body: "Asked for delivery before Friday. Standard window is 3–5 business days.",
          author: "Alex Retail",
          at: ago(60 * 24),
        },
      ],
    },
    {
      id: "lead_sneha",
      businessId: BUSINESS_ID,
      conversationId: "conv_sneha",
      customerId: "cust_sneha",
      customerName: "Sneha Patil",
      contact: "@sneha.patil",
      source: "instagram",
      interestedProductId: "prod_floral",
      attribution: ATTR_SAGE_COMMENT,
      intent: "stock",
      potentialValueInr: 1499,
      status: "QUALIFIED",
      owner: "Alex Retail",
      createdAt: ago(60 * 50),
      updatedAt: ago(60 * 49),
      lastInteractionAt: ago(60 * 49),
      notes: [
        {
          id: "note_sneha_1",
          body: "Confirmed sage green, size M. Payment link to be shared.",
          author: "Alex Retail",
          at: ago(60 * 49),
        },
      ],
    },
    {
      id: "lead_aarti",
      businessId: BUSINESS_ID,
      conversationId: "conv_aarti",
      customerId: "cust_aarti",
      customerName: "Aarti Kulkarni",
      contact: "+91 ••••• 9915",
      source: "instagram",
      interestedProductId: "prod_floral",
      serviceId: "svc_stall",
      attribution: ATTR_STALL_SERVICE,
      intent: "price",
      potentialValueInr: 1499,
      status: "WON",
      owner: "Alex Retail",
      createdAt: ago(60 * 24 * 5),
      updatedAt: ago(60 * 24 * 4),
      lastInteractionAt: ago(60 * 24 * 4),
      notes: [
        {
          id: "note_aarti_1",
          body: "Picked up from the Thane stall. Paid by UPI.",
          author: "Alex Retail",
          at: ago(60 * 24 * 4),
        },
      ],
    },
  ];

  const activity: ActivityEvent[] = [
    {
      id: "act_aarti_1",
      businessId: BUSINESS_ID,
      at: ago(60 * 24 * 5 + 35),
      type: "enquiry_received",
      title: "New enquiry received",
      detail: "Instagram · SIMULATED · “I saw the floral dress at your stall…”",
      actor: "customer",
      conversationId: "conv_aarti",
      productId: "prod_floral",
    },
    {
      id: "act_aarti_2",
      businessId: BUSINESS_ID,
      at: ago(60 * 24 * 5 + 2),
      type: "reply_sent",
      title: "Reply recorded (internal only)",
      detail:
        "Price and stock confirmed for the Summer Floral Dress. Recorded in BizConnect only · not sent to Instagram.",
      actor: "owner",
      conversationId: "conv_aarti",
    },
    {
      id: "act_aarti_3",
      businessId: BUSINESS_ID,
      at: ago(60 * 24 * 5),
      type: "lead_created",
      title: "Lead created",
      detail: "Aarti Kulkarni · ₹1,499 potential value.",
      actor: "system",
      conversationId: "conv_aarti",
      leadId: "lead_aarti",
      productId: "prod_floral",
    },
    {
      id: "act_aarti_4",
      businessId: BUSINESS_ID,
      at: ago(60 * 24 * 4),
      type: "lead_status_changed",
      title: "Lead moved to Won",
      detail: "Order collected from the Thane pickup point.",
      actor: "owner",
      leadId: "lead_aarti",
    },
    {
      id: "act_imran_1",
      businessId: BUSINESS_ID,
      at: ago(60 * 24 * 3 + 30),
      type: "enquiry_received",
      title: "New enquiry received",
      detail: "Facebook · SIMULATED · festive discount question.",
      actor: "customer",
      conversationId: "conv_imran",
      productId: "prod_traditional",
    },
    {
      id: "act_imran_2",
      businessId: BUSINESS_ID,
      at: ago(60 * 24 * 3 - 5),
      type: "draft_escalated",
      title: "Enquiry escalated to owner",
      detail: "Discount approval needs the owner.",
      actor: "ai",
      conversationId: "conv_imran",
      draftId: "draft_imran_1",
    },
    {
      id: "act_sneha_1",
      businessId: BUSINESS_ID,
      at: ago(60 * 51),
      type: "enquiry_received",
      title: "New enquiry received",
      detail: "Instagram · SIMULATED · stock question about the Summer Floral Dress.",
      actor: "customer",
      conversationId: "conv_sneha",
      productId: "prod_floral",
    },
    {
      id: "act_sneha_2",
      businessId: BUSINESS_ID,
      at: ago(60 * 50),
      type: "reply_sent",
      title: "Reply recorded (internal only)",
      detail:
        "Price and available sizes confirmed from the catalogue. Recorded in BizConnect only · not sent to Instagram.",
      actor: "owner",
      conversationId: "conv_sneha",
    },
    {
      id: "act_sneha_3",
      businessId: BUSINESS_ID,
      at: ago(60 * 49),
      type: "lead_created",
      title: "Lead created",
      detail: "Sneha Patil · ₹1,499 potential value.",
      actor: "system",
      conversationId: "conv_sneha",
      leadId: "lead_sneha",
      productId: "prod_floral",
    },
    {
      id: "act_sneha_4",
      businessId: BUSINESS_ID,
      at: ago(60 * 48),
      type: "lead_status_changed",
      title: "Lead moved to Qualified",
      detail: "Size and colour confirmed; payment link pending.",
      actor: "owner",
      leadId: "lead_sneha",
    },
    {
      id: "act_rohit_1",
      businessId: BUSINESS_ID,
      at: ago(60 * 26),
      type: "enquiry_received",
      title: "New enquiry received",
      detail: "WhatsApp · SIMULATED · delivery timeline question.",
      actor: "customer",
      conversationId: "conv_rohit",
      productId: "prod_kurti",
    },
    {
      id: "act_rohit_2",
      businessId: BUSINESS_ID,
      at: ago(60 * 25),
      type: "reply_sent",
      title: "Reply recorded (internal only)",
      detail:
        "Delivery window answered from the delivery policy. Recorded in BizConnect only · not sent to WhatsApp.",
      actor: "owner",
      conversationId: "conv_rohit",
    },
    {
      id: "act_rohit_3",
      businessId: BUSINESS_ID,
      at: ago(60 * 24),
      type: "lead_note_added",
      title: "Follow-up note added",
      detail: "Rohit Deshmukh · delivery before Friday.",
      actor: "owner",
      leadId: "lead_rohit",
    },
    {
      id: "act_neha_1",
      businessId: BUSINESS_ID,
      at: ago(125),
      type: "enquiry_received",
      title: "New enquiry received",
      detail: "Instagram · SIMULATED · size availability for the Party Wear Dress.",
      actor: "customer",
      conversationId: "conv_neha",
      productId: "prod_party",
    },
  ];

  const runs: AutomationRun[] = [
    {
      id: "run_aarti",
      businessId: BUSINESS_ID,
      conversationId: "conv_aarti",
      status: "completed",
      startedAt: ago(60 * 24 * 5 + 35),
      finishedAt: ago(60 * 24 * 5),
      steps: [
        { id: "run_aarti_1", label: "Enquiry captured", at: ago(60 * 24 * 5 + 35), status: "done" },
        { id: "run_aarti_2", label: "Intent classified · price", at: ago(60 * 24 * 5 + 34), status: "done" },
        { id: "run_aarti_3", label: "Knowledge retrieved · catalogue", at: ago(60 * 24 * 5 + 34), status: "done" },
        { id: "run_aarti_4", label: "Reply recorded", detail: "Recorded in BizConnect only · not sent to Instagram", at: ago(60 * 24 * 5), status: "done" },
      ],
    },
    {
      id: "run_imran",
      businessId: BUSINESS_ID,
      conversationId: "conv_imran",
      status: "needs_human",
      startedAt: ago(60 * 24 * 3 + 30),
      finishedAt: ago(60 * 24 * 3 - 5),
      steps: [
        { id: "run_imran_1", label: "Enquiry captured", at: ago(60 * 24 * 3 + 30), status: "done" },
        { id: "run_imran_2", label: "Intent classified · discount", at: ago(60 * 24 * 3 + 29), status: "done" },
        { id: "run_imran_3", label: "Knowledge retrieved · discounts", at: ago(60 * 24 * 3 + 29), status: "done" },
        { id: "run_imran_4", label: "Escalated to owner", at: ago(60 * 24 * 3 - 5), status: "done" },
      ],
    },
  ];

  return {
    version: WORKSPACE_VERSION,
    business,
    profile,
    products,
    policies,
    services: buildServices(baseMs),
    campaigns: buildCampaigns(baseMs),
    conversations,
    messages,
    drafts,
    approvals: [],
    leads,
    activity,
    notifications: buildNotifications(activity, baseMs),
    runs,
    usage: { dayKey: dayKeyOf(baseMs), aiDrafts: 0 },
  };
}
