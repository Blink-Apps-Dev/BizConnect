import type { FinancialReport } from "../finance/types";
import type { Conversation, Lead, WorkspaceState } from "../domain/types";
import { LEAD_STATUS_LABELS } from "../domain/types";
import { scopedActivity, scopedConversations, scopedLeads } from "./selectors";

export interface PulseFinanceSnapshot {
  businessId: string;
  report: FinancialReport;
  demonstration: boolean;
  businessName: string;
}

export interface PulseEvidence {
  id: string;
  label: string;
  detail: string;
}

export interface PulseAction {
  view: "inbox" | "leads" | "finance";
  label: string;
  targetId: string | null;
}

export interface PulsePriority {
  kind: "enquiries" | "leads" | "finance";
  title: string;
  summary: string;
  reason: string;
  evidence: string[];
  records: PulseEvidence[];
  action: PulseAction;
}

export type PulseFinanceAvailability =
  | {
      status: "ready";
      periodLabel: string;
      currency: string;
      recordCount: number;
      unusableCount: number;
    }
  | {
      status: "unavailable";
      reason: "not-loaded" | "different-business" | "demonstration" | "no-records";
    };

export interface BizConnectPulse {
  status: "ready" | "empty" | "unavailable";
  businessId: string | null;
  businessName: string | null;
  counts: {
    needsReply: number;
    followUpLeads: number;
  };
  finance: PulseFinanceAvailability;
  priorities: PulsePriority[];
}

export interface PulseInput {
  workspace: WorkspaceState | null;
  financeSnapshot: PulseFinanceSnapshot | null;
}

function excerpt(value: string, limit = 150): string {
  const text = value.trim().replace(/\s+/g, " ");
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function newestConversation(a: Conversation, b: Conversation): number {
  return b.lastMessageAt.localeCompare(a.lastMessageAt) || a.id.localeCompare(b.id);
}

function latestInbound(state: WorkspaceState, conversationId: string): string | null {
  return (
    state.messages
      .filter(
        (message) =>
          message.conversationId === conversationId && message.direction === "inbound"
      )
      .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))[0]?.body ?? null
  );
}

function enquiryPriority(state: WorkspaceState): PulsePriority | null {
  const conversations = scopedConversations(state)
    .filter((conversation) => conversation.needsReply)
    .sort(newestConversation);
  if (conversations.length === 0) return null;

  const first = conversations[0];
  const message = latestInbound(state, first.id);
  const records = conversations.slice(0, 3).map((conversation) => ({
    id: conversation.id,
    label: conversation.customer.name,
    detail: `${conversation.platform} · ${conversation.id}`,
  }));

  return {
    kind: "enquiries",
    title:
      conversations.length === 1
        ? "Respond to one enquiry"
        : `Respond to ${conversations.length} enquiries`,
    summary: message
      ? `Latest from ${first.customer.name}: “${excerpt(message)}”`
      : `${first.customer.name} has an enquiry marked as needing a reply.`,
    reason:
      "These conversations are explicitly marked Needs reply in this business's Inbox. No response deadline is inferred.",
    evidence: [
      `${conversations.length} conversation${conversations.length === 1 ? "" : "s"} marked Needs reply`,
      first.escalated
        ? `${first.customer.name}'s enquiry is escalated for owner approval`
        : `${first.customer.name}'s enquiry is the most recent by recorded message time`,
    ],
    records,
    action: {
      view: "inbox",
      label: "Open enquiry",
      targetId: first.id,
    },
  };
}

interface FollowUpCandidate {
  lead: Lead;
  at: string;
  id: string;
  detail: string;
  source: "note" | "activity";
}

function followUpCandidates(state: WorkspaceState): FollowUpCandidate[] {
  const events = scopedActivity(state).filter(
    (event) => event.type === "lead_note_added" || event.type === "lead_status_changed"
  );

  return scopedLeads(state)
    .filter((lead) => lead.status !== "WON" && lead.status !== "LOST")
    .flatMap((lead) => {
      const candidates: FollowUpCandidate[] = lead.notes
        .filter((note) => note.body.trim().length > 0)
        .map((note) => ({
          lead,
          at: note.at,
          id: note.id,
          detail: note.body,
          source: "note" as const,
        }));
      for (const event of events) {
        if (event.leadId !== lead.id || !event.detail?.trim()) continue;
        candidates.push({
          lead,
          at: event.at,
          id: event.id,
          detail: event.detail,
          source: "activity",
        });
      }
      if (candidates.length === 0) return [];
      candidates.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
      return [candidates[0]];
    })
    .sort(
      (a, b) => b.at.localeCompare(a.at) || a.lead.id.localeCompare(b.lead.id)
    );
}

function leadPriority(state: WorkspaceState): PulsePriority | null {
  const candidates = followUpCandidates(state);
  if (candidates.length === 0) return null;
  const first = candidates[0];

  return {
    kind: "leads",
    title:
      candidates.length === 1
        ? "Review one lead's follow-up context"
        : `Review ${candidates.length} leads with follow-up context`,
    summary: `${first.lead.customerName}: “${excerpt(first.detail)}”`,
    reason: `This lead is still ${LEAD_STATUS_LABELS[first.lead.status]} and has a saved ${
      first.source === "note" ? "note" : "status-history entry"
    }. Review whether another action is needed; no due date or urgency is inferred.`,
    evidence: [
      `${candidates.length} open lead${candidates.length === 1 ? "" : "s"} with a saved note or status-history entry`,
      `Most recent supporting entry: ${first.at}`,
    ],
    records: candidates.slice(0, 3).map((candidate) => ({
      id: candidate.lead.id,
      label: candidate.lead.customerName,
      detail: `${LEAD_STATUS_LABELS[candidate.lead.status]} · ${candidate.id}`,
    })),
    action: {
      view: "leads",
      label: "Review lead",
      targetId: first.lead.id,
    },
  };
}

function financeAvailability(
  workspace: WorkspaceState,
  snapshot: PulseFinanceSnapshot | null
): PulseFinanceAvailability {
  if (!snapshot) return { status: "unavailable", reason: "not-loaded" };
  if (snapshot.businessId !== workspace.business.id) {
    return { status: "unavailable", reason: "different-business" };
  }
  const report = snapshot.report;
  if (snapshot.demonstration || report.demonstration || report.source === "demo") {
    return { status: "unavailable", reason: "demonstration" };
  }
  if (
    report.source !== "stored" ||
    report.primary === null ||
    report.primary.recordCount === 0 ||
    report.recordCount === 0
  ) {
    return { status: "unavailable", reason: "no-records" };
  }
  return {
    status: "ready",
    periodLabel: report.period.label,
    currency: report.primary.currency,
    recordCount: report.recordCount,
    unusableCount: report.unusableCount,
  };
}

function selectFinanceInsight(report: FinancialReport) {
  const preferred = [
    "profit-review",
    "negative-profit",
    "expense-share-note",
    "concentration-review",
    "thin-data",
    "best-product",
  ];
  for (const id of preferred) {
    const insight = report.insights.find((entry) => entry.id === id);
    if (insight) return insight;
  }
  return report.insights.find((insight) => insight.id !== "no-comparison") ?? null;
}

function financePriority(
  workspace: WorkspaceState,
  snapshot: PulseFinanceSnapshot
): PulsePriority | null {
  const report = snapshot.report;
  const insight = selectFinanceInsight(report);
  if (!insight || !report.primary) return null;
  const otherCurrencies = report.currencies.filter(
    (currency) => currency !== report.primary?.currency
  );

  return {
    kind: "finance",
    title: "Review the selected finance insight",
    summary: insight.statement,
    reason: `Shown from ${workspace.business.name}'s selected/last-loaded stored report. It is a deterministic calculation, not AI, a forecast or a financial warning.`,
    evidence: [
      `${report.period.label} · primary group ${report.primary.currency}`,
      `${report.recordCount} usable record${report.recordCount === 1 ? "" : "s"} in the period`,
      ...insight.evidence,
      ...(otherCurrencies.length > 0
        ? [`Other currency groups (${otherCurrencies.join(", ")}) are kept separate and not added`]
        : []),
      ...(report.unusableCount > 0
        ? [`${report.unusableCount} additional record${report.unusableCount === 1 ? " was" : "s were"} excluded as unusable`]
        : []),
    ],
    records: [
      {
        id: `finance-${insight.id}`,
        label: insight.kind === "recommendation" ? "Recommendation" : "Observation",
        detail: `${report.period.label} · ${insight.id}`,
      },
    ],
    action: { view: "finance", label: "Open Finance", targetId: null },
  };
}

export function deriveBizConnectPulse(input: PulseInput): BizConnectPulse {
  const { workspace, financeSnapshot } = input;
  const counts = { needsReply: 0, followUpLeads: 0 };

  if (!workspace) {
    return {
      status: "unavailable",
      businessId: null,
      businessName: null,
      counts,
      finance: { status: "unavailable", reason: "not-loaded" },
      priorities: [],
    };
  }

  const finance = financeAvailability(workspace, financeSnapshot);
  const followUps = followUpCandidates(workspace);
  counts.needsReply = scopedConversations(workspace).filter(
    (conversation) => conversation.needsReply
  ).length;
  counts.followUpLeads = followUps.length;

  const priorities = [
    enquiryPriority(workspace),
    leadPriority(workspace),
    finance.status === "ready" && financeSnapshot
      ? financePriority(workspace, financeSnapshot)
      : null,
  ].filter((priority): priority is PulsePriority => priority !== null);

  return {
    status: priorities.length > 0 ? "ready" : "empty",
    businessId: workspace.business.id,
    businessName: workspace.business.name,
    counts,
    finance,
    priorities,
  };
}
