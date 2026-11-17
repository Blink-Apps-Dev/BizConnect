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
  "w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20";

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
      <span className="text-xs font-semibold text-slate-600">{label}</span>
      {children}
      {hint && <span className="block text-[10px] text-slate-400 mt-1">{hint}</span>}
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
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#10B981] to-[#4F46E5] flex items-center justify-center shrink-0">
              <BookOpen size={18} className="text-white" />
            </div>
            <h1 className="font-['Plus_Jakarta_Sans',sans-serif] text-2xl font-bold text-[#0F172A]">
              Knowledge Centre
            </h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            The single source of truth for every AI reply draft.
          </p>
        </div>
        <WorkspaceTabs />
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2.5">
        <Sparkles size={14} className="mt-0.5 text-[#047857] shrink-0" />
        <p className="text-xs text-[#065F46]">{DRAFT_ENGINE_NOTE}</p>
      </div>

      {notice && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
          <p className="text-xs text-amber-800">{notice}</p>
          <button
            onClick={dismissNotice}
            className="text-[11px] font-semibold text-amber-700 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {[
          { label: "Products", value: counts.products, icon: Package, tone: "bg-[#EEF2FF] text-[#4F46E5]" },
          { label: "Services", value: counts.services, icon: Layers, tone: "bg-[#ECFDF5] text-[#047857]" },
          { label: "Policies", value: counts.policies, icon: BookOpen, tone: "bg-[#FEF3C7] text-[#B45309]" },
          { label: "FAQs", value: counts.faqs, icon: HelpCircle, tone: "bg-[#F5F3FF] text-[#6D28D9]" },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label} className="p-3.5">
              <div className="flex items-center gap-2.5">
                <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0", stat.tone)}>
                  <Icon size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-lg font-bold text-[#0F172A] leading-tight">{stat.value}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    {stat.label}
                  </p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="flex gap-1 overflow-x-auto pb-1 flex-1 min-w-0">
          {KNOWLEDGE_TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors",
                  active
                    ? "bg-[#4F46E5] text-white"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                )}
              >
                {item.label}
                {countsForTab[item.id] > 0 && (
                  <span className={cn("ml-1.5", active ? "text-white/75" : "text-slate-400")}>
                    {countsForTab[item.id]}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="relative sm:w-64 shrink-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search this knowledge…"
            aria-label="Search knowledge"
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
          />
        </div>
      </div>

      {tab === "business" && (
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar
                name={state.business.name}
                src={null}
                size="md"
              />
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-[#0F172A] truncate">
                  {state.business.name}
                </h2>
                <p className="text-xs text-slate-500">
                  {state.business.handle} · {state.business.category} · {state.business.city}
                </p>
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={openBusiness}>
              <Pencil size={13} /> Edit profile
            </Button>
          </div>

          <p className="text-sm text-slate-600 mb-4">{state.profile.tagline}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {[
              { label: "Store type", value: state.profile.storeType },
              { label: "Phone", value: state.profile.phoneMasked },
              { label: "Email", value: state.profile.email },
              { label: "Region", value: `${state.profile.city}, ${state.profile.region}` },
              { label: "Open days", value: state.profile.days },
              { label: "Store hours", value: formatTimeRange(state.profile.hours.open, state.profile.hours.close) },
            ].map((row) => (
              <div key={row.label} className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-100 min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  {row.label}
                </p>
                <p className="text-sm text-[#0F172A] mt-0.5 break-words">{row.value || "Not set"}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-start gap-2 p-3 rounded-xl bg-[#FFFBEB] border border-amber-100">
            <Building2 size={14} className="mt-0.5 text-amber-600 shrink-0" />
            <p className="text-[11px] text-amber-800">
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
            <p className="text-sm font-semibold text-[#0F172A]">
              Product catalogue
              <span className="ml-2 text-xs font-normal text-slate-500">
                Prices, sizes and stock come from here.
              </span>
            </p>
            <Button size="sm" onClick={() => openProduct()}>
              <Plus size={14} /> Add product
            </Button>
          </div>

          {visibleProducts.length === 0 ? (
            <Card className="p-8 text-center">
              <Package size={24} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-medium text-[#0F172A]">
                {products.length === 0 ? "No products yet" : "No products match your search"}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {products.length === 0
                  ? "Add a product so price, size and stock questions can be answered."
                  : "Try a different name, category or SKU."}
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleProducts.map((product) => (
                <Card key={product.id} className="p-4 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F172A] truncate">
                        {product.name}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {product.sku} · {product.category}
                      </p>
                    </div>
                    <Badge variant={stockVariant(product.stock)} className="shrink-0 text-[10px]">
                      {PRODUCT_STOCK_OPTIONS.find((s) => s.value === product.stock)?.label}
                    </Badge>
                  </div>
                  <p className="text-lg font-bold text-[#0F172A] mt-2">
                    {formatInr(product.priceInr)}
                  </p>
                  <p className="text-xs text-slate-500 line-clamp-2 mt-1 flex-1">
                    {product.description}
                  </p>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {product.sizes.map((size) => (
                      <span key={size} className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-medium text-slate-600">
                        {size}
                      </span>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-2 line-clamp-1">
                    Fit: {product.fitNote}
                  </p>
                  <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => openProduct(product)}
                      aria-label={`Edit ${product.name}`}
                      className="flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline"
                    >
                      <Pencil size={11} /> Edit
                    </button>
                    <button
                      onClick={() =>
                        setDeleteTarget({ kind: "product", id: product.id, label: product.name })
                      }
                      aria-label={`Delete ${product.name}`}
                      className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline ml-auto"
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
            <p className="text-sm font-semibold text-[#0F172A]">
              Services
              <span className="ml-2 text-xs font-normal text-slate-500">
                Bulk, custom, styling and other offers.
              </span>
            </p>
            <Button size="sm" onClick={() => openService()}>
              <Plus size={14} /> Add service
            </Button>
          </div>

          {visibleServices.length === 0 ? (
            <Card className="p-8 text-center">
              <Layers size={24} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-medium text-[#0F172A]">
                {services.length === 0 ? "No services yet" : "No services match your search"}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Add a service to answer questions about it and to ask for the right
                details.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visibleServices.map((service) => (
                <Card key={service.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-[#0F172A]">{service.name}</p>
                    <Badge variant="success" className="text-[10px] shrink-0">
                      Service
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5">{service.description}</p>
                  {service.requires.length > 0 && (
                    <div className="mt-2">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                        Needed to proceed
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {service.requires.map((item) => (
                          <span key={item} className="px-1.5 py-0.5 rounded bg-[#ECFDF5] text-[10px] text-[#047857]">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => openService(service)}
                      aria-label={`Edit ${service.name}`}
                      className="flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline"
                    >
                      <Pencil size={11} /> Edit
                    </button>
                    <button
                      onClick={() =>
                        setDeleteTarget({ kind: "service", id: service.id, label: service.name })
                      }
                      aria-label={`Delete ${service.name}`}
                      className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline ml-auto"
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
            <p className="text-sm font-semibold text-[#0F172A]">
              FAQs & policies
              <span className="ml-2 text-xs font-normal text-slate-500">
                Approved wording the draft engine may quote.
              </span>
            </p>
            <Button size="sm" onClick={() => openPolicy()}>
              <Plus size={14} /> Add FAQ / policy
            </Button>
          </div>

          {visiblePolicies.length === 0 ? (
            <Card className="p-8 text-center">
              <HelpCircle size={24} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-medium text-[#0F172A]">
                {policies.length === 0 ? "No policies yet" : "No policies match your search"}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Delivery, returns, payment, offers and approved FAQs all live here.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visiblePolicies.map((policy) => (
                <Card key={policy.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F172A]">{policy.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{policy.summary}</p>
                    </div>
                    <Badge variant={policy.kind === "faq" ? "outline" : "default"} className="text-[10px] shrink-0">
                      {POLICY_KIND_LABELS[policy.kind]}
                    </Badge>
                  </div>
                  <div className="mt-2 space-y-1">
                    {(policy.kind === "faq" ? policy.details.slice(1) : policy.details)
                      .slice(0, 3)
                      .map((line, index) => (
                        <p key={`${policy.id}-${index}`} className="text-[11px] text-slate-600 flex gap-1.5">
                          <span className="text-slate-300">•</span>
                          {line}
                        </p>
                      ))}
                  </div>
                  <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => openPolicy(policy)}
                      aria-label={`Edit ${policy.title}`}
                      className="flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline"
                    >
                      <Pencil size={11} /> Edit
                    </button>
                    <button
                      onClick={() =>
                        setDeleteTarget({ kind: "policy", id: policy.id, label: policy.title })
                      }
                      aria-label={`Delete ${policy.title}`}
                      className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline ml-auto"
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
          <h3 className="text-lg font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif] mb-1">
            Business profile
          </h3>
          <p className="text-[11px] text-slate-500 mb-4">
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
            {formError && <p className="text-xs text-rose-600">{formError}</p>}
            <Button className="w-full" onClick={saveBusinessForm}>
              Save business profile
            </Button>
          </div>
        </div>
      </Modal>

      {/* Product editor */}
      <Modal isOpen={editor === "product"} onClose={closeEditor} className="max-w-lg">
        <div className="p-6 max-h-[85vh] overflow-y-auto">
          <h3 className="text-lg font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif] mb-4">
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
            {formError && <p className="text-xs text-rose-600">{formError}</p>}
            <Button className="w-full" onClick={saveProductForm}>
              {editingId ? "Save product" : "Add product"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Service editor */}
      <Modal isOpen={editor === "service"} onClose={closeEditor} className="max-w-lg">
        <div className="p-6 max-h-[85vh] overflow-y-auto">
          <h3 className="text-lg font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif] mb-4">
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
            {formError && <p className="text-xs text-rose-600">{formError}</p>}
            <Button className="w-full" onClick={saveServiceForm}>
              {editingId ? "Save service" : "Add service"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Policy / FAQ editor */}
      <Modal isOpen={editor === "policy"} onClose={closeEditor} className="max-w-lg">
        <div className="p-6 max-h-[85vh] overflow-y-auto">
          <h3 className="text-lg font-bold text-[#0F172A] font-['Plus_Jakarta_Sans',sans-serif] mb-4">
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
            {formError && <p className="text-xs text-rose-600">{formError}</p>}
            <Button className="w-full" onClick={savePolicyForm}>
              {editingId ? "Save record" : "Add record"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete confirmation */}
      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} className="max-w-sm">
        <div className="p-6">
          <div className="w-11 h-11 rounded-xl bg-[#FEF2F2] flex items-center justify-center mb-3">
            <AlertTriangle size={20} className="text-[#DC2626]" />
          </div>
          <h3 className="text-base font-bold text-[#0F172A] mb-1">
            Remove this knowledge?
          </h3>
          <p className="text-xs text-slate-500 mb-4">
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
