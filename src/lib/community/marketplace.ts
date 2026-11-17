/**
 * Local-first Marketplace actions.
 *
 * Publish, Inquire and Add to Cart never leave BizConnect: a published listing
 * is stored in this browser for the active account, an inquiry is a recorded
 * local note, and the cart is a local list. Nothing here contacts a seller or
 * uploads a listing to the public marketplace.
 */
import type { MarketplaceItem } from "../../app/data/mockData";

export const MARKETPLACE_CATEGORIES = [
  "Ready-Made Apps",
  "Custom AI Chatbots",
  "Website Setups",
  "E-Commerce Scripts",
] as const;

export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number];

export function isMarketplaceCategory(value: unknown): value is MarketplaceCategory {
  return (
    typeof value === "string" &&
    (MARKETPLACE_CATEGORIES as readonly string[]).includes(value)
  );
}

export interface MarketplaceListingDraft {
  title: string;
  description: string;
  priceInr: number;
  category: MarketplaceCategory;
  tags: string[];
}

export interface LocalMarketplaceListing {
  id: string;
  ownerId: string;
  sellerName: string;
  sellerAvatar: string;
  item: MarketplaceItem;
  tags: string[];
  createdAt: string;
}

export type PublishListingResult =
  | { ok: true; listing: LocalMarketplaceListing }
  | { ok: false; reason: string };

export interface PublishListingContext {
  id: string;
  ownerId: string;
  sellerName: string;
  sellerAvatar: string;
  createdAt: string;
  imageUrl?: string;
}

/** Converts the local draft into the existing MarketplaceItem shape. */
export function buildLocalListing(
  draft: MarketplaceListingDraft,
  context: PublishListingContext
): PublishListingResult {
  const title = draft.title.trim();
  const description = draft.description.trim();
  if (title.length < 3) {
    return { ok: false, reason: "Add a title of at least 3 characters." };
  }
  if (!Number.isFinite(draft.priceInr) || draft.priceInr < 0) {
    return { ok: false, reason: "Enter a valid price in ₹ (0 or more)." };
  }
  if (!isMarketplaceCategory(draft.category)) {
    return { ok: false, reason: "Choose a marketplace category." };
  }

  const priceINR = Math.round(draft.priceInr);
  const item: MarketplaceItem = {
    id: context.id,
    name: title,
    imageUrl:
      context.imageUrl ??
      "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=800&q=80",
    category: draft.category,
    description: description || "Local listing saved in this browser.",
    // The existing model shows a USD reference next to ₹; it is only a
    // display estimate and no currency conversion is performed.
    price: Math.round(priceINR / 83),
    priceINR,
    rating: 0,
    sales: 0,
    sellerName: context.sellerName,
    sellerAvatar: context.sellerAvatar,
  };

  return {
    ok: true,
    listing: {
      id: context.id,
      ownerId: context.ownerId,
      sellerName: context.sellerName,
      sellerAvatar: context.sellerAvatar,
      item,
      tags: draft.tags.map((tag) => tag.trim()).filter(Boolean),
      createdAt: context.createdAt,
    },
  };
}

export function localListingsFor(
  records: LocalMarketplaceListing[],
  ownerId: string
): LocalMarketplaceListing[] {
  return records
    .filter((record) => record.ownerId === ownerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** A local listing is owned by the active account, so it cannot be inquired about. */
export function isOwnMarketplaceItem(
  records: LocalMarketplaceListing[],
  ownerId: string,
  itemId: string
): boolean {
  return records.some(
    (record) => record.ownerId === ownerId && record.item.id === itemId
  );
}

/* ------------------------------------------------------------------ */
/* Inquiries                                                           */
/* ------------------------------------------------------------------ */

export interface MarketplaceInquiry {
  id: string;
  ownerId: string;
  itemId: string;
  itemName: string;
  sellerName: string;
  priceInr: number;
  /** Wording that makes the local-only nature explicit in the activity list. */
  note: string;
  createdAt: string;
}

export function createMarketplaceInquiry(
  item: MarketplaceItem,
  context: { id: string; ownerId: string; createdAt: string }
): MarketplaceInquiry {
  return {
    id: context.id,
    ownerId: context.ownerId,
    itemId: item.id,
    itemName: item.name,
    sellerName: item.sellerName,
    priceInr: item.priceINR,
    note: `Recorded locally · no message was sent to ${item.sellerName}.`,
    createdAt: context.createdAt,
  };
}

export function inquiriesFor(
  records: MarketplaceInquiry[],
  ownerId: string
): MarketplaceInquiry[] {
  return records
    .filter((record) => record.ownerId === ownerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* ------------------------------------------------------------------ */
/* Cart                                                                */
/* ------------------------------------------------------------------ */

export interface MarketplaceCartLine {
  id: string;
  ownerId: string;
  itemId: string;
  itemName: string;
  sellerName: string;
  priceInr: number;
  imageUrl: string;
  quantity: number;
  addedAt: string;
  updatedAt: string;
}

/**
 * Adds an item to the owner's local cart, merging a repeated item into one
 * line instead of duplicating it.
 */
export function addItemToCart(
  lines: MarketplaceCartLine[],
  item: MarketplaceItem,
  context: { id: string; ownerId: string; at: string }
): MarketplaceCartLine[] {
  const existing = lines.find(
    (line) => line.ownerId === context.ownerId && line.itemId === item.id
  );

  if (existing) {
    return lines.map((line) =>
      line.id === existing.id
        ? {
            ...line,
            quantity: line.quantity + 1,
            updatedAt: context.at,
          }
        : line
    );
  }

  return [
    ...lines,
    {
      id: context.id,
      ownerId: context.ownerId,
      itemId: item.id,
      itemName: item.name,
      sellerName: item.sellerName,
      priceInr: item.priceINR,
      imageUrl: item.imageUrl,
      quantity: 1,
      addedAt: context.at,
      updatedAt: context.at,
    },
  ];
}

export function cartLinesFor(
  lines: MarketplaceCartLine[],
  ownerId: string
): MarketplaceCartLine[] {
  return lines.filter((line) => line.ownerId === ownerId);
}

export function removeCartLine(
  lines: MarketplaceCartLine[],
  ownerId: string,
  lineId: string
): MarketplaceCartLine[] {
  return lines.filter((line) => !(line.ownerId === ownerId && line.id === lineId));
}

export function cartCount(lines: MarketplaceCartLine[]): number {
  return lines.reduce((total, line) => total + line.quantity, 0);
}

export function cartTotalInr(lines: MarketplaceCartLine[]): number {
  return lines.reduce((total, line) => total + line.priceInr * line.quantity, 0);
}
