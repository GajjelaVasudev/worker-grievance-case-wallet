import type {
  ClarificationQuestion,
  ClarificationPlan,
  FieldProvenanceEntry,
} from "../api/client.ts";

export function addSkippedField(skipped: string[], fieldName: string): string[] {
  if (skipped.includes(fieldName)) return skipped;
  return [...skipped, fieldName];
}

export function removeSkippedField(skipped: string[], fieldName: string): string[] {
  return skipped.filter((item) => item !== fieldName);
}

export function pickActiveClarificationQuestion(
  plan: ClarificationPlan | null,
  focusedField: string | null
): ClarificationQuestion | null {
  if (!plan || !plan.supported) return null;
  if (focusedField) {
    const inQueue = plan.questions.find((q) => q.field === focusedField);
    if (inQueue) return inQueue;
    const inSkipped = plan.skipped_questions.find((q) => q.field === focusedField);
    if (inSkipped) return inSkipped;
  }
  return plan.next_question ?? null;
}

export function formatAnswerSourceLabel(prov: FieldProvenanceEntry | null | undefined): string {
  if (!prov) return "Recorded value";
  switch (prov.origin) {
    case "worker_input":
      return "Worker manual input";
    case "worker_edited":
      return "Worker corrected";
    case "transcript_quote":
      return prov.source_quote
        ? `Voice answer quote: "${prov.source_quote}"`
        : "Voice transcript answer";
    case "llm_extracted":
      return prov.source_quote
        ? `AI extracted quote: "${prov.source_quote}"`
        : "AI extracted";
    default:
      return prov.origin;
  }
}

export function canProceedWithAvailableDetails(plan: ClarificationPlan | null): boolean {
  if (!plan) return true;
  // Optional questions must never block the worker from proceeding to final review/confirmation.
  const remainingMandatory = plan.questions.filter(
    (q) => q.necessity === "required_core"
  );
  return remainingMandatory.length === 0;
}

export function necessityBadgeLabel(necessity: string): { text: string; tone: string } {
  switch (necessity) {
    case "conflict":
      return { text: "Conflict to Resolve", tone: "bg-orange-100 text-orange-900" };
    case "clarification_required":
      return { text: "Clarification Required", tone: "bg-red-100 text-red-900" };
    case "required_core":
      return { text: "Priority Detail", tone: "bg-indigo-100 text-indigo-900" };
    case "necessary":
      return { text: "Helpful Detail", tone: "bg-sky-100 text-sky-900" };
    default:
      return { text: "Optional Detail", tone: "bg-slate-200 text-slate-800" };
  }
}

export function pushAnsweredField(answeredHistory: string[], fieldName: string): string[] {
  const withoutExisting = answeredHistory.filter((item) => item !== fieldName);
  return [...withoutExisting, fieldName];
}

export function popLastAnsweredField(
  answeredHistory: string[],
  completedFields: Array<{ field: string }> = []
): { nextHistory: string[]; targetField: string | null } {
  if (answeredHistory.length > 0) {
    return {
      nextHistory: answeredHistory.slice(0, -1),
      targetField: answeredHistory[answeredHistory.length - 1],
    };
  }
  if (completedFields.length > 0) {
    return {
      nextHistory: [],
      targetField: completedFields[completedFields.length - 1].field,
    };
  }
  return { nextHistory: [], targetField: null };
}

export function hasUnsavedClarificationWork(params: {
  manualInput: string;
  recState: "idle" | "recording" | "stopped";
  hasPendingClip: boolean;
  hasUploadedUnappliedRecording: boolean;
  voiceEditDraft: string;
  savedVoiceTranscript: string;
  hasPendingConflict: boolean;
}): { hasUnsaved: boolean; reason: string | null } {
  if (params.recState === "recording") {
    return {
      hasUnsaved: true,
      reason: "A clarification voice recording is currently in progress. Stop recording first.",
    };
  }
  if (params.hasPendingClip) {
    return {
      hasUnsaved: true,
      reason: "You have a recorded answer preview that has not been uploaded or discarded yet.",
    };
  }
  if (params.hasUploadedUnappliedRecording) {
    return {
      hasUnsaved: true,
      reason: "You uploaded a voice answer recording that has not been applied to this question yet.",
    };
  }
  if (params.voiceEditDraft.trim() !== params.savedVoiceTranscript.trim() && params.voiceEditDraft.trim().length > 0) {
    return {
      hasUnsaved: true,
      reason: "You have unsaved transcript edits for this question.",
    };
  }
  if (params.manualInput.trim().length > 0) {
    return {
      hasUnsaved: true,
      reason: "You typed an answer that has not been saved yet.",
    };
  }
  if (params.hasPendingConflict) {
    return {
      hasUnsaved: true,
      reason: "A conflict choice is awaiting your selection for this question.",
    };
  }
  return { hasUnsaved: false, reason: null };
}
