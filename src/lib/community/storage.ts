/**
 * Validation/migration for the local Community records kept in AppContext.
 *
 * The Community shell already persists under `bizconnect.state.v1`; these
 * records simply join it. A malformed or older payload drops only the invalid
 * rows and still restores everything else, and records scoped to another
 * account are preserved on disk but never shown by the selectors.
 */
import type { MarketplaceItem } from "../../app/data/mockData";
import type { FeedCommentRecord } from "./feed";
import {
  isMarketplaceCategory,
  type LocalMarketplaceListing,
  type MarketplaceCartLine,
  type MarketplaceInquiry,
} from "./marketplace";

export interface CommunityRecords {
  feedComments: FeedCommentRecord[];
  marketplaceListings: LocalMarketplaceListing[];
  marketplaceInquiries: MarketplaceInquiry[];
  marketplaceCart: MarketplaceCartLine[];
}

export function emptyCommunityRecords(): CommunityRecords {
  return {
    feedComments: [],
    marketplaceListings: [],
    marketplaceInquiries: [],
    marketplaceCart: [],
  };
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringList(value: unknown): string[] {
  return array(value).filter((entry): entry is string => typeof entry === "string");
}

function normaliseFeedComment(value: unknown): FeedCommentRecord | null {
  if (!isRecord(value)) return null;
  const id = text(value.id);
  const postId = text(value.postId);
  const ownerId = text(value.ownerId);
  const author = text(value.author);
  const body = text(value.text);
  const createdAt = text(value.createdAt);
  if (!id || !postId || !ownerId || !author || !body || !createdAt) return null;

  return {
    id,
    postId,
    ownerId,
    author,
    avatar: text(value.avatar) ?? "",
    text: body,
    createdAt,
  };
}

function normaliseItem(value: unknown): MarketplaceItem | null {
  if (!isRecord(value)) return null;
  const id = text(value.id);
  const name = text(value.name);
  const description = text(value.description);
  const category = value.category;
  const price = finiteNumber(value.price);
  const priceINR = finiteNumber(value.priceINR);
  const rating = finiteNumber(value.rating);
  const sales = finiteNumber(value.sales);
  const sellerName = text(value.sellerName);
  if (
    !id ||
    !name ||
    !description ||
    !isMarketplaceCategory(category) ||
    price === null ||
    priceINR === null ||
    rating === null ||
    sales === null ||
    !sellerName
  ) {
    return null;
  }

  return {
    id,
    name,
    imageUrl: text(value.imageUrl) ?? "",
    category,
    description,
    price,
    priceINR,
    ...(finiteNumber(value.originalPrice) !== null
      ? { originalPrice: finiteNumber(value.originalPrice) as number }
      : {}),
    rating,
    sales,
    sellerName,
    sellerAvatar: text(value.sellerAvatar) ?? "",
    ...(typeof value.fastDelivery === "boolean"
      ? { fastDelivery: value.fastDelivery }
      : {}),
    ...(typeof value.bestSeller === "boolean" ? { bestSeller: value.bestSeller } : {}),
  };
}

function normaliseListing(value: unknown): LocalMarketplaceListing | null {
  if (!isRecord(value)) return null;
  const id = text(value.id);
  const ownerId = text(value.ownerId);
  const sellerName = text(value.sellerName);
  const createdAt = text(value.createdAt);
  const item = normaliseItem(value.item);
  if (!id || !ownerId || !sellerName || !createdAt || !item) return null;

  return {
    id,
    ownerId,
    sellerName,
    sellerAvatar: text(value.sellerAvatar) ?? "",
    item,
    tags: stringList(value.tags),
    createdAt,
  };
}

function normaliseInquiry(value: unknown): MarketplaceInquiry | null {
  if (!isRecord(value)) return null;
  const id = text(value.id);
  const ownerId = text(value.ownerId);
  const itemId = text(value.itemId);
  const itemName = text(value.itemName);
  const sellerName = text(value.sellerName);
  const priceInr = finiteNumber(value.priceInr);
  const note = text(value.note);
  const createdAt = text(value.createdAt);
  if (
    !id ||
    !ownerId ||
    !itemId ||
    !itemName ||
    !sellerName ||
    priceInr === null ||
    !note ||
    !createdAt
  ) {
    return null;
  }

  return {
    id,
    ownerId,
    itemId,
    itemName,
    sellerName,
    priceInr,
    note,
    createdAt,
  };
}

function normaliseCartLine(value: unknown): MarketplaceCartLine | null {
  if (!isRecord(value)) return null;
  const id = text(value.id);
  const ownerId = text(value.ownerId);
  const itemId = text(value.itemId);
  const itemName = text(value.itemName);
  const sellerName = text(value.sellerName);
  const priceInr = finiteNumber(value.priceInr);
  const quantity = finiteNumber(value.quantity);
  const addedAt = text(value.addedAt);
  const updatedAt = text(value.updatedAt);
  if (
    !id ||
    !ownerId ||
    !itemId ||
    !itemName ||
    !sellerName ||
    priceInr === null ||
    quantity === null ||
    quantity < 1 ||
    !addedAt ||
    !updatedAt
  ) {
    return null;
  }

  return {
    id,
    ownerId,
    itemId,
    itemName,
    sellerName,
    priceInr,
    imageUrl: text(value.imageUrl) ?? "",
    quantity: Math.floor(quantity),
    addedAt,
    updatedAt,
  };
}

function normaliseList<T>(
  value: unknown,
  normalise: (entry: unknown) => T | null
): T[] {
  return array(value)
    .map(normalise)
    .filter((entry): entry is T => entry !== null);
}

/** Restores whatever is valid from an older/partial persisted payload. */
export function normaliseCommunityRecords(raw: unknown): CommunityRecords {
  if (!isRecord(raw)) return emptyCommunityRecords();

  return {
    feedComments: normaliseList(raw.feedComments, normaliseFeedComment),
    marketplaceListings: normaliseList(
      raw.marketplaceListings,
      normaliseListing
    ),
    marketplaceInquiries: normaliseList(
      raw.marketplaceInquiries,
      normaliseInquiry
    ),
    marketplaceCart: normaliseList(raw.marketplaceCart, normaliseCartLine),
  };
}
