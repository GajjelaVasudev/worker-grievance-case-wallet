import type { ExtractionDraft, GrievanceCase } from "../api/client.ts";

export type AppView =
  | "home"
  | "cases"
  | "help"
  | "recorder"
  | "clarification"
  | "review"
  | "evidence"
  | "routing"
  | "submit_external"
  | "details"
  | "record_outcome";

export interface NavigationEntry {
  view: AppView;
  caseId: string | null;
  sectionId: string;
}

export const VIEW_TITLES: Record<AppView, string> = {
  home: "Home",
  cases: "My Cases",
  help: "Help & Privacy",
  recorder: "Record Grievance",
  clarification: "Clarify Details",
  review: "Case Review",
  evidence: "Evidence Wallet",
  routing: "Grievance Routing",
  submit_external: "Record Submission",
  details: "Progress Timeline",
  record_outcome: "Record Outcome",
};

const CASE_REQUIRED_VIEWS: ReadonlySet<AppView> = new Set([
  "clarification",
  "review",
  "evidence",
  "routing",
  "submit_external",
  "details",
  "record_outcome",
]);

const VALID_APP_VIEWS: ReadonlySet<AppView> = new Set([
  "home",
  "cases",
  "help",
  "recorder",
  "clarification",
  "review",
  "evidence",
  "routing",
  "submit_external",
  "details",
  "record_outcome",
]);

export function resolveDefaultSectionForView(view: AppView): string {
  switch (view) {
    case "home":
      return "home-section";
    case "cases":
      return "cases-list-section";
    case "help":
      return "help-section";
    case "recorder":
      return "voice-recorder-section";
    case "clarification":
      return "clarification-section";
    case "review":
      return "case-review-section";
    case "evidence":
      return "evidence-checklist-section";
    case "routing":
      return "routing-section";
    case "submit_external":
      return "record-submission-section";
    case "details":
      return "case-timeline-section";
    case "record_outcome":
      return "record-outcome-section";
  }
}

export interface AutoNavigationDecision {
  navigate: boolean;
  targetView: AppView;
  caseId: string | null;
  sectionId: string;
  reason: string;
}

/**
 * Determine whether a Gemini extraction API result is valid, persisted, and ready
 * to advance the worker automatically to the Case Review screen.
 */
export function shouldNavigateAfterExtraction(params: {
  response: { draft?: ExtractionDraft | null; case?: GrievanceCase | null } | null | undefined;
  expectedCaseId: string | null | undefined;
}): AutoNavigationDecision {
  const { response, expectedCaseId } = params;

  if (!expectedCaseId || !response || !response.draft || !response.case) {
    return {
      navigate: false,
      targetView: "recorder",
      caseId: expectedCaseId ?? null,
      sectionId: "voice-recorder-section",
      reason: "Missing extraction draft or case payload.",
    };
  }

  const { draft, case: updatedCase } = response;

  if (!draft.id || draft.extraction_status !== "completed") {
    return {
      navigate: false,
      targetView: "recorder",
      caseId: expectedCaseId,
      sectionId: "voice-recorder-section",
      reason: `Extraction status is '${draft.extraction_status || "unknown"}', not 'completed'.`,
    };
  }

  if (updatedCase.id !== expectedCaseId) {
    return {
      navigate: false,
      targetView: "recorder",
      caseId: expectedCaseId,
      sectionId: "voice-recorder-section",
      reason: "Returned case ID does not match the active case.",
    };
  }

  if (
    Array.isArray(updatedCase.extraction_drafts) &&
    !updatedCase.extraction_drafts.some((item) => item.id === draft.id)
  ) {
    return {
      navigate: false,
      targetView: "recorder",
      caseId: expectedCaseId,
      sectionId: "voice-recorder-section",
      reason: "Returned case does not yet include the saved extraction draft.",
    };
  }

  return {
    navigate: true,
    targetView: "review",
    caseId: updatedCase.id,
    sectionId: "case-review-section",
    reason: "Valid Gemini extraction draft saved; opening Case Review.",
  };
}

/**
 * Determine whether backend case confirmation succeeded and transitioned the case
 * to CONFIRMED before advancing automatically to the Evidence Wallet screen.
 */
export function shouldNavigateAfterConfirmation(params: {
  confirmedCase: GrievanceCase | null | undefined;
  expectedCaseId: string | null | undefined;
}): AutoNavigationDecision {
  const { confirmedCase, expectedCaseId } = params;

  if (!expectedCaseId || !confirmedCase || !confirmedCase.id) {
    return {
      navigate: false,
      targetView: "review",
      caseId: expectedCaseId ?? null,
      sectionId: "case-review-section",
      reason: "No confirmed case payload returned.",
    };
  }

  if (confirmedCase.id !== expectedCaseId) {
    return {
      navigate: false,
      targetView: "review",
      caseId: expectedCaseId,
      sectionId: "case-review-section",
      reason: "Confirmed case ID mismatch.",
    };
  }

  if (confirmedCase.status !== "confirmed" || confirmedCase.confirmed_details === null) {
    return {
      navigate: false,
      targetView: "review",
      caseId: expectedCaseId,
      sectionId: "case-review-section",
      reason: `Case status is '${confirmedCase.status}', not 'confirmed'.`,
    };
  }

  return {
    navigate: true,
    targetView: "evidence",
    caseId: confirmedCase.id,
    sectionId: "evidence-checklist-section",
    reason: "Case saved as CONFIRMED; opening Evidence Wallet.",
  };
}

/**
 * Parse view + case selection from location.search cleanly so page refreshes restore
 * the active workflow view and case ID without creating duplicate drafts.
 */
export function parseNavigationFromLocationSearch(
  search: string,
  availableCases: Array<{ id: string }>
): NavigationEntry {
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const rawView = params.get("view") as AppView | null;
  const rawCaseId = params.get("case");

  const requestedView: AppView = rawView && VALID_APP_VIEWS.has(rawView) ? rawView : "home";
  const matchedCase = rawCaseId
    ? availableCases.find((item) => item.id === rawCaseId) ?? null
    : null;
  const fallbackCaseId = availableCases[0]?.id ?? null;

  let resolvedView = requestedView;
  let resolvedCaseId: string | null = matchedCase ? matchedCase.id : null;

  if (CASE_REQUIRED_VIEWS.has(requestedView) && !resolvedCaseId) {
    resolvedCaseId = fallbackCaseId;
    resolvedView = availableCases.length > 0 ? "cases" : "home";
  } else if (!resolvedCaseId && requestedView !== "recorder") {
    resolvedCaseId = fallbackCaseId;
  }

  return {
    view: resolvedView,
    caseId: resolvedCaseId,
    sectionId: resolveDefaultSectionForView(resolvedView),
  };
}

export function buildLocationSearchForState(params: {
  view: AppView;
  caseId: string | null;
}): string {
  const query = new URLSearchParams();
  if (params.view !== "home") {
    query.set("view", params.view);
  }
  if (params.caseId) {
    query.set("case", params.caseId);
  }
  const encoded = query.toString();
  return encoded ? `?${encoded}` : "";
}

/**
 * Lightweight single-flight lock preventing duplicate async submissions and double
 * navigation caused by repeated rapid clicks.
 */
export interface SingleFlightLock {
  isRunning: () => boolean;
  run: <T>(fn: () => Promise<T>) => Promise<{ executed: true; value: T } | { executed: false }>;
}

export function createSingleFlightLock(): SingleFlightLock {
  let busy = false;
  return {
    isRunning: () => busy,
    async run<T>(fn: () => Promise<T>) {
      if (busy) {
        return { executed: false as const };
      }
      busy = true;
      try {
        const value = await fn();
        return { executed: true as const, value };
      } finally {
        busy = false;
      }
    },
  };
}
