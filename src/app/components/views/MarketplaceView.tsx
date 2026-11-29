"use client";

import { useState } from "react";
import {
  Star,
  TrendingUp,
  Zap,
  ShoppingCart,
  Upload,
  Search,
  Trash2,
  CheckCircle2,
} from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { cn } from "@/lib/utils";
import { Card, Button, Badge, Avatar, Modal } from "@/components/ui";
import { MARKETPLACE_ITEMS, type MarketplaceItem } from "@/app/data/mockData";
import {
  MARKETPLACE_CATEGORIES,
  cartCount,
  cartLinesFor,
  cartTotalInr,
  inquiriesFor,
  localListingsFor,
  type MarketplaceCategory,
} from "@/lib/community/marketplace";
import { formatInr, formatRelative } from "@/lib/domain/format";

const CATEGORIES = ["All", ...MARKETPLACE_CATEGORIES];
const SORT_OPTIONS = ["Popular", "Newest", "Price: Low → High", "Price: High → Low"];

export function MarketplaceView() {
  const {
    searchQuery,
    communityScopeId,
    marketplaceListings,
    marketplaceInquiries,
    marketplaceCart,
    publishMarketplaceListing,
    recordMarketplaceInquiry,
    addMarketplaceItemToCart,
    removeMarketplaceCartLine,
  } = useApp();

  const [activeCategory, setActiveCategory] = useState("All");
  const [sortBy, setSortBy] = useState("Popular");
  const [selectedItem, setSelectedItem] = useState<MarketplaceItem | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [upTitle, setUpTitle] = useState("");
  const [upDesc, setUpDesc] = useState("");
  const [upPrice, setUpPrice] = useState("");
  const [upCategory, setUpCategory] =
    useState<MarketplaceCategory>("Ready-Made Apps");
  const [upTags, setUpTags] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [publishedTitle, setPublishedTitle] = useState<string | null>(null);
  const [publishedId, setPublishedId] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [inquiryNote, setInquiryNote] = useState<string | null>(null);
  const [cartNote, setCartNote] = useState<string | null>(null);

  const localListings = localListingsFor(marketplaceListings, communityScopeId);
  const localIds = new Set(localListings.map((listing) => listing.item.id));
  const tagsById = new Map(
    localListings.map((listing) => [listing.item.id, listing.tags])
  );
  const inquiries = inquiriesFor(marketplaceInquiries, communityScopeId);
  const selectedIsOwn = selectedItem ? localIds.has(selectedItem.id) : false;
  const cartLines = cartLinesFor(marketplaceCart, communityScopeId);
  const cartQuantity = cartCount(cartLines);
  const cartTotal = cartTotalInr(cartLines);
  const allItems = [...localListings.map((listing) => listing.item), ...MARKETPLACE_ITEMS];

  const filtered = allItems
    .filter((item) => {
      const matchesCategory =
        activeCategory === "All" || item.category === activeCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (tagsById.get(item.id) ?? []).some((tag) =>
          tag.toLowerCase().includes(q)
        );
      return matchesCategory && matchesSearch;
    })
    .sort((a, b) => {
      const createdA = localListings.find((l) => l.item.id === a.id)?.createdAt ?? "";
      const createdB = localListings.find((l) => l.item.id === b.id)?.createdAt ?? "";
      switch (sortBy) {
        case "Newest":
          if (createdA || createdB) return createdB.localeCompare(createdA);
          return b.id.localeCompare(a.id);
        case "Price: Low → High":
          return a.priceINR - b.priceINR;
        case "Price: High → Low":
          return b.priceINR - a.priceINR;
        default:
          return b.sales - a.sales;
      }
    });

  function openUpload() {
    setUploadOpen(true);
    setPublishedTitle(null);
    setPublishedId(null);
    setUploadError(null);
  }

  function handleUpload() {
    const result = publishMarketplaceListing({
      title: upTitle,
      description: upDesc,
      priceInr: Number(upPrice),
      category: upCategory,
      tags: upTags.split(","),
    });
    if (!result.ok) {
      setUploadError(result.reason);
      return;
    }
    setPublishedTitle(result.listing.item.name);
    setPublishedId(result.listing.item.id);
    setUploadError(null);
    setUpTitle("");
    setUpDesc("");
    setUpPrice("");
    setUpTags("");
    // Make the new local listing easy to find when the modal closes.
    setActiveCategory("All");
    setSortBy("Newest");
  }

  function openItem(item: MarketplaceItem) {
    setSelectedItem(item);
    setInquiryNote(null);
    setCartNote(null);
  }

  function handleInquire() {
    if (!selectedItem) return;
    if (selectedIsOwn) {
      setInquiryNote(
        "This is your own local listing. You cannot send an inquiry to yourself."
      );
      return;
    }
    const inquiry = recordMarketplaceInquiry(selectedItem);
    if (!inquiry) {
      setInquiryNote(
        "This item belongs to your account, so no inquiry was recorded."
      );
      return;
    }
    setInquiryNote(`${inquiry.note} It is listed under Recorded inquiries below.`);
  }

  function handleAddToCart() {
    if (!selectedItem) return;
    addMarketplaceItemToCart(selectedItem);
    setCartNote(
      "Added to your local cart. No checkout is started and no payment or order is placed."
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-foreground-primary">
            Marketplace
          </h1>
          <p className="text-sm text-foreground-muted mt-0.5">
            Ready-made apps, templates, workflows & tools
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setCartOpen(true)}
            className="relative flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-surface text-sm font-semibold text-foreground-primary hover:bg-surface-raised transition-colors"
          >
            <ShoppingCart size={16} />
            Cart
            {cartQuantity > 0 && (
              <span className="ml-0.5 min-w-5 h-5 px-1 rounded-full bg-accent text-white text-[10px] font-bold flex items-center justify-center">
                {cartQuantity}
              </span>
            )}
          </button>
          <button
            onClick={openUpload}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white text-sm font-semibold hover:bg-accent-hover transition-colors shadow-sm"
          >
            <Upload size={16} /> Save local listing
          </button>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={cn(
              "px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all border",
              activeCategory === cat
                ? "bg-accent text-white border-accent"
                : "bg-surface text-foreground-secondary border-border hover:bg-surface-raised"
            )}
          >
            {cat}
          </button>
        ))}
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          aria-label="Sort marketplace items"
          className="ml-auto px-3 py-1.5 text-xs border border-border rounded-xl bg-surface text-foreground-primary shrink-0"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </div>

      <p className="text-xs text-foreground-muted mb-4">
        {filtered.length} item{filtered.length !== 1 ? "s" : ""} found
        {searchQuery && <> for &ldquo;{searchQuery}&rdquo;</>}
        <span className="ml-1 text-foreground-muted">
          · Publish, Inquire and Cart actions are recorded locally in this browser.
        </span>
      </p>

      {/* Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((item) => {
          const isLocal = localIds.has(item.id);
          return (
            <button key={item.id} type="button" onClick={() => openItem(item)} aria-label={`View ${item.name}`} className="text-left block w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas rounded-2xl">
              <Card className="overflow-hidden hover:shadow-md transition-all group">
                {/* Thumbnail */}
                <div className="relative h-40 bg-surface-raised overflow-hidden">
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  {item.bestSeller && (
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-warning text-white text-[10px] font-bold flex items-center gap-1">
                      <TrendingUp size={10} /> Bestseller
                    </span>
                  )}
                  {item.fastDelivery && (
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-success text-white text-[10px] font-bold flex items-center gap-1">
                      <Zap size={10} /> Fast Delivery
                    </span>
                  )}
                  {isLocal && (
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/78 text-white text-[10px] font-bold">
                      Local only
                    </span>
                  )}
                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                    <span className="px-2.5 py-1 rounded-lg bg-surface/95 text-foreground-primary text-sm font-bold shadow-sm">
                      {formatInr(item.priceINR)}
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-surface/95 text-foreground-secondary text-xs font-medium shadow-sm">
                      ${item.price}
                    </span>
                  </div>
                </div>

                {/* Info */}
                <div className="p-3.5">
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <p className="text-sm font-semibold text-foreground-primary line-clamp-1">
                      {item.name}
                    </p>
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      {item.category}
                    </Badge>
                  </div>
                  <p className="text-xs text-foreground-muted line-clamp-2 mb-2.5 leading-relaxed">
                    {item.description}
                  </p>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Avatar name={item.sellerName} src={item.sellerAvatar} size="xs" />
                      <span className="text-xs text-foreground-muted">{item.sellerName}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-foreground-muted">
                      {item.rating > 0 && (
                        <span className="flex items-center gap-0.5">
                          <Star size={11} className="text-warning-text fill-[#F59E0B]" />
                          {item.rating}
                        </span>
                      )}
                      {item.sales > 0 && (
                        <span className="flex items-center gap-0.5">
                          <ShoppingCart size={11} />
                          {item.sales.toLocaleString()}
                        </span>
                      )}
                      {isLocal && <span className="text-[10px] text-foreground-muted">Not sold yet</span>}
                    </div>
                  </div>
                </div>
              </Card>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-16">
          <div className="w-14 h-14 rounded-2xl bg-surface-raised flex items-center justify-center mx-auto mb-3">
            <Search size={24} className="text-foreground-muted" />
          </div>
          <p className="text-sm font-medium text-foreground-primary">No items found</p>
          <p className="text-xs text-foreground-muted mt-1">
            Try a different category or search term
          </p>
        </div>
      )}

      {/* Locally recorded inquiries */}
      {inquiries.length > 0 && (
        <Card className="mt-6 p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-foreground-muted uppercase tracking-wider">
              Recorded inquiries (local)
            </p>
            <Badge variant="outline" className="text-[10px]">
              {inquiries.length} local
            </Badge>
          </div>
          <div className="space-y-2">
            {inquiries.slice(0, 5).map((inquiry) => (
              <div
                key={inquiry.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-border bg-surface"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground-primary truncate">
                    {inquiry.itemName}
                  </p>
                  <p className="text-[10px] text-foreground-muted">
                    {inquiry.sellerName} · {formatRelative(inquiry.createdAt)} ·{" "}
                    {inquiry.note}
                  </p>
                </div>
                <span className="text-xs font-semibold text-foreground-primary">
                  {formatInr(inquiry.priceInr)}
                </span>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-foreground-muted mt-2">
            These are local notes only. No message was sent to a seller.
          </p>
        </Card>
      )}

      {/* Item Detail Drawer */}
      <Modal isOpen={!!selectedItem} onClose={() => setSelectedItem(null)} className="max-w-2xl">
        {selectedItem && (
          <div className="flex flex-col md:flex-row">
            <div className="md:w-1/2 h-56 md:h-auto bg-surface-raised overflow-hidden">
              <img
                src={selectedItem.imageUrl}
                alt={selectedItem.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="md:w-1/2 p-6">
              <div className="flex items-center gap-2 mb-2">
                <Badge variant="outline">{selectedItem.category}</Badge>
                {localIds.has(selectedItem.id) && (
                  <Badge variant="warning" className="text-[10px]">
                    Local only
                  </Badge>
                )}
              </div>
              <h2 className="text-xl font-bold text-foreground-primary font-display mb-2">
                {selectedItem.name}
              </h2>
              <div className="flex items-center gap-3 mb-3">
                <div className="flex items-center gap-1.5">
                  <Avatar
                    name={selectedItem.sellerName}
                    src={selectedItem.sellerAvatar}
                    size="xs"
                  />
                  <span className="text-sm text-foreground-secondary">{selectedItem.sellerName}</span>
                </div>
                <div className="flex items-center gap-1.5 text-sm text-foreground-muted">
                  {selectedItem.rating > 0 ? (
                    <>
                      <Star size={13} className="text-warning-text fill-[#F59E0B]" />
                      {selectedItem.rating} · {selectedItem.sales.toLocaleString()} sales
                    </>
                  ) : (
                    "Local listing · no sales yet"
                  )}
                </div>
              </div>
              <div className="flex items-baseline gap-3 mb-4">
                <span className="text-2xl font-bold text-foreground-primary">
                  {formatInr(selectedItem.priceINR)}
                </span>
                <span className="text-lg text-foreground-muted">${selectedItem.price}</span>
                {selectedItem.originalPrice && (
                  <span className="text-sm text-foreground-muted line-through">
                    ${selectedItem.originalPrice}
                  </span>
                )}
              </div>
              <p className="text-sm text-foreground-secondary leading-relaxed mb-4">
                {selectedItem.description}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={handleInquire}
                  disabled={selectedIsOwn}
                  title={
                    selectedIsOwn
                      ? "You cannot inquire about your own listing"
                      : undefined
                  }
                >
                  {selectedIsOwn ? "Your listing" : "Inquire Now"}
                </Button>
                <Button variant="secondary" onClick={handleAddToCart}>
                  Add to Cart
                </Button>
              </div>
              <p className="text-[10px] text-foreground-muted mt-2">
                {selectedIsOwn
                  ? "This is your own local listing, so inquiries to yourself are disabled. Add to Cart remains a local-only action."
                  : "These actions are saved in this browser only. No inquiry is sent and no purchase is made."}
              </p>
              {inquiryNote && (
                <p
                  role="status"
                  className="mt-3 text-xs text-success-text bg-success-soft border border-success-border rounded-xl px-3 py-2"
                >
                  {inquiryNote}
                </p>
              )}
              {cartNote && (
                <p
                  role="status"
                  className="mt-2 text-xs text-accent-text bg-accent-soft border border-accent/40 rounded-xl px-3 py-2"
                >
                  {cartNote}
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Upload Modal */}
      <Modal
        isOpen={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          setPublishedTitle(null);
          setPublishedId(null);
          setUploadError(null);
        }}
        className="max-w-md"
      >
        <div className="p-6">
          {publishedTitle ? (
            <div className="text-center py-6">
              <div className="w-14 h-14 rounded-2xl bg-success-soft flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 size={24} className="text-success-text" />
              </div>
              <p className="text-sm font-semibold text-foreground-primary">
                Listing saved locally
              </p>
              <p className="text-xs text-foreground-muted mt-1">
                &ldquo;{publishedTitle}&rdquo; is now in your local marketplace for
                this account.
              </p>
              <p className="text-[11px] text-foreground-muted mt-3">
                Not published to other users. No listing was uploaded and no payment
                was processed.
              </p>
              <Button
                variant="primary"
                className="w-full mt-4"
                onClick={() => {
                  const listing = localListings.find((row) => row.item.id === publishedId);
                  setUploadOpen(false);
                  setPublishedTitle(null);
                  setPublishedId(null);
                  if (listing) openItem(listing.item);
                }}
              >
                View local listing
              </Button>
            </div>
          ) : (
            <>
              <h3 className="text-lg font-bold text-foreground-primary font-display mb-1">
                Save local listing
              </h3>
              <p className="text-[11px] text-foreground-muted mb-4">
                This saves a listing locally for this account. It is not published
                to the public marketplace.
              </p>
              <div className="space-y-3 mb-4">
                <input
                  value={upTitle}
                  onChange={(e) => setUpTitle(e.target.value)}
                  aria-label="Listing title"
                  placeholder="Title (e.g., 'N8N Automation Pack')"
                  className="w-full px-3 py-2.5 text-sm border border-border rounded-xl text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
                <textarea
                  value={upDesc}
                  onChange={(e) => setUpDesc(e.target.value)}
                  aria-label="Listing description"
                  placeholder="Description"
                  rows={3}
                  className="w-full px-3 py-2.5 text-sm border border-border rounded-xl resize-none text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
                <div className="flex gap-3">
                  <input
                    value={upPrice}
                    onChange={(e) => setUpPrice(e.target.value)}
                    aria-label="Price in Indian rupees"
                    inputMode="numeric"
                    placeholder="Price (₹)"
                    className="flex-1 px-3 py-2.5 text-sm border border-border rounded-xl text-foreground-primary placeholder:text-foreground-muted"
                  />
                  <select
                    value={upCategory}
                    onChange={(e) =>
                      setUpCategory(e.target.value as MarketplaceCategory)
                    }
                    aria-label="Listing category"
                    className="flex-1 px-3 py-2.5 text-sm border border-border rounded-xl bg-surface text-foreground-primary"
                  >
                    {MARKETPLACE_CATEGORIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <input
                  value={upTags}
                  onChange={(e) => setUpTags(e.target.value)}
                  aria-label="Comma-separated keyword tags"
                  placeholder="Keyword tags (comma-separated)"
                  className="w-full px-3 py-2.5 text-sm border border-border rounded-xl text-foreground-primary placeholder:text-foreground-muted"
                />
                <p className="text-[10px] text-foreground-muted">
                  Tags help you find your local listing via search.
                </p>
                {uploadError && (
                  <p role="alert" className="text-xs text-danger-text">
                    {uploadError}
                  </p>
                )}
              </div>
              <Button
                variant="primary"
                className="w-full"
                onClick={handleUpload}
                disabled={!upTitle.trim() || !upPrice.trim()}
              >
                Save local listing
              </Button>
            </>
          )}
        </div>
      </Modal>

      {/* Local cart */}
      <Modal isOpen={cartOpen} onClose={() => setCartOpen(false)} className="max-w-md">
        <div className="p-6">
          <h3 className="text-lg font-bold text-foreground-primary font-display mb-1">
            Local cart
          </h3>
          <p className="text-[11px] text-foreground-muted mb-4">
            {cartQuantity} item{cartQuantity === 1 ? "" : "s"} saved in this browser
          </p>
          {cartLines.length === 0 ? (
            <p className="text-sm text-foreground-muted text-center py-8">
              Your local cart is empty. Add an item from its detail view.
            </p>
          ) : (
            <div className="space-y-2">
              {cartLines.map((line) => (
                <div
                  key={line.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl border border-border"
                >
                  <img
                    src={line.imageUrl}
                    alt={line.itemName}
                    className="w-12 h-12 rounded-lg object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground-primary truncate">
                      {line.itemName}
                    </p>
                    <p className="text-[10px] text-foreground-muted">
                      {line.sellerName} · Qty {line.quantity}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-foreground-primary shrink-0">
                    {formatInr(line.priceInr * line.quantity)}
                  </p>
                  <button
                    onClick={() => removeMarketplaceCartLine(line.id)}
                    aria-label={`Remove ${line.itemName} from cart`}
                    className="p-1.5 rounded-lg text-foreground-muted hover:text-danger-text hover:bg-danger-soft transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {cartLines.length > 0 && (
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-border-subtle">
              <span className="text-sm text-foreground-muted">Local total</span>
              <span className="text-base font-bold text-foreground-primary">
                {formatInr(cartTotal)}
              </span>
            </div>
          )}
          <p className="text-[10px] text-foreground-muted mt-3">
            Local cart only — no checkout, payment or order is placed.
          </p>
        </div>
      </Modal>
    </div>
  );
}
