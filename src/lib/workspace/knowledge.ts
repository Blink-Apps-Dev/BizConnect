/**
 * Knowledge Centre — pure builders and filters over the existing workspace
 * collections.
 *
 * There is no second knowledge store: products, services, policies and the
 * business profile are the same records the deterministic reply engine already
 * reads. These helpers only validate a draft, scope it to the active business
 * and provide search/counts for the UI.
 */
import type {
  Business,
  BusinessPolicy,
  BusinessProfile,
  BusinessService,
  PolicyKind,
  Product,
  ProductStock,
  WorkspaceState,
} from "../domain/types";

export type KnowledgeTab = "business" | "products" | "services" | "policies";

export const KNOWLEDGE_TABS: Array<{ id: KnowledgeTab; label: string }> = [
  { id: "business", label: "Business profile" },
  { id: "products", label: "Products" },
  { id: "services", label: "Services" },
  { id: "policies", label: "FAQs & policies" },
];

export const PRODUCT_STOCK_OPTIONS: Array<{
  value: ProductStock;
  label: string;
}> = [
  { value: "in_stock", label: "In stock" },
  { value: "low_stock", label: "Low stock" },
  { value: "out_of_stock", label: "Out of stock" },
];

export const POLICY_KIND_LABELS: Record<PolicyKind, string> = {
  delivery: "Delivery",
  returns: "Returns",
  exchanges: "Exchanges",
  payment: "Payment",
  hours: "Store hours",
  discounts: "Discounts",
  support: "Support",
  faq: "FAQ",
};

export const POLICY_KIND_OPTIONS = (
  Object.keys(POLICY_KIND_LABELS) as PolicyKind[]
).map((value) => ({ value, label: POLICY_KIND_LABELS[value] }));

export type SaveResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export interface ProductDraft {
  id?: string;
  name: string;
  sku: string;
  category: string;
  description: string;
  priceInr: number;
  sizes: string[];
  fitNote: string;
  stock: ProductStock;
}

export interface ServiceDraft {
  id?: string;
  name: string;
  description: string;
  requires: string[];
}

export interface PolicyDraft {
  id?: string;
  kind: PolicyKind;
  title: string;
  summary: string;
  details: string[];
}

export interface BusinessKnowledgeDraft {
  name: string;
  handle: string;
  category: string;
  city: string;
  tagline: string;
  storeType: string;
  phoneMasked: string;
  email: string;
  region: string;
  days: string;
}

function text(value: string | undefined | null): string {
  return (value ?? "").trim();
}

function isStock(value: unknown): value is ProductStock {
  return value === "in_stock" || value === "low_stock" || value === "out_of_stock";
}

function isPolicyKind(value: unknown): value is PolicyKind {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(POLICY_KIND_LABELS, value)
  );
}

export function buildProduct(
  draft: ProductDraft,
  context: { id: string; businessId: string; at: string; existing?: Product }
): SaveResult<Product> {
  const name = text(draft.name);
  if (name.length < 2) return { ok: false, error: "Add a product name." };

  if (!Number.isFinite(draft.priceInr) || draft.priceInr < 0) {
    return { ok: false, error: "Enter a valid price in ₹ (0 or more)." };
  }
  if (!isStock(draft.stock)) {
    return { ok: false, error: "Choose a stock status." };
  }

  const sizes = draft.sizes
    .map((size) => text(size).toUpperCase())
    .filter(Boolean);
  if (sizes.length === 0) {
    return { ok: false, error: "Add at least one size (or 'One size')." };
  }

  const existing = context.existing;
  const product: Product = {
    id: existing?.id ?? context.id,
    businessId: context.businessId,
    sku: text(draft.sku) || `BB-${context.id.slice(-6).toUpperCase()}`,
    name,
    description: text(draft.description) || "No description added yet.",
    category: text(draft.category) || "General",
    priceInr: Math.round(draft.priceInr),
    sizes,
    fitNote: text(draft.fitNote) || "Regular fit.",
    stock: draft.stock,
    imageUrl: existing?.imageUrl ?? null,
    createdAt: existing?.createdAt ?? context.at,
    updatedAt: context.at,
  };

  return { ok: true, value: product };
}

export function buildService(
  draft: ServiceDraft,
  context: {
    id: string;
    businessId: string;
    at: string;
    existing?: BusinessService;
  }
): SaveResult<BusinessService> {
  const name = text(draft.name);
  const description = text(draft.description);
  if (name.length < 2) return { ok: false, error: "Add a service name." };
  if (description.length < 5) {
    return { ok: false, error: "Add a short description of the service." };
  }

  const requires = draft.requires.map((item) => text(item)).filter(Boolean);
  const service: BusinessService = {
    id: context.existing?.id ?? context.id,
    businessId: context.businessId,
    name,
    description,
    requires,
  };

  return { ok: true, value: service };
}

export function buildPolicy(
  draft: PolicyDraft,
  context: {
    id: string;
    businessId: string;
    at: string;
    existing?: BusinessPolicy;
  }
): SaveResult<BusinessPolicy> {
  const title = text(draft.title);
  if (title.length < 3) {
    return { ok: false, error: "Add a question or policy title." };
  }
  if (!isPolicyKind(draft.kind)) {
    return { ok: false, error: "Choose a policy type." };
  }

  const details = draft.details.map((line) => text(line)).filter(Boolean);

  if (draft.kind === "faq") {
    const answer = details[1] ?? details[0] ?? "";
    if (answer.length < 3) {
      return { ok: false, error: "Add the approved FAQ answer." };
    }
    return {
      ok: true,
      value: {
        id: context.existing?.id ?? context.id,
        businessId: context.businessId,
        kind: "faq",
        title,
        summary: text(draft.summary) || answer,
        // The engine reads details[1] as the approved answer.
        details: [title, answer],
        updatedAt: context.at,
      },
    };
  }

  if (details.length === 0) {
    return {
      ok: false,
      error: "Add at least one detail line for the policy.",
    };
  }

  return {
    ok: true,
    value: {
      id: context.existing?.id ?? context.id,
      businessId: context.businessId,
      kind: draft.kind,
      title,
      summary: text(draft.summary) || details[0],
      details,
      updatedAt: context.at,
    },
  };
}

/**
 * Business identity/profile fields that are not owned by the Community shell.
 *
 * Owner name, role and store hours stay managed from the Profile screen (the
 * workspace syncs them from there), so they are shown read-only in the
 * Knowledge Centre instead of being overwritten on the next sync.
 */
export function buildBusinessKnowledge(
  draft: BusinessKnowledgeDraft,
  current: { business: Business; profile: BusinessProfile },
  at: string
): SaveResult<{ business: Business; profile: BusinessProfile }> {
  const name = text(draft.name);
  const handle = text(draft.handle);
  if (name.length < 2) return { ok: false, error: "Add the business name." };
  if (!handle.startsWith("@") || handle.length < 3) {
    return { ok: false, error: "Use a handle starting with @." };
  }
  const email = text(draft.email);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }

  const business: Business = {
    ...current.business,
    name,
    handle,
    category: text(draft.category) || current.business.category,
    city: text(draft.city) || current.business.city,
    updatedAt: at,
  };
  const profile: BusinessProfile = {
    ...current.profile,
    tagline: text(draft.tagline),
    storeType: text(draft.storeType),
    phoneMasked: text(draft.phoneMasked),
    email,
    region: text(draft.region),
    city: text(draft.city) || current.profile.city,
    days: text(draft.days) || current.profile.days,
    updatedAt: at,
  };

  return { ok: true, value: { business, profile } };
}

/* ------------------------------------------------------------------ */
/* Scoping + search                                                    */
/* ------------------------------------------------------------------ */

export function scopedProducts(state: WorkspaceState): Product[] {
  return state.products.filter(
    (product) => product.businessId === state.business.id
  );
}

export function scopedServices(state: WorkspaceState): BusinessService[] {
  return state.services.filter(
    (service) => service.businessId === state.business.id
  );
}

export function scopedPolicies(state: WorkspaceState): BusinessPolicy[] {
  return state.policies.filter(
    (policy) => policy.businessId === state.business.id
  );
}

export function productInScope(
  state: WorkspaceState,
  productId: string
): Product | null {
  return (
    scopedProducts(state).find((product) => product.id === productId) ?? null
  );
}

export function serviceInScope(
  state: WorkspaceState,
  serviceId: string
): BusinessService | null {
  return (
    scopedServices(state).find((service) => service.id === serviceId) ?? null
  );
}

export function policyInScope(
  state: WorkspaceState,
  policyId: string
): BusinessPolicy | null {
  return (
    scopedPolicies(state).find((policy) => policy.id === policyId) ?? null
  );
}

function matches(query: string, parts: Array<string | number>): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return parts
    .map((part) => String(part).toLowerCase())
    .some((part) => part.includes(q));
}

export function filterProducts(
  products: Product[],
  query: string
): Product[] {
  return products
    .filter((product) =>
      matches(query, [
        product.name,
        product.category,
        product.sku,
        product.description,
        product.fitNote,
        product.sizes.join(" "),
        product.priceInr,
      ])
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function filterServices(
  services: BusinessService[],
  query: string
): BusinessService[] {
  return services
    .filter((service) =>
      matches(query, [
        service.name,
        service.description,
        service.requires.join(" "),
      ])
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function filterPolicies(
  policies: BusinessPolicy[],
  query: string
): BusinessPolicy[] {
  return policies
    .filter((policy) =>
      matches(query, [
        policy.title,
        policy.summary,
        POLICY_KIND_LABELS[policy.kind],
        policy.details.join(" "),
      ])
    )
    .sort((a, b) => {
      if (a.kind === "faq" && b.kind !== "faq") return 1;
      if (b.kind === "faq" && a.kind !== "faq") return -1;
      return a.title.localeCompare(b.title);
    });
}

export interface KnowledgeCounts {
  products: number;
  services: number;
  policies: number;
  faqs: number;
}

export function knowledgeCounts(state: WorkspaceState): KnowledgeCounts {
  const products = scopedProducts(state);
  const services = scopedServices(state);
  const policies = scopedPolicies(state);
  return {
    products: products.length,
    services: services.length,
    policies: policies.filter((policy) => policy.kind !== "faq").length,
    faqs: policies.filter((policy) => policy.kind === "faq").length,
  };
}
