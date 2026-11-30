import type { GrievanceCase } from "../api/client.ts";
import type { MicOwner } from "./micCoordinator.ts";

export type VoiceNavInteractionState =
  | "off"
  | "ready"
  | "listening"
  | "processing"
  | "executed"
  | "unrecognized"
  | "mic_error";

export interface RecordingContextInput {
  hasSelectedCase: boolean;
  caseCode: string | null;
  caseStatus: string | null;
  currentSectionId: string;
  clarificationOpen: boolean;
  clarificationHasActiveQuestion: boolean;
  clarificationQuestionLabel: string | null;
  clarificationQuestionIsConflict: boolean;
  activeMicOwner: MicOwner;
  caseRecorderBusy: boolean;
  clarificationRecorderBusy: boolean;
}

export type RecordingContextDecision =
  | {
      target: "case_recorder";
      modeLabel: "new_complaint" | "additional_voice_note";
      announcement: string;
    }
  | {
      target: "clarification_recorder";
      modeLabel: "clarification_answer";
      announcement: string;
    }
  | {
      target: "blocked";
      modeLabel: "blocked";
      reason: string;
    };

/**
 * Deterministically choose which recording workflow "Start recording" should activate.
 * Never triggers the wrong recorder; blocks cleanly on ambiguity or active capture.
 */
export function selectRecordingContext(input: RecordingContextInput): RecordingContextDecision {
  if (
    input.caseRecorderBusy ||
    input.clarificationRecorderBusy ||
    input.activeMicOwner === "case_recorder" ||
    input.activeMicOwner === "clarification_recorder"
  ) {
    return {
      target: "blocked",
      modeLabel: "blocked",
      reason:
        "A recording is already active. Stop or finish the active recording manually before starting a new one.",
    };
  }

  if (!input.hasSelectedCase) {
    return {
      target: "case_recorder",
      modeLabel: "new_complaint",
      announcement: "Starting new complaint recording.",
    };
  }

  // Clarification context: worker is inside Clarification on a draft case with an active question.
  if (
    input.currentSectionId === "clarification-section" &&
    input.caseStatus === "draft" &&
    input.clarificationOpen &&
    input.clarificationHasActiveQuestion
  ) {
    if (input.clarificationQuestionIsConflict) {
      return {
        target: "blocked",
        modeLabel: "blocked",
        reason:
          "The active clarification question asks you to choose between conflicting values using the buttons below. Open the main voice recorder if you want to record an additional voice note.",
      };
    }

    const label = input.clarificationQuestionLabel ?? "active question";
    return {
      target: "clarification_recorder",
      modeLabel: "clarification_answer",
      announcement: `Starting clarification voice answer for ${label}.`,
    };
  }

  // Otherwise on an existing case, record an additional voice note (safe for draft and confirmed cases).
  const codeText = input.caseCode ? ` on ${input.caseCode}` : "";
  return {
    target: "case_recorder",
    modeLabel: "additional_voice_note",
    announcement: `Starting additional voice note recording${codeText}.`,
  };
}

export function describeVoiceNavState(params: {
  supported: boolean;
  optedIn: boolean;
  listening: boolean;
  interactionState: VoiceNavInteractionState;
  activeMicOwner: MicOwner;
}): { label: string; toneClass: string } {
  if (!params.supported) {
    return {
      label: "Unavailable in this browser",
      toneClass: "bg-surface-low text-ink-muted",
    };
  }
  if (params.activeMicOwner === "case_recorder" || params.activeMicOwner === "clarification_recorder") {
    return {
      label: "Paused while recording",
      toneClass: "bg-lilac-tint text-violet-label",
    };
  }
  if (params.activeMicOwner === "field_dictation") {
    return {
      label: "Paused while dictating answer",
      toneClass: "bg-lilac-tint text-violet-label",
    };
  }
  if (!params.optedIn || params.interactionState === "off") {
    return {
      label: "Voice navigation is off",
      toneClass: "bg-surface-low text-ink-muted",
    };
  }
  if (params.interactionState === "mic_error") {
    return {
      label: "Microphone unavailable or handover failed",
      toneClass: "bg-warning-fill text-warning-ink",
    };
  }
  if (params.interactionState === "processing") {
    return {
      label: "Processing recognised command...",
      toneClass: "bg-lilac-tint text-violet-deep",
    };
  }
  if (params.listening) {
    return {
      label: "Listening",
      toneClass: "bg-lilac-fixed text-violet-label",
    };
  }
  return {
    label: "Ready to listen",
    toneClass: "bg-success-fill text-success-ink",
  };
}

export function summarizeMissingCaseInformation(selectedCase: GrievanceCase | null): string {
  if (!selectedCase) {
    return "No case is open. Start a new complaint or open a case from your wallet first.";
  }
  const missing = selectedCase.missing_fields ?? [];
  if (missing.length === 0) {
    return `All structured case details for ${selectedCase.case_code} are filled in.`;
  }
  const labels = missing.map((item) => item.field.replace(/_/g, " "));
  return `Missing case details for ${selectedCase.case_code} (${missing.length}): ${labels.join(", ")}.`;
}

export function summarizeMissingEvidence(selectedCase: GrievanceCase | null): string {
  if (!selectedCase) {
    return "No case is open. Select or start a case to inspect its evidence checklist.";
  }
  const checklist = selectedCase.evidence_checklist;
  if (!checklist?.supported) {
    return "Evidence checklist is unavailable for this case category.";
  }
  const missingItems = checklist.items.filter((item) => item.status === "missing");
  if (missingItems.length === 0) {
    return `All checklist evidence items for ${selectedCase.case_code} have at least one file uploaded.`;
  }
  const essential = missingItems
    .filter((i) => i.priority === "essential")
    .map((i) => i.label);
  const helpful = missingItems
    .filter((i) => i.priority !== "essential")
    .map((i) => i.label);

  const parts: string[] = [];
  if (essential.length > 0) parts.push(`Essential missing: ${essential.join(", ")}`);
  if (helpful.length > 0) parts.push(`Helpful missing: ${helpful.join(", ")}`);
  return `Evidence still missing for ${selectedCase.case_code}: ${parts.join(". ")}.`;
}
