"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useApp } from "@/app/context/AppContext";
import {
  aiQuotaNotice,
  migrateTier,
  planFor,
  remainingAiRequests,
  type Plan,
  type Tier,
} from "@/lib/billing/plans";
import { createId, nowIso } from "@/lib/domain/ids";
import { dayKeyOf } from "@/lib/domain/format";
import { createSeedWorkspace } from "@/lib/domain/seed";
import type {
  BusinessProfile,
  Conversation,
  LeadStatus,
  WorkspaceState,
} from "@/lib/domain/types";
import { SIMULATED_LABEL, replyRecordedNote } from "@/lib/domain/types";
import { requestDraft } from "@/lib/ai/provider";
import { reduceWorkspace } from "@/lib/workspace/reducer";
import { loadWorkspace, saveWorkspace } from "@/lib/workspace/storage";
import { scenarioById } from "@/lib/workspace/scenarios";
import {
  activeLeadCount,
  aiDraftsUsedToday,
  hasIdenticalReply,
  hasRecordedReply,
  leadInScope,
  resolveEnquiryTarget,
} from "@/lib/workspace/selectors";
import {
  buildBusinessKnowledge,
  buildPolicy,
  buildProduct,
  buildService,
  policyInScope,
  productInScope,
  scopedPolicies,
  scopedProducts,
  scopedServices,
  serviceInScope,
  type BusinessKnowledgeDraft,
  type PolicyDraft,
  type ProductDraft,
  type ServiceDraft,
} from "@/lib/workspace/knowledge";
import {
  unreadNotificationCount,
  workspaceNotifications,
  type WorkspaceNotification,
} from "@/lib/workspace/notifications";

export interface ActionResult {
  ok: boolean;
  reason?: string;
}

interface WorkspaceApi {
  state: WorkspaceState;
  hydrated: boolean;
  plan: Plan;
  tier: Tier;
  aiDraftsUsedToday: number;
  aiDraftsRemaining: number;
  activeLeads: number;
  leadsRemaining: number;
  analysingConversationId: string | null;
  notice: string | null;
  focusConversationId: string | null;
  focusLeadId: string | null;
  focusCustomerId: string | null;
  notifications: WorkspaceNotification[];
  unreadNotifications: number;
  selectConversation: (id: string | null) => void;
  selectLead: (id: string | null) => void;
  selectCustomer: (id: string | null) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  dismissNotice: () => void;
  introduceEnquiry: (scenarioId: string) => Promise<ActionResult>;
  generateDraft: (conversationId: string) => Promise<ActionResult>;
  /** Consumes one shared AI request for the AI Hub assistant. */
  consumeAiCredit: () => ActionResult;
  editDraft: (draftId: string, body: string) => void;
  approveDraft: (draftId: string) => void;
  escalateDraft: (draftId: string, reason: string) => void;
  rejectDraft: (draftId: string) => void;
  sendManualReply: (conversationId: string, body: string) => void;
  setLeadStatus: (leadId: string, status: LeadStatus) => void;
  addLeadNote: (leadId: string, body: string) => void;
  saveProduct: (draft: ProductDraft) => ActionResult;
  deleteProduct: (productId: string) => ActionResult;
  saveService: (draft: ServiceDraft) => ActionResult;
  deleteService: (serviceId: string) => ActionResult;
  savePolicy: (draft: PolicyDraft) => ActionResult;
  deletePolicy: (policyId: string) => ActionResult;
  saveBusinessKnowledge: (draft: BusinessKnowledgeDraft) => ActionResult;
  resetWorkspace: () => void;
}

const WorkspaceContext = createContext<WorkspaceApi | null>(null);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const {
    tier: appTier,
    currentPersona,
    activeRole,
    answers,
    storeHours,
  } = useApp();

  // The Community app still stores the legacy "plus" tier; the workspace
  // plans use the canonical ladder, so the selection is mapped forward
  // instead of silently falling back to the free plan.
  const tier = migrateTier(appTier);

  const [state, setState] = useState<WorkspaceState>(() => createSeedWorkspace());
  const [hydrated, setHydrated] = useState(false);
  const [focusConversationId, setFocusConversationId] = useState<string | null>(null);
  const [focusLeadId, setFocusLeadId] = useState<string | null>(null);
  const [focusCustomerId, setFocusCustomerId] = useState<string | null>(null);
  const [analysingConversationId, setAnalysingConversationId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;

  /* ---------------------------------------------------------------- */
  /* Hydration + persistence                                          */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    const stored = loadWorkspace();
    if (stored) setState(stored);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveWorkspace(state);
  }, [state, hydrated]);

  /* ---------------------------------------------------------------- */
  /* Onboarding → business profile                                    */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (!hydrated) return;
    const patch: Partial<BusinessProfile> = {
      ownerName: currentPersona.name,
      ownerRole: activeRole,
      hours: { open: storeHours.open, close: storeHours.close },
    };
    if (answers.storeType) patch.storeType = answers.storeType;

    setState((prev) =>
      reduceWorkspace(
        prev,
        { type: "profile_synced", patch, at: nowIso() },
        { id: createId }
      )
    );
  }, [
    hydrated,
    currentPersona.name,
    activeRole,
    answers.storeType,
    storeHours.open,
    storeHours.close,
  ]);

  /* ---------------------------------------------------------------- */
  /* Derived entitlements (enforced, not just displayed)              */
  /* ---------------------------------------------------------------- */

  const plan = planFor(tier);
  const todayKey = dayKeyOf();
  const usedToday = aiDraftsUsedToday(state, todayKey);
  const aiDraftsRemaining = remainingAiRequests(tier, usedToday);
  const activeLeads = activeLeadCount(state);
  const leadsRemaining = Math.max(0, plan.limits.activeLeads - activeLeads);
  const notifications = useMemo(() => workspaceNotifications(state), [state]);
  const unreadNotifications = useMemo(() => unreadNotificationCount(state), [state]);

  const dispatch = useCallback((action: Parameters<typeof reduceWorkspace>[1]) => {
    setState((prev) => reduceWorkspace(prev, action, { id: createId }));
  }, []);

  const selectConversation = useCallback(
    (id: string | null) => {
      setFocusConversationId(id);
      if (id) dispatch({ type: "conversation_opened", conversationId: id });
    },
    [dispatch]
  );

  const selectLead = useCallback((id: string | null) => {
    setFocusLeadId(id);
  }, []);

  const selectCustomer = useCallback((id: string | null) => {
    setFocusCustomerId(id);
  }, []);

  const markNotificationRead = useCallback(
    (id: string) => {
      dispatch({ type: "notification_read", notificationId: id, at: nowIso() });
    },
    [dispatch]
  );

  const markAllNotificationsRead = useCallback(() => {
    dispatch({ type: "notifications_read_all", at: nowIso() });
  }, [dispatch]);

  const blockForQuota = useCallback(
    (detail: string, conversationId?: string) => {
      setNotice(detail);
      dispatch({
        type: "quota_blocked",
        conversationId: conversationId ?? null,
        detail,
        at: nowIso(),
      });
    },
    [dispatch]
  );

  const remainingDrafts = useCallback(() => {
    const snapshot = stateRef.current;
    const currentPlan = planFor(tier);
    const today = dayKeyOf();
    const used = aiDraftsUsedToday(snapshot, today);
    return remainingAiRequests(tier, used);
  }, [tier]);

  /* ---------------------------------------------------------------- */
  /* Actions                                                          */
  /* ---------------------------------------------------------------- */

  const introduceEnquiry = useCallback(
    async (scenarioId: string): Promise<ActionResult> => {
      const scenario = scenarioById(scenarioId);
      if (!scenario) return { ok: false, reason: "not_found" };

      const snapshot = stateRef.current;
      const currentPlan = planFor(tier);

      const threads = snapshot.conversations.filter(
        (conversation) => conversation.businessId === snapshot.business.id
      ).length;
      if (threads >= currentPlan.limits.conversations) {
        blockForQuota(
          `Your ${currentPlan.name} plan holds up to ${currentPlan.limits.conversations} conversations.`
        );
        return { ok: false, reason: "conversations" };
      }

      // A known customer continues the open thread instead of opening a
      // duplicate conversation, so the conversation id is decided before the
      // dispatch and the panel follows the right thread.
      const target = resolveEnquiryTarget(snapshot, scenario.customer);
      const conversationId = target.conversation?.id ?? createId("conv");
      const at = nowIso();
      dispatch({ type: "enquiry_received", scenario, conversationId, at });
      setFocusConversationId(conversationId);

      if (target.conversation) {
        setNotice(
          `${scenario.customer.name} is already known to this workspace — the enquiry was added to the existing thread instead of creating a duplicate conversation.`
        );
      }

      if (remainingDrafts() <= 0) {
        blockForQuota(aiQuotaNotice(tier), conversationId);
        return { ok: false, reason: "ai_quota" };
      }

      const conversation: Conversation = target.conversation ?? {
        id: conversationId,
        businessId: snapshot.business.id,
        customer: target.customer,
        platform: scenario.platform,
        label: SIMULATED_LABEL,
        status: "open",
        needsReply: true,
        escalated: false,
        escalationReason: null,
        unread: 1,
        interestedProductId: null,
        attribution: scenario.attribution ?? null,
        leadId: null,
        lastMessageAt: at,
        createdAt: at,
      };

      setAnalysingConversationId(conversationId);
      await sleep(700);

      try {
        const output = await requestDraft({
          message: scenario.message,
          business: snapshot.business,
          profile: snapshot.profile,
          // The engine only sees this business's knowledge, never another
          // tenant's records that may still exist in storage.
          products: scopedProducts(snapshot),
          policies: scopedPolicies(snapshot),
          services: scopedServices(snapshot),
          conversation,
        });
        dispatch({
          type: "draft_generated",
          conversationId,
          output,
          at: nowIso(),
        });
        return { ok: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Unknown engine error";
        dispatch({ type: "draft_failed", conversationId, reason, at: nowIso() });
        return { ok: false, reason: "engine_error" };
      } finally {
        setAnalysingConversationId(null);
      }
    },
    [blockForQuota, dispatch, remainingDrafts, tier]
  );

  const generateDraft = useCallback(
    async (conversationId: string): Promise<ActionResult> => {
      const snapshot = stateRef.current;
      const conversation = snapshot.conversations.find((c) => c.id === conversationId);
      if (!conversation) return { ok: false, reason: "not_found" };

      // Regenerating a draft for an enquiry that already has a recorded reply
      // only burns quota — a new message has to arrive first.
      if (hasRecordedReply(snapshot, conversationId)) {
        setNotice(
          `A reply for this enquiry is already recorded in BizConnect. Wait for a new message before generating another draft.`
        );
        return { ok: false, reason: "already_replied" };
      }

      const currentPlan = planFor(tier);
      if (remainingDrafts() <= 0) {
        blockForQuota(aiQuotaNotice(tier), conversationId);
        return { ok: false, reason: "ai_quota" };
      }

      const inbound = snapshot.messages
        .filter(
          (message) =>
            message.conversationId === conversationId && message.direction === "inbound"
        )
        .sort((a, b) => a.at.localeCompare(b.at));
      const message = inbound[inbound.length - 1]?.body ?? "";

      setAnalysingConversationId(conversationId);
      await sleep(650);

      try {
        const output = await requestDraft({
          message,
          business: snapshot.business,
          profile: snapshot.profile,
          products: scopedProducts(snapshot),
          policies: scopedPolicies(snapshot),
          services: scopedServices(snapshot),
          conversation,
        });
        dispatch({ type: "draft_generated", conversationId, output, at: nowIso() });
        return { ok: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Unknown engine error";
        dispatch({ type: "draft_failed", conversationId, reason, at: nowIso() });
        return { ok: false, reason: "engine_error" };
      } finally {
        setAnalysingConversationId(null);
      }
    },
    [blockForQuota, dispatch, remainingDrafts, tier]
  );

  const consumeAiCredit = useCallback((): ActionResult => {
    if (remainingDrafts() <= 0) {
      blockForQuota(aiQuotaNotice(tier));
      return { ok: false, reason: "ai_quota" };
    }
    dispatch({ type: "ai_usage_recorded", at: nowIso() });
    return { ok: true };
  }, [blockForQuota, dispatch, remainingDrafts, tier]);

  const editDraft = useCallback(
    (draftId: string, body: string) => {
      dispatch({ type: "draft_edited", draftId, body, at: nowIso() });
    },
    [dispatch]
  );

  const approveDraft = useCallback(
    (draftId: string) => {
      const currentPlan = planFor(tier);
      const snapshot = stateRef.current;
      const draft = snapshot.drafts.find((d) => d.id === draftId);

      if (!draft) return;

      if (snapshot.approvals.some((approval) => approval.draftId === draftId)) {
        setNotice("This draft was already approved — nothing was recorded twice.");
        return;
      }

      if (draft.status === "sent") {
        setNotice("This reply is already recorded in BizConnect — nothing was recorded twice.");
        return;
      }

      const conversation = snapshot.conversations.find(
        (c) => c.id === draft.conversationId
      );

      if (conversation && hasRecordedReply(snapshot, conversation.id)) {
        setNotice(
          `A reply for this enquiry is already recorded. ${replyRecordedNote(
            conversation.platform
          )} Wait for a new message before recording another reply.`
        );
        return;
      }

      dispatch({
        type: "draft_approved",
        draftId,
        approvedBy: snapshot.profile.ownerName,
        at: nowIso(),
        leadLimit: currentPlan.limits.activeLeads,
      });
    },
    [dispatch, tier]
  );

  const escalateDraft = useCallback(
    (draftId: string, reason: string) => {
      dispatch({
        type: "draft_escalated",
        draftId,
        reason: reason.trim() || "Needs the owner's confirmation",
        at: nowIso(),
      });
    },
    [dispatch]
  );

  const rejectDraft = useCallback(
    (draftId: string) => {
      dispatch({ type: "draft_rejected", draftId, at: nowIso() });
    },
    [dispatch]
  );

  const sendManualReply = useCallback(
    (conversationId: string, body: string) => {
      const currentPlan = planFor(tier);
      const snapshot = stateRef.current;
      const trimmed = body.trim();

      if (!trimmed) return;

      if (hasIdenticalReply(snapshot, conversationId, trimmed)) {
        setNotice(
          "That reply is identical to the reply already recorded in BizConnect — nothing was recorded twice."
        );
        return;
      }

      dispatch({
        type: "manual_reply",
        conversationId,
        body: trimmed,
        at: nowIso(),
        leadLimit: currentPlan.limits.activeLeads,
      });
    },
    [dispatch, tier]
  );

  const setLeadStatus = useCallback(
    (leadId: string, status: LeadStatus) => {
      // The reducer also refuses a foreign business; the notice keeps the
      // reason visible instead of a silent no-op.
      if (!leadInScope(stateRef.current, leadId)) {
        setNotice("That lead does not belong to this business.");
        return;
      }
      dispatch({ type: "lead_status", leadId, status, at: nowIso() });
    },
    [dispatch]
  );

  const addLeadNote = useCallback(
    (leadId: string, body: string) => {
      const snapshot = stateRef.current;
      if (!leadInScope(snapshot, leadId)) {
        setNotice("That lead does not belong to this business.");
        return;
      }
      dispatch({
        type: "lead_note",
        leadId,
        body,
        author: snapshot.profile.ownerName,
        at: nowIso(),
      });
    },
    [dispatch]
  );

  const saveProduct = useCallback(
    (draft: ProductDraft): ActionResult => {
      const snapshot = stateRef.current;
      const existing = draft.id ? productInScope(snapshot, draft.id) : null;
      if (draft.id && !existing) {
        setNotice("That product does not belong to this business.");
        return { ok: false, reason: "not_found" };
      }

      const result = buildProduct(draft, {
        id: createId("prod"),
        businessId: snapshot.business.id,
        at: nowIso(),
        existing: existing ?? undefined,
      });
      if (!result.ok) {
        setNotice(result.error);
        return { ok: false, reason: result.error };
      }

      dispatch({ type: "product_saved", product: result.value, at: nowIso() });
      return { ok: true };
    },
    [dispatch]
  );

  const deleteProduct = useCallback(
    (productId: string): ActionResult => {
      if (!productInScope(stateRef.current, productId)) {
        setNotice("That product does not belong to this business.");
        return { ok: false, reason: "not_found" };
      }
      dispatch({ type: "product_deleted", productId, at: nowIso() });
      return { ok: true };
    },
    [dispatch]
  );

  const saveService = useCallback(
    (draft: ServiceDraft): ActionResult => {
      const snapshot = stateRef.current;
      const existing = draft.id ? serviceInScope(snapshot, draft.id) : null;
      if (draft.id && !existing) {
        setNotice("That service does not belong to this business.");
        return { ok: false, reason: "not_found" };
      }

      const result = buildService(draft, {
        id: createId("svc"),
        businessId: snapshot.business.id,
        at: nowIso(),
        existing: existing ?? undefined,
      });
      if (!result.ok) {
        setNotice(result.error);
        return { ok: false, reason: result.error };
      }

      dispatch({ type: "service_saved", service: result.value, at: nowIso() });
      return { ok: true };
    },
    [dispatch]
  );

  const deleteService = useCallback(
    (serviceId: string): ActionResult => {
      if (!serviceInScope(stateRef.current, serviceId)) {
        setNotice("That service does not belong to this business.");
        return { ok: false, reason: "not_found" };
      }
      dispatch({ type: "service_deleted", serviceId, at: nowIso() });
      return { ok: true };
    },
    [dispatch]
  );

  const savePolicy = useCallback(
    (draft: PolicyDraft): ActionResult => {
      const snapshot = stateRef.current;
      const existing = draft.id ? policyInScope(snapshot, draft.id) : null;
      if (draft.id && !existing) {
        setNotice("That policy does not belong to this business.");
        return { ok: false, reason: "not_found" };
      }

      const result = buildPolicy(draft, {
        id: createId("pol"),
        businessId: snapshot.business.id,
        at: nowIso(),
        existing: existing ?? undefined,
      });
      if (!result.ok) {
        setNotice(result.error);
        return { ok: false, reason: result.error };
      }

      dispatch({ type: "policy_saved", policy: result.value, at: nowIso() });
      return { ok: true };
    },
    [dispatch]
  );

  const deletePolicy = useCallback(
    (policyId: string): ActionResult => {
      if (!policyInScope(stateRef.current, policyId)) {
        setNotice("That policy does not belong to this business.");
        return { ok: false, reason: "not_found" };
      }
      dispatch({ type: "policy_deleted", policyId, at: nowIso() });
      return { ok: true };
    },
    [dispatch]
  );

  const saveBusinessKnowledge = useCallback(
    (draft: BusinessKnowledgeDraft): ActionResult => {
      const snapshot = stateRef.current;
      const result = buildBusinessKnowledge(
        draft,
        { business: snapshot.business, profile: snapshot.profile },
        nowIso()
      );
      if (!result.ok) {
        setNotice(result.error);
        return { ok: false, reason: result.error };
      }

      dispatch({
        type: "business_profile_saved",
        business: result.value.business,
        profile: result.value.profile,
        at: nowIso(),
      });
      return { ok: true };
    },
    [dispatch]
  );

  const resetWorkspace = useCallback(() => {
    dispatch({ type: "workspace_reset", state: createSeedWorkspace() });
    setFocusConversationId(null);
    setFocusLeadId(null);
    setFocusCustomerId(null);
    setNotice(null);
  }, [dispatch]);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const value = useMemo<WorkspaceApi>(
    () => ({
      state,
      hydrated,
      plan,
      tier,
      aiDraftsUsedToday: usedToday,
      aiDraftsRemaining,
      activeLeads,
      leadsRemaining,
      analysingConversationId,
      notice,
      focusConversationId,
      focusLeadId,
      focusCustomerId,
      notifications,
      unreadNotifications,
      selectConversation,
      selectLead,
      selectCustomer,
      markNotificationRead,
      markAllNotificationsRead,
      dismissNotice,
      introduceEnquiry,
      generateDraft,
      consumeAiCredit,
      editDraft,
      approveDraft,
      escalateDraft,
      rejectDraft,
      sendManualReply,
      setLeadStatus,
      addLeadNote,
      saveProduct,
      deleteProduct,
      saveService,
      deleteService,
      savePolicy,
      deletePolicy,
      saveBusinessKnowledge,
      resetWorkspace,
    }),
    [
      state,
      plan,
      tier,
      usedToday,
      aiDraftsRemaining,
      activeLeads,
      leadsRemaining,
      analysingConversationId,
      notice,
      focusConversationId,
      focusLeadId,
      focusCustomerId,
      notifications,
      unreadNotifications,
      selectConversation,
      selectLead,
      selectCustomer,
      markNotificationRead,
      markAllNotificationsRead,
      dismissNotice,
      introduceEnquiry,
      generateDraft,
      consumeAiCredit,
      editDraft,
      approveDraft,
      escalateDraft,
      rejectDraft,
      sendManualReply,
      setLeadStatus,
      addLeadNote,
      saveProduct,
      deleteProduct,
      saveService,
      deleteService,
      savePolicy,
      deletePolicy,
      saveBusinessKnowledge,
      resetWorkspace,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceApi {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error("useWorkspace must be used within WorkspaceProvider");
  }
  return context;
}
