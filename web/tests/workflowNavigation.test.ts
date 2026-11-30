import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { ExtractionDraft, GrievanceCase } from "../src/api/client.ts";
import {
  buildLocationSearchForState,
  createSingleFlightLock,
  parseNavigationFromLocationSearch,
  shouldNavigateAfterConfirmation,
  shouldNavigateAfterExtraction,
} from "../src/voice/workflowNavigation.ts";

function makeCase(overrides: Partial<GrievanceCase> = {}): GrievanceCase {
  return {
    id: "case-123",
    case_code: "WGW-2026-0001",
    worker_id: "worker-local",
    category: "payment_discrepancy",
    platform: "swiggy",
    jurisdiction_state: null,
    status: "draft",
    summary_title: "Missing weekly incentive",
    draft_details: {
      platform: "swiggy",
      work_city: "Bengaluru",
      payout_cycle_raw: "this week",
      payout_cycle_start: null,
      payout_cycle_end: null,
      incentive_scheme_name: "Weekly bonus",
      expected_amount_inr: null,
      received_amount_inr: null,
      discrepancy_amount_inr: 850,
      currency: "INR",
      work_completed_summary: "Eligible trips completed",
      affected_order_or_trip_ids: null,
      prior_ticket_id: null,
      support_contact_summary: null,
      support_response_summary: null,
      issue_description: "Incentive missing",
    },
    field_provenance: {
      discrepancy_amount_inr: {
        origin: "llm_extracted",
        source_quote: "850 rupees",
        voice_recording_id: "rec-1",
        transcript_layer: "worker_edited_transcript",
      },
    },
    confirmed_details: null,
    confirmed_at: null,
    worker_confirmation_note: null,
    missing_fields: [],
    evidence_items: [],
    evidence_checklist: {
      category: "payment_discrepancy",
      supported: true,
      items: [],
      essential_total: 2,
      essential_uploaded: 0,
      essential_missing: 2,
      helpful_total: 2,
      helpful_uploaded: 0,
      helpful_missing: 2,
      ready_for_escalation: false,
    },
    routing: {
      route_status: "verified",
      status_message: "Verified",
      reason: null,
      platform_channels: [],
      statutory_channels: [],
    },
    voice_recordings: [],
    extraction_drafts: [],
    timeline: [],
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
    ...overrides,
  };
}

function makeDraft(overrides: Partial<ExtractionDraft> = {}): ExtractionDraft {
  return {
    id: "draft-1",
    case_id: "case-123",
    voice_recording_id: "rec-1",
    source_transcript_layer: "worker_edited_transcript",
    source_transcript_snapshot: "Swiggy incentive 850 rupees missing",
    llm_provider: "gemini",
    llm_model: "gemini-3.6-flash",
    extraction_status: "completed",
    gemini_consent_granted: true,
    gemini_consented_at: "2026-11-30T00:00:00Z",
    extracted_fields: { platform: "swiggy", discrepancy_amount_inr: 850 },
    field_provenance: {},
    stripped_ungrounded_fields: {},
    conflict_suggestions: {},
    missing_fields: [],
    error_message: null,
    created_at: "2026-11-30T00:00:00Z",
    ...overrides,
  };
}

test("1 & 3. Successful Gemini extraction navigates to Case Review only after valid saved draft", () => {
  const savedDraft = makeDraft({ id: "draft-ok", extraction_status: "completed" });
  const updatedCase = makeCase({
    id: "case-123",
    status: "draft",
    extraction_drafts: [savedDraft],
  });

  const okDecision = shouldNavigateAfterExtraction({
    response: { draft: savedDraft, case: updatedCase },
    expectedCaseId: "case-123",
  });
  assert.equal(okDecision.navigate, true);
  assert.equal(okDecision.targetView, "review");
  assert.equal(okDecision.caseId, "case-123");
  assert.equal(okDecision.sectionId, "case-review-section");

  // Extracted details & provenance remain intact on the target case
  assert.equal(updatedCase.draft_details?.discrepancy_amount_inr, 850);
  assert.equal(updatedCase.field_provenance?.discrepancy_amount_inr.source_quote, "850 rupees");

  // Unsaved draft (draft missing from case.extraction_drafts) blocks navigation
  const unsavedDecision = shouldNavigateAfterExtraction({
    response: {
      draft: savedDraft,
      case: makeCase({ id: "case-123", extraction_drafts: [] }),
    },
    expectedCaseId: "case-123",
  });
  assert.equal(unsavedDecision.navigate, false);
  assert.equal(unsavedDecision.targetView, "recorder");

  // Keyless status must NOT navigate
  const keylessDecision = shouldNavigateAfterExtraction({
    response: {
      draft: makeDraft({ id: "draft-keyless", extraction_status: "key_not_set" }),
      case: makeCase({
        id: "case-123",
        extraction_drafts: [makeDraft({ id: "draft-keyless", extraction_status: "key_not_set" })],
      }),
    },
    expectedCaseId: "case-123",
  });
  assert.equal(keylessDecision.navigate, false);
});

test("2. Failed Gemini extraction or case mismatch stays on Voice Recorder", () => {
  const failedDraft = makeDraft({
    id: "draft-fail",
    extraction_status: "failed",
    error_message: "Gemini timed out",
  });
  const failedDecision = shouldNavigateAfterExtraction({
    response: {
      draft: failedDraft,
      case: makeCase({ extraction_drafts: [failedDraft] }),
    },
    expectedCaseId: "case-123",
  });
  assert.equal(failedDecision.navigate, false);
  assert.equal(failedDecision.targetView, "recorder");

  const emptyDecision = shouldNavigateAfterExtraction({
    response: null,
    expectedCaseId: "case-123",
  });
  assert.equal(emptyDecision.navigate, false);

  const mismatchDecision = shouldNavigateAfterExtraction({
    response: {
      draft: makeDraft({ id: "draft-1", extraction_status: "completed" }),
      case: makeCase({ id: "other-case", extraction_drafts: [makeDraft({ id: "draft-1" })] }),
    },
    expectedCaseId: "case-123",
  });
  assert.equal(mismatchDecision.navigate, false);
});

test("4, 5, 6 & 7. Successful confirmation navigates to Evidence Wallet with preserved case ID and facts", () => {
  const draftDetails = makeCase().draft_details;
  const confirmedCase = makeCase({
    id: "case-123",
    status: "confirmed",
    confirmed_at: "2026-11-30T01:00:00Z",
    confirmed_details: draftDetails,
  });

  const confirmDecision = shouldNavigateAfterConfirmation({
    confirmedCase,
    expectedCaseId: "case-123",
  });
  assert.equal(confirmDecision.navigate, true);
  assert.equal(confirmDecision.targetView, "evidence");
  assert.equal(confirmDecision.caseId, "case-123");
  assert.equal(confirmDecision.sectionId, "evidence-checklist-section");
  assert.equal(confirmedCase.confirmed_details?.discrepancy_amount_inr, 850);

  // Failed / non-confirmed status stays on Case Review
  const stillDraftDecision = shouldNavigateAfterConfirmation({
    confirmedCase: makeCase({ id: "case-123", status: "draft", confirmed_details: null }),
    expectedCaseId: "case-123",
  });
  assert.equal(stillDraftDecision.navigate, false);
  assert.equal(stillDraftDecision.targetView, "review");

  const nullDecision = shouldNavigateAfterConfirmation({
    confirmedCase: null,
    expectedCaseId: "case-123",
  });
  assert.equal(nullDecision.navigate, false);
  assert.equal(nullDecision.targetView, "review");

  const mismatchDecision = shouldNavigateAfterConfirmation({
    confirmedCase: makeCase({
      id: "case-999",
      status: "confirmed",
      confirmed_details: draftDetails,
    }),
    expectedCaseId: "case-123",
  });
  assert.equal(mismatchDecision.navigate, false);
});

test("6 & 7b. URL refresh state restores active view and same case ID without creating duplicates", () => {
  const cases = [{ id: "case-123" }, { id: "case-456" }];

  const reviewQuery = buildLocationSearchForState({ view: "review", caseId: "case-123" });
  assert.equal(reviewQuery, "?view=review&case=case-123");
  assert.deepEqual(parseNavigationFromLocationSearch(reviewQuery, cases), {
    view: "review",
    caseId: "case-123",
    sectionId: "case-review-section",
  });

  const evidenceQuery = buildLocationSearchForState({ view: "evidence", caseId: "case-123" });
  assert.equal(evidenceQuery, "?view=evidence&case=case-123");
  assert.deepEqual(parseNavigationFromLocationSearch(evidenceQuery, cases), {
    view: "evidence",
    caseId: "case-123",
    sectionId: "evidence-checklist-section",
  });

  // Deleted or unknown case falls back cleanly without breaking
  assert.deepEqual(parseNavigationFromLocationSearch("?view=evidence&case=missing", cases), {
    view: "cases",
    caseId: "case-123",
    sectionId: "cases-list-section",
  });

  // Recorder preserves explicit null caseId when starting a fresh complaint
  assert.deepEqual(parseNavigationFromLocationSearch("?view=recorder", cases), {
    view: "recorder",
    caseId: null,
    sectionId: "voice-recorder-section",
  });
});

test("8. Single-flight lock prevents duplicate extraction or confirmation runs from repeated clicks", async () => {
  const lock = createSingleFlightLock();
  let executions = 0;
  let releaseFirst!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  const firstRun = lock.run(async () => {
    executions += 1;
    await gate;
    return "done";
  });
  assert.equal(lock.isRunning(), true);

  // Concurrent second click must be rejected without invoking handler again
  const duplicateRun = await lock.run(async () => {
    executions += 1;
    return "duplicate";
  });
  assert.deepEqual(duplicateRun, { executed: false });
  assert.equal(executions, 1);

  releaseFirst();
  const firstResult = await firstRun;
  assert.deepEqual(firstResult, { executed: true, value: "done" });
  assert.equal(lock.isRunning(), false);
});

test("9. App.tsx and VoiceRecorderPanel.tsx wire auto-navigation and preserve clarification and voice nav", () => {
  const appSource = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");
  const recorderSource = fs.readFileSync(
    path.resolve("src/components/VoiceRecorderPanel.tsx"),
    "utf8"
  );

  // Automatic extraction -> Case Review wiring
  assert.match(recorderSource, /shouldNavigateAfterExtraction/);
  assert.match(recorderSource, /extractSingleFlightRef/);
  assert.match(recorderSource, /onProceedToReview\?\.\(res\.case\)/);

  // Automatic confirmation -> Evidence Wallet wiring
  assert.match(appSource, /shouldNavigateAfterConfirmation/);
  assert.match(appSource, /confirmLockRef/);
  assert.match(appSource, /window\.addEventListener\("popstate"/);

  // Existing clarification & voice-navigation integration still wired
  assert.match(appSource, /<ClarificationPanel/);
  assert.match(appSource, /<VoiceNavigationBar/);
  assert.match(appSource, /case "confirm_case_details":/);
});
