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
