import type {
  AppendMilestonePayload,
  GrievanceCase,
  GrievanceOutcomeType,
  TimelineEvent,
  TimelineMilestoneType,
} from "../api/client.ts";

export interface SubmissionChannelOption {
  id: string;
  label: string;
  subtitle: string;
  verifiedRoute: boolean;
  externalUrl: string | null;
}

export const WORKER_PLATFORM_SUPPORT_CHANNEL_ID = "worker_verified_platform_support";
export const WORKER_OTHER_CHANNEL_ID = "worker_other_external_channel";

const PLATFORM_DISPLAY_NAMES: Record<string, string> = {
  swiggy: "Swiggy",
  zomato: "Zomato",
  rapido: "Rapido",
  uber: "Uber",
  other: "Platform",
};

export function formatPlatformDisplayName(platform: string | null | undefined): string {
  const key = (platform ?? "other").toLowerCase();
  return PLATFORM_DISPLAY_NAMES[key] ?? `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

export function getSubmissionChannelOptions(selectedCase: GrievanceCase): SubmissionChannelOption[] {
  const platformName = formatPlatformDisplayName(selectedCase.platform);
  const options: SubmissionChannelOption[] = [];

  for (const ch of selectedCase.routing.platform_channels) {
    options.push({
      id: ch.id,
      label: ch.channel_name,
      subtitle: `${ch.tier.replace(/_/g, " ")} · Verified route`,
      verifiedRoute: ch.verification_status === "verified",
      externalUrl: ch.source_url,
    });
  }

  if (selectedCase.routing.platform_channels.length === 0) {
    options.push({
      id: WORKER_PLATFORM_SUPPORT_CHANNEL_ID,
      label: `${platformName} Official In-App Support / Partner Help`,
      subtitle: "Verified by you inside your partner app (no external URL guaranteed)",
      verifiedRoute: false,
      externalUrl: null,
    });
  }

  for (const ch of selectedCase.routing.statutory_channels) {
    options.push({
      id: ch.id,
      label: ch.channel_name,
      subtitle: "Official Government Statutory Portal",
      verifiedRoute: ch.verification_status === "verified",
      externalUrl: ch.source_url,
    });
  }

  options.push({
    id: WORKER_OTHER_CHANNEL_ID,
    label: "Other external channel (Union / Legal aid / Ombudsman)",
    subtitle: "Any other external help desk or formal notice",
    verifiedRoute: false,
    externalUrl: null,
  });

  return options;
}

export function resolveChannelLabel(
  channelId: string | null | undefined,
  selectedCase: GrievanceCase,
  snapshotPayload?: Record<string, unknown> | null
): string | null {
  const snapLabel = snapshotPayload?.channel_label;
  if (typeof snapLabel === "string" && snapLabel.trim()) {
    return snapLabel.trim();
  }
  if (!channelId) return null;

  const matched = getSubmissionChannelOptions(selectedCase).find((opt) => opt.id === channelId);
  if (matched) return matched.label;
  if (channelId === "india_samadhan_labour_portal") {
    return "SAMADHAN Portal (Ministry of Labour & Employment)";
  }
  return channelId.replace(/_/g, " ");
}

export function getDefaultLocalDateTimeInput(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
}

export function toIsoFromLocalDateTimeInput(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function buildExternalSubmissionPayload(params: {
  selectedCase: GrievanceCase;
  channelId: string;
  customChannelNote?: string;
  submittedAtLocal: string;
  referenceId: string;
  notes: string;
  linkedEvidenceIds: string[];
}): { ok: true; payload: AppendMilestonePayload } | { ok: false; error: string } {
  const { selectedCase, channelId, customChannelNote, submittedAtLocal, referenceId, notes, linkedEvidenceIds } =
    params;

  if (selectedCase.status === "draft") {
    return {
      ok: false,
      error: "Confirm your case details locally on Case Review before recording an external submission.",
    };
  }

  const options = getSubmissionChannelOptions(selectedCase);
  const chosen = options.find((opt) => opt.id === channelId) ?? options[0];
  const resolvedChannelLabel =
    channelId === WORKER_OTHER_CHANNEL_ID && customChannelNote?.trim()
      ? customChannelNote.trim()
      : chosen.label;

  const occurredAtIso = toIsoFromLocalDateTimeInput(submittedAtLocal);
  if (!occurredAtIso) {
    return { ok: false, error: "Enter a valid submission date and time." };
  }

  const hasLinkedEvidence = linkedEvidenceIds.length > 0;
  const eventType: TimelineMilestoneType = hasLinkedEvidence
    ? "evidence_backed_submission"
    : "worker_reported_submission";

  return {
    ok: true,
    payload: {
      event_type: eventType,
      title: `Submitted grievance via ${resolvedChannelLabel}`,
      notes: notes.trim() || null,
      external_reference_id: referenceId.trim() || null,
      routing_channel_id: chosen.id,
      channel_label: resolvedChannelLabel,
      linked_evidence_ids: hasLinkedEvidence ? linkedEvidenceIds : null,
      occurred_at: occurredAtIso,
    },
  };
}

export const OUTCOME_OPTIONS: ReadonlyArray<{
  value: GrievanceOutcomeType;
  label: string;
  description: string;
}> = [
  {
    value: "resolved",
    label: "Resolved",
    description: "Full disputed payout recovered or grievance fully settled",
  },
  {
    value: "partially_resolved",
    label: "Partially resolved",
    description: "Part of the amount was paid or partial adjustment received",
  },
  {
    value: "rejected",
    label: "Rejected",
    description: "Platform or portal denied the claim — remains open to escalate",
  },
  {
    value: "unresolved",
    label: "Unresolved",
    description: "Still unpaid or unresolved after submission — open for follow-up or escalation",
  },
];

export function buildOutcomeMilestonePayload(params: {
  selectedCase: GrievanceCase;
  outcome: GrievanceOutcomeType;
  amountRecoveredRaw: string;
  whatHappened: string;
  unresolvedSummary: string;
  referenceId: string;
  linkedEvidenceIds: string[];
}): { ok: true; payload: AppendMilestonePayload } | { ok: false; error: string } {
  const {
    selectedCase,
    outcome,
    amountRecoveredRaw,
    whatHappened,
    unresolvedSummary,
    referenceId,
    linkedEvidenceIds,
  } = params;

  if (selectedCase.status === "draft") {
    return {
      ok: false,
      error: "Confirm your case details locally before recording a grievance outcome.",
    };
  }

  const trimmedSummary = whatHappened.trim();
  if (trimmedSummary.length < 2) {
    return {
      ok: false,
      error: "Add a brief factual description of what happened or what was communicated.",
    };
  }

  const activeDetails = selectedCase.confirmed_details ?? selectedCase.draft_details;
  const claimedAmount = activeDetails?.discrepancy_amount_inr ?? null;

  let amountRecovered: number | null = null;
  let remainingDispute: number | null = null;

  if (outcome === "resolved" || outcome === "partially_resolved") {
    const trimmedAmt = amountRecoveredRaw.trim();
    if (trimmedAmt) {
      const parsed = Number(trimmedAmt);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return { ok: false, error: "Enter a valid non-negative recovered amount." };
      }
      amountRecovered = parsed;
      if (claimedAmount !== null) {
        remainingDispute = Math.max(0, Number((claimedAmount - parsed).toFixed(2)));
      }
    } else if (outcome === "resolved" && claimedAmount !== null) {
      amountRecovered = claimedAmount;
      remainingDispute = 0;
    }
  } else if (claimedAmount !== null) {
    amountRecovered = 0;
    remainingDispute = claimedAmount;
  }

  const outcomeMeta = OUTCOME_OPTIONS.find((item) => item.value === outcome)!;
  const unresolvedText = unresolvedSummary.trim() || null;
  const combinedNotes =
    unresolvedText && (outcome === "partially_resolved" || outcome === "rejected" || outcome === "unresolved")
      ? `${trimmedSummary}\n\nStill unresolved: ${unresolvedText}`
      : trimmedSummary;

  return {
    ok: true,
    payload: {
      event_type: "outcome_reported",
      title: `Outcome recorded: ${outcomeMeta.label}`,
      notes: combinedNotes,
      external_reference_id: referenceId.trim() || null,
      linked_evidence_ids: linkedEvidenceIds.length > 0 ? linkedEvidenceIds : null,
      outcome,
      amount_recovered_inr: amountRecovered,
      remaining_dispute_inr: remainingDispute,
      unresolved_summary: unresolvedText,
    },
  };
}

export interface TimelineEventDisplayMeta {
  badgeText: string;
  badgeTone: "success" | "lilac" | "warning" | "neutral";
  categoryLabel: string;
  disclaimer: string | null;
}

export function describeTimelineEvent(
  ev: TimelineEvent
): TimelineEventDisplayMeta {
  const hasEvidence = Boolean(ev.linked_evidence_ids && ev.linked_evidence_ids.length > 0);

  if (ev.event_source === "system") {
    const labels: Record<string, string> = {
      case_created: "Draft created in Case Wallet",
      draft_updated: "Draft details updated",
      case_confirmed: "Confirmed locally by worker",
      details_amended: "Confirmed details amended",
      evidence_added: "Proof uploaded to Evidence Wallet",
      evidence_removed: "Evidence file removed",
      voice_recording_added: "Voice statement recorded",
      voice_recording_transcribed: "Sarvam transcription saved",
      voice_recording_deleted: "Voice recording deleted",
      extraction_draft_created: "Gemini draft extraction recorded",
    };
    return {
      badgeText: "System-recorded",
      badgeTone: "success",
      categoryLabel: labels[ev.event_type] ?? "Wallet record",
      disclaimer: null,
    };
  }

  switch (ev.event_type) {
    case "evidence_backed_submission":
      return {
        badgeText: "Evidence-backed submission",
        badgeTone: "lilac",
        categoryLabel: "Worker external submission with proof",
        disclaimer:
          "Proof files are stored locally in your Case Wallet; this does not confirm official platform receipt.",
      };
    case "worker_reported_submission":
      return {
        badgeText: "Worker-reported submission",
        badgeTone: "warning",
        categoryLabel: "Self-reported external submission",
        disclaimer:
          "Recorded by you without attached proof. Does not verify submission or platform receipt.",
      };
    case "platform_acknowledgement_reported":
      return {
        badgeText: hasEvidence ? "Worker-reported + proof" : "Worker-reported (unverified)",
        badgeTone: "lilac",
        categoryLabel: "Acknowledgement reported",
        disclaimer: "Worker-reported acknowledgement from platform/portal.",
      };
    case "platform_response_reported":
      return {
        badgeText: hasEvidence ? "Worker-reported + proof" : "Worker-reported (unverified)",
        badgeTone: "lilac",
        categoryLabel: "Platform or portal response",
        disclaimer: null,
      };
    case "follow_up_reported":
      return {
        badgeText: "Worker follow-up",
        badgeTone: "lilac",
        categoryLabel: "Follow-up sent",
        disclaimer: "Waiting for response after follow-up.",
      };
    case "escalation_reported":
      return {
        badgeText: "Worker escalation",
        badgeTone: "warning",
        categoryLabel: "Escalation submitted",
        disclaimer: "Escalation recorded locally; platform or statutory response pending.",
      };
    case "outcome_reported": {
      const outcomeVal = ev.snapshot_payload?.outcome;
      const isResolved = outcomeVal === "resolved";
      const isWarning = outcomeVal === "rejected" || outcomeVal === "unresolved";
      return {
        badgeText: "Worker-recorded outcome",
        badgeTone: isResolved ? "success" : isWarning ? "warning" : "lilac",
        categoryLabel: "Grievance outcome",
        disclaimer:
          outcomeVal === "rejected" || outcomeVal === "unresolved" || outcomeVal === "partially_resolved"
            ? "Case remains open in your wallet for further follow-ups, evidence, or statutory escalation."
            : null,
      };
    }
    case "closed":
      return {
        badgeText: "Worker-recorded update",
        badgeTone: "neutral",
        categoryLabel: "Marked closed",
        disclaimer: null,
      };
    default:
      return {
        badgeText: "Worker note",
        badgeTone: "neutral",
        categoryLabel: "Personal note",
        disclaimer: null,
      };
  }
}

export function isPostSubmissionActiveStatus(status: string): boolean {
  return status !== "draft" && status !== "confirmed";
}
