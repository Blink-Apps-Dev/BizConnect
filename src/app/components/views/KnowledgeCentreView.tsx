"use client";

import { useState, type ReactNode } from "react";
import {
  BookOpen,
  Building2,
  HelpCircle,
  Layers,
  Package,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  AlertTriangle,
  X,
} from "lucide-react";
import { useApp } from "@/app/context/AppContext";
import { useWorkspace } from "@/lib/workspace/store";
import { cn } from "@/lib/utils";
import { Avatar, Badge, Button, Card, Modal } from "@/components/ui";
import { formatInr, formatTimeRange } from "@/lib/domain/format";
import type {
  BusinessPolicy,
  BusinessService,
  PolicyKind,
  Product,
  ProductStock,
} from "@/lib/domain/types";
import {
  KNOWLEDGE_TABS,
  POLICY_KIND_LABELS,
  POLICY_KIND_OPTIONS,
  PRODUCT_STOCK_OPTIONS,
  filterPolicies,
  filterProducts,
  filterServices,
  knowledgeCounts,
  scopedPolicies,
  scopedProducts,
  scopedServices,
  type BusinessKnowledgeDraft,
  type KnowledgeTab,
  type PolicyDraft,
  type ProductDraft,
  type ServiceDraft,
} from "@/lib/workspace/knowledge";
import { WorkspaceTabs } from "./WorkspaceTabs";

const INPUT =
  "w-full px-3 py-2.5 text-sm border border-border rounded-xl bg-surface-sunken text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent";

const DRAFT_ENGINE_NOTE =
  "The draft engine quotes only these records. If an answer is missing, the draft escalates to the owner instead of inventing one.";

const EMPTY_PRODUCT: ProductDraft = {
  name: "",
  sku: "",
  category: "",
  description: "",
  priceInr: 0,
  sizes: ["S", "M", "L"],
  fitNote: "",
  stock: "in_stock",
};

const EMPTY_SERVICE: ServiceDraft = {
  name: "",
  description: "",
  requires: [],
};

const EMPTY_POLICY: PolicyDraft = {
  kind: "delivery",
  title: "",
  summary: "",
  details: [],
};

function defaultBusinessForm(state: {
  business: { name: string; handle: string; category: string; city: string };
  profile: {
    tagline: string;
    storeType: string;
    phoneMasked: string;
    email: string;
    region: string;
    days: string;
  };
}): BusinessKnowledgeDraft {
  return {
    name: state.business.name,
    handle: state.business.handle,
    category: state.business.category,
    city: state.business.city,
    tagline: state.profile.tagline,
    storeType: state.profile.storeType,
    phoneMasked: state.profile.phoneMasked,
    email: state.profile.email,
    region: state.profile.region,
    days: state.profile.days,
  };
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-foreground-secondary">{label}</span>
      {children}
      {hint && <span className="block text-[10px] text-foreground-muted mt-1">{hint}</span>}
    </label>
  );
}

function stockVariant(stock: ProductStock) {
  if (stock === "in_stock") return "success" as const;
  if (stock === "low_stock") return "warning" as const;
  return "destructive" as const;
}

export function KnowledgeCentreView() {
  const { searchQuery } = useApp();
  const {
    state,
    notice,
    dismissNotice,
    saveProduct,
    deleteProduct,
    saveService,
    deleteService,
    savePolicy,
    deletePolicy,
    saveBusinessKnowledge,
  } = useWorkspace();

  const [tab, setTab] = useState<KnowledgeTab>("business");
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<
    "business" | "product" | "service" | "policy" | null
  >(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "product" | "service" | "policy";
    id: string;
    label: string;
  } | null>(null);

  const [businessForm, setBusinessForm] = useState<BusinessKnowledgeDraft>(() =>
    defaultBusinessForm(state)
  );
  const [productForm, setProductForm] = useState<ProductDraft>(EMPTY_PRODUCT);
  const [serviceForm, setServiceForm] = useState<ServiceDraft>(EMPTY_SERVICE);
  const [policyForm, setPolicyForm] = useState<PolicyDraft>(EMPTY_POLICY);
  const [policyDetails, setPolicyDetails] = useState("");

  const products = scopedProducts(state);
  const services = scopedServices(state);
  const policies = scopedPolicies(state);
  const counts = knowledgeCounts(state);
  const term = query.trim() || searchQuery.trim();
  const visibleProducts = filterProducts(products, term);
  const visibleServices = filterServices(services, term);
  const visiblePolicies = filterPolicies(policies, term);

  const countsForTab: Record<KnowledgeTab, number> = {
    business: 0,
    products: counts.products,
    services: counts.services,
    policies: counts.policies + counts.faqs,
  };

  function closeEditor() {
    setEditor(null);
    setEditingId(null);
    setFormError(null);
  }

  function openBusiness() {
    setBusinessForm(defaultBusinessForm(state));
    setEditingId(null);
    setFormError(null);
    setEditor("business");
  }

  function openProduct(product?: Product) {
    setProductForm(
      product
        ? {
            id: product.id,
            name: product.name,
            sku: product.sku,
            category: product.category,
            description: product.description,
            priceInr: product.priceInr,
            sizes: product.sizes,
            fitNote: product.fitNote,
            stock: product.stock,
          }
        : EMPTY_PRODUCT
    );
    setEditingId(product?.id ?? null);
    setFormError(null);
    setEditor("product");
  }

  function openService(service?: BusinessService) {
    setServiceForm(
      service
        ? {
            id: service.id,
            name: service.name,
            description: service.description,
            requires: service.requires,
          }
        : EMPTY_SERVICE
    );
    setEditingId(service?.id ?? null);
    setFormError(null);
    setEditor("service");
  }

  function openPolicy(policy?: BusinessPolicy) {
    setPolicyForm(
      policy
        ? {
            id: policy.id,
            kind: policy.kind,
            title: policy.title,
            summary: policy.summary,
            details: policy.details,
          }
        : EMPTY_POLICY
    );
    setPolicyDetails(
      policy
        ? policy.kind === "faq"
          ? policy.details[1] ?? policy.summary
          : policy.details.join("\n")
        : ""
    );
    setEditingId(policy?.id ?? null);
    setFormError(null);
    setEditor("policy");
  }

  function saveProductForm() {
    const result = saveProduct(productForm);
    if (!result.ok) {
      setFormError(result.reason ?? "Could not save this product.");
      return;
    }
    closeEditor();
  }

  function saveServiceForm() {
    const result = saveService(serviceForm);
    if (!result.ok) {
      setFormError(result.reason ?? "Could not save this service.");
      return;
    }
    closeEditor();
  }

  function savePolicyForm() {
    const details =
      policyForm.kind === "faq"
        ? [policyForm.title, policyDetails]
        : policyDetails
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);
    const result = savePolicy({ ...policyForm, details });
    if (!result.ok) {
      setFormError(result.reason ?? "Could not save this policy.");
      return;
    }
    closeEditor();
  }

  function saveBusinessForm() {
    const result = saveBusinessKnowledge(businessForm);
    if (!result.ok) {
      setFormError(result.reason ?? "Could not save the business profile.");
      return;
    }
    closeEditor();
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    const result =
      deleteTarget.kind === "product"
        ? deleteProduct(deleteTarget.id)
        : deleteTarget.kind === "service"
          ? deleteService(deleteTarget.id)
          : deletePolicy(deleteTarget.id);
    if (!result.ok) {
      setFormError(result.reason ?? "Could not remove this record.");
      setDeleteTarget(null);
      return;
    }
    setDeleteTarget(null);
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/40 bg-accent-soft">
            <BookOpen size={17} className="text-accent-text" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-tight text-foreground-primary">
              Knowledge Centre
            </h1>
            <p className="mt-0.5 text-xs text-foreground-muted">
              The only records the draft engine is allowed to quote.
            </p>
          </div>
        </div>
        <WorkspaceTabs />
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-success-border bg-success-soft px-3 py-2.5">
        <Sparkles size={14} className="mt-0.5 text-success-text shrink-0" />
        <p className="min-w-0 text-xs leading-relaxed text-success-text">{DRAFT_ENGINE_NOTE}</p>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-warning-border bg-warning-soft px-3 py-2.5"
        >
          <p className="min-w-0 text-xs text-warning-text">{notice}</p>
          <button
            type="button"
            onClick={dismissNotice}
            className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-warning-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          { label: "Products", value: counts.products, icon: Package, tone: "bg-accent-soft text-accent-text" },
          { label: "Services", value: counts.services, icon: Layers, tone: "bg-success-soft text-success-text" },
          { label: "Policies", value: counts.policies, icon: BookOpen, tone: "bg-warning-soft text-warning-text" },
          { label: "FAQs", value: counts.faqs, icon: HelpCircle, tone: "bg-accent-soft text-accent-text" },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="flex min-w-0 items-center gap-2 rounded-xl border border-border-subtle bg-surface-sunken px-2.5 py-2"
            >
              <div className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", stat.tone)}>
                <Icon size={14} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight tabular-nums text-foreground-primary">{stat.value}</p>
                <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-foreground-muted">
                  {stat.label}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div
          role="tablist"
          aria-label="Knowledge sections"
          className="flex min-w-0 flex-1 gap-1 overflow-x-auto pb-1"
        >
          {KNOWLEDGE_TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={cn(
                  "shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
                  active
                    ? "border-accent bg-accent text-white"
                    : "border-border bg-surface-sunken text-foreground-secondary hover:border-border-strong hover:text-foreground-primary"
                )}
              >
                {item.label}
                {countsForTab[item.id] > 0 && (
                  <span
                    className={cn(
                      "ml-1.5 tabular-nums",
                      active ? "text-white/75" : "text-foreground-muted"
                    )}
                  >
                    {countsForTab[item.id]}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="relative shrink-0 sm:w-64">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-foreground-muted"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search this knowledge…"
            aria-label="Search knowledge"
            className="w-full rounded-xl border border-border bg-surface-sunken py-2 pl-8 pr-9 text-xs text-foreground-primary placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear knowledge search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-foreground-muted hover:bg-surface-raised hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {tab === "business" && (
        <Card className="p-4">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar
                name={state.business.name}
                src={null}
                size="sm"
              />
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-foreground-primary">
                  {state.business.name}
                </h2>
                <p className="truncate text-xs text-foreground-muted">
                  {state.business.handle} · {state.business.category} · {state.business.city}
                </p>
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={openBusiness}>
              <Pencil size={13} /> Edit profile
            </Button>
          </div>

          <p className="mb-3 text-xs leading-relaxed text-foreground-secondary">{state.profile.tagline}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {[
              { label: "Store type", value: state.profile.storeType },
              { label: "Phone", value: state.profile.phoneMasked },
              { label: "Email", value: state.profile.email },
              { label: "Region", value: `${state.profile.city}, ${state.profile.region}` },
              { label: "Open days", value: state.profile.days },
              { label: "Store hours", value: formatTimeRange(state.profile.hours.open, state.profile.hours.close) },
            ].map((row) => (
              <div key={row.label} className="p-3 rounded-xl bg-surface-raised border border-border-subtle min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-foreground-muted font-semibold">
                  {row.label}
                </p>
                <p className="text-sm text-foreground-primary mt-0.5 break-words">{row.value || "Not set"}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-start gap-2 p-3 rounded-xl bg-warning-soft border border-warning-border">
            <Building2 size={14} className="mt-0.5 text-warning-text shrink-0" />
            <p className="text-[11px] text-warning-text">
              Owner name, role and store hours are managed from Profile so the
              Community shell and workspace stay in sync. Everything else here is
              knowledge the draft engine can use.
            </p>
          </div>
        </Card>
      )}

      {tab === "products" && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-foreground-primary">
              Product catalogue
              <span className="ml-2 text-xs font-normal text-foreground-muted">
                Prices, sizes and stock come from here.
              </span>
            </p>
            <Button size="sm" onClick={() => openProduct()}>
              <Plus size={14} /> Add product
            </Button>
          </div>

          {visibleProducts.length === 0 ? (
            <Card className="p-6 text-center">
              <Package size={24} className="mx-auto text-border-strong mb-2" />
              <p className="text-sm font-medium text-foreground-primary">
                {products.length === 0 ? "No products yet" : "No products match your search"}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-foreground-muted">
                {products.length === 0
                  ? "Add a product so price, size and stock questions can be answered."
                  : "Try a different name, category or SKU."}
              </p>
              {products.length > 0 && query && (
                <Button size="sm" variant="secondary" className="mt-3" onClick={() => setQuery("")}>
                  Clear search
                </Button>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleProducts.map((product) => (
                <Card key={product.id} className="p-4 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground-primary truncate">
                        {product.name}
                      </p>
                      <p className="text-[10px] text-foreground-muted">
                        {product.sku} · {product.category}
                      </p>
                    </div>
                    <Badge variant={stockVariant(product.stock)} className="shrink-0 text-[10px]">
                      {PRODUCT_STOCK_OPTIONS.find((s) => s.value === product.stock)?.label}
                    </Badge>
                  </div>
                  <p className="text-lg font-bold text-foreground-primary mt-2">
                    {formatInr(product.priceInr)}
                  </p>
                  <p className="text-xs text-foreground-muted line-clamp-2 mt-1 flex-1">
                    {product.description}
                  </p>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {product.sizes.map((size) => (
                      <span key={size} className="px-1.5 py-0.5 rounded bg-surface-raised text-[10px] font-medium text-foreground-secondary">
                        {size}
                      </span>
                    ))}
                  </div>
                  <p className="text-[10px] text-foreground-muted mt-2 line-clamp-1">
                    Fit: {product.fitNote}
                  </p>
                  <div className="flex items-center gap-2 mt-3 pt-2 border-t border-border-subtle">
                    <button
                      type="button"
                      onClick={() => openProduct(product)}
                      aria-label={`Edit ${product.name}`}
                      className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                    >
                      <Pencil size={11} /> Edit
                    </button>
                    <button
                      onClick={() =>
                        setDeleteTarget({ kind: "product", id: product.id, label: product.name })
                      }
                      aria-label={`Delete ${product.name}`}
                      className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold text-danger-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                    >
                      <Trash2 size={11} /> Delete
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "services" && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-foreground-primary">
              Services
              <span className="ml-2 text-xs font-normal text-foreground-muted">
                Bulk, custom, styling and other offers.
              </span>
            </p>
            <Button size="sm" onClick={() => openService()}>
              <Plus size={14} /> Add service
            </Button>
          </div>

          {visibleServices.length === 0 ? (
            <Card className="p-6 text-center">
              <Layers size={24} className="mx-auto text-border-strong mb-2" />
              <p className="text-sm font-medium text-foreground-primary">
                {services.length === 0 ? "No services yet" : "No services match your search"}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-foreground-muted">
                Add a service to answer questions about it and to ask for the right
                details.
              </p>
              {services.length > 0 && query && (
                <Button size="sm" variant="secondary" className="mt-3" onClick={() => setQuery("")}>
                  Clear search
                </Button>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visibleServices.map((service) => (
                <Card key={service.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground-primary">{service.name}</p>
                    <Badge variant="success" className="text-[10px] shrink-0">
                      Service
                    </Badge>
                  </div>
                  <p className="text-xs text-foreground-secondary mt-1.5">{service.description}</p>
                  {service.requires.length > 0 && (
                    <div className="mt-2">
                      <p className="text-[10px] uppercase tracking-wider text-foreground-muted font-semibold">
                        Needed to proceed
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {service.requires.map((item) => (
                          <span key={item} className="px-1.5 py-0.5 rounded bg-success-soft text-[10px] text-success-text">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-3 pt-2 border-t border-border-subtle">
                    <button
                      type="button"
                      onClick={() => openService(service)}
                      aria-label={`Edit ${service.name}`}
                      className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                    >
                      <Pencil size={11} /> Edit
                    </button>
                    <button
                      onClick={() =>
                        setDeleteTarget({ kind: "service", id: service.id, label: service.name })
                      }
                      aria-label={`Delete ${service.name}`}
                      className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold text-danger-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                    >
                      <Trash2 size={11} /> Delete
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "policies" && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-foreground-primary">
              FAQs & policies
              <span className="ml-2 text-xs font-normal text-foreground-muted">
                Approved wording the draft engine may quote.
              </span>
            </p>
            <Button size="sm" onClick={() => openPolicy()}>
              <Plus size={14} /> Add FAQ / policy
            </Button>
          </div>

          {visiblePolicies.length === 0 ? (
            <Card className="p-6 text-center">
              <HelpCircle size={24} className="mx-auto text-border-strong mb-2" />
              <p className="text-sm font-medium text-foreground-primary">
                {policies.length === 0 ? "No policies yet" : "No policies match your search"}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-foreground-muted">
                Delivery, returns, payment, offers and approved FAQs all live here.
              </p>
              {policies.length > 0 && query && (
                <Button size="sm" variant="secondary" className="mt-3" onClick={() => setQuery("")}>
                  Clear search
                </Button>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visiblePolicies.map((policy) => (
                <Card key={policy.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground-primary">{policy.title}</p>
                      <p className="text-[11px] text-foreground-muted mt-0.5">{policy.summary}</p>
                    </div>
                    <Badge variant={policy.kind === "faq" ? "outline" : "default"} className="text-[10px] shrink-0">
                      {POLICY_KIND_LABELS[policy.kind]}
                    </Badge>
                  </div>
                  <div className="mt-2 space-y-1">
                    {(policy.kind === "faq" ? policy.details.slice(1) : policy.details)
                      .slice(0, 3)
                      .map((line, index) => (
                        <p key={`${policy.id}-${index}`} className="text-[11px] text-foreground-secondary flex gap-1.5">
                          <span className="text-border-strong">•</span>
                          {line}
                        </p>
                      ))}
                  </div>
                  <div className="flex items-center gap-2 mt-3 pt-2 border-t border-border-subtle">
                    <button
                      type="button"
                      onClick={() => openPolicy(policy)}
                      aria-label={`Edit ${policy.title}`}
                      className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                    >
                      <Pencil size={11} /> Edit
                    </button>
                    <button
                      onClick={() =>
                        setDeleteTarget({ kind: "policy", id: policy.id, label: policy.title })
                      }
                      aria-label={`Delete ${policy.title}`}
                      className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold text-danger-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                    >
                      <Trash2 size={11} /> Delete
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Business profile editor */}
      <Modal isOpen={editor === "business"} onClose={closeEditor} className="max-w-lg">
        <div className="p-6 max-h-[85vh] overflow-y-auto">
          <h3 className="text-lg font-bold text-foreground-primary font-display mb-1">
            Business profile
          </h3>
          <p className="text-[11px] text-foreground-muted mb-4">
            Owner, role and store hours stay managed from Profile.
          </p>
          <div className="space-y-3">
            <Field label="Business name">
              <input className={INPUT} value={businessForm.name} onChange={(e) => setBusinessForm({ ...businessForm, name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Handle">
                <input className={INPUT} value={businessForm.handle} onChange={(e) => setBusinessForm({ ...businessForm, handle: e.target.value })} />
              </Field>
              <Field label="Category">
                <input className={INPUT} value={businessForm.category} onChange={(e) => setBusinessForm({ ...businessForm, category: e.target.value })} />
              </Field>
            </div>
            <Field label="Tagline">
              <input className={INPUT} value={businessForm.tagline} onChange={(e) => setBusinessForm({ ...businessForm, tagline: e.target.value })} />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Store type">
                <input className={INPUT} value={businessForm.storeType} onChange={(e) => setBusinessForm({ ...businessForm, storeType: e.target.value })} />
              </Field>
              <Field label="City">
                <input className={INPUT} value={businessForm.city} onChange={(e) => setBusinessForm({ ...businessForm, city: e.target.value })} />
              </Field>
              <Field label="Region">
                <input className={INPUT} value={businessForm.region} onChange={(e) => setBusinessForm({ ...businessForm, region: e.target.value })} />
              </Field>
              <Field label="Open days">
                <input className={INPUT} value={businessForm.days} onChange={(e) => setBusinessForm({ ...businessForm, days: e.target.value })} />
              </Field>
              <Field label="Phone (masked)">
                <input className={INPUT} value={businessForm.phoneMasked} onChange={(e) => setBusinessForm({ ...businessForm, phoneMasked: e.target.value })} />
              </Field>
              <Field label="Email">
                <input className={INPUT} value={businessForm.email} onChange={(e) => setBusinessForm({ ...businessForm, email: e.target.value })} />
              </Field>
            </div>
            {formError && <p className="text-xs text-danger-text">{formError}</p>}
            <Button className="w-full" onClick={saveBusinessForm}>
              Save business profile
            </Button>
          </div>
        </div>
      </Modal>

      {/* Product editor */}
      <Modal isOpen={editor === "product"} onClose={closeEditor} className="max-w-lg">
        <div className="p-6 max-h-[85vh] overflow-y-auto">
          <h3 className="text-lg font-bold text-foreground-primary font-display mb-4">
            {editingId ? "Edit product" : "Add product"}
          </h3>
          <div className="space-y-3">
            <Field label="Product name">
              <input className={INPUT} value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} placeholder="e.g. Linen Shirt" />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="SKU">
                <input className={INPUT} value={productForm.sku} onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })} placeholder="Optional" />
              </Field>
              <Field label="Category">
                <input className={INPUT} value={productForm.category} onChange={(e) => setProductForm({ ...productForm, category: e.target.value })} placeholder="Dresses" />
              </Field>
              <Field label="Price (₹)">
                <input
                  className={INPUT}
                  inputMode="numeric"
                  value={Number.isFinite(productForm.priceInr) ? String(productForm.priceInr) : ""}
                  onChange={(e) => setProductForm({ ...productForm, priceInr: Number(e.target.value) })}
                />
              </Field>
              <Field label="Stock">
                <select
                  className={INPUT}
                  value={productForm.stock}
                  onChange={(e) => setProductForm({ ...productForm, stock: e.target.value as ProductStock })}
                >
                  {PRODUCT_STOCK_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Description">
              <textarea className={cn(INPUT, "resize-none")} rows={3} value={productForm.description} onChange={(e) => setProductForm({ ...productForm, description: e.target.value })} />
            </Field>
            <Field label="Sizes" hint="Comma-separated, e.g. XS, S, M, L or One size.">
              <input
                className={INPUT}
                value={productForm.sizes.join(", ")}
                onChange={(e) => setProductForm({ ...productForm, sizes: e.target.value.split(",") })}
              />
            </Field>
            <Field label="Fit note">
              <input className={INPUT} value={productForm.fitNote} onChange={(e) => setProductForm({ ...productForm, fitNote: e.target.value })} placeholder="Runs true to size…" />
            </Field>
            {formError && <p className="text-xs text-danger-text">{formError}</p>}
            <Button className="w-full" onClick={saveProductForm}>
              {editingId ? "Save product" : "Add product"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Service editor */}
      <Modal isOpen={editor === "service"} onClose={closeEditor} className="max-w-lg">
        <div className="p-6 max-h-[85vh] overflow-y-auto">
          <h3 className="text-lg font-bold text-foreground-primary font-display mb-4">
            {editingId ? "Edit service" : "Add service"}
          </h3>
          <div className="space-y-3">
            <Field label="Service name">
              <input className={INPUT} value={serviceForm.name} onChange={(e) => setServiceForm({ ...serviceForm, name: e.target.value })} placeholder="e.g. Gift wrapping" />
            </Field>
            <Field label="Description">
              <textarea className={cn(INPUT, "resize-none")} rows={4} value={serviceForm.description} onChange={(e) => setServiceForm({ ...serviceForm, description: e.target.value })} />
            </Field>
            <Field label="Details needed to proceed" hint="Comma-separated. The draft asks the customer for these.">
              <input
                className={INPUT}
                value={serviceForm.requires.join(", ")}
                onChange={(e) => setServiceForm({ ...serviceForm, requires: e.target.value.split(",") })}
              />
            </Field>
            {formError && <p className="text-xs text-danger-text">{formError}</p>}
            <Button className="w-full" onClick={saveServiceForm}>
              {editingId ? "Save service" : "Add service"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Policy / FAQ editor */}
      <Modal isOpen={editor === "policy"} onClose={closeEditor} className="max-w-lg">
        <div className="p-6 max-h-[85vh] overflow-y-auto">
          <h3 className="text-lg font-bold text-foreground-primary font-display mb-4">
            {editingId ? "Edit FAQ / policy" : "Add FAQ / policy"}
          </h3>
          <div className="space-y-3">
            <Field label="Type">
              <select
                className={INPUT}
                value={policyForm.kind}
                onChange={(e) => setPolicyForm({ ...policyForm, kind: e.target.value as PolicyKind })}
              >
                {POLICY_KIND_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </Field>
            <Field label={policyForm.kind === "faq" ? "Customer question" : "Policy title"}>
              <input className={INPUT} value={policyForm.title} onChange={(e) => setPolicyForm({ ...policyForm, title: e.target.value })} placeholder={policyForm.kind === "faq" ? "e.g. Do you offer gift wrapping?" : "e.g. Delivery"} />
            </Field>
            <Field label="Short summary" hint="Shown in the Knowledge Centre and as the source detail.">
              <input className={INPUT} value={policyForm.summary} onChange={(e) => setPolicyForm({ ...policyForm, summary: e.target.value })} />
            </Field>
            {policyForm.kind === "faq" ? (
              <Field label="Approved answer" hint="Quoted word-for-word when a customer asks a matching question.">
                <textarea className={cn(INPUT, "resize-none")} rows={4} value={policyDetails} onChange={(e) => setPolicyDetails(e.target.value)} />
              </Field>
            ) : (
              <Field label="Policy details" hint="One line per detail. These lines are quoted in replies.">
                <textarea className={cn(INPUT, "resize-none")} rows={5} value={policyDetails} onChange={(e) => setPolicyDetails(e.target.value)} />
              </Field>
            )}
            {formError && <p className="text-xs text-danger-text">{formError}</p>}
            <Button className="w-full" onClick={savePolicyForm}>
              {editingId ? "Save record" : "Add record"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete confirmation */}
      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} className="max-w-sm">
        <div className="p-6">
          <div className="w-11 h-11 rounded-xl bg-danger-soft flex items-center justify-center mb-3">
            <AlertTriangle size={20} className="text-danger-text" />
          </div>
          <h3 className="text-base font-bold text-foreground-primary mb-1">
            Remove this knowledge?
          </h3>
          <p className="text-xs text-foreground-muted mb-4">
            “{deleteTarget?.label}” will be removed for this business. Future drafts
            that needed it will escalate instead of inventing an answer.
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" className="flex-1" onClick={confirmDelete}>
              Remove
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
