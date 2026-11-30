import assert from "node:assert/strict";
import test from "node:test";
import type { GrievanceCase } from "../src/api/client.ts";
import {
  describeVoiceNavState,
  selectRecordingContext,
  summarizeMissingCaseInformation,
  summarizeMissingEvidence,
} from "../src/voice/voiceWorkflowHelpers.ts";

test("selectRecordingContext deterministically picks new complaint, clarification answer, voice note, or safe block", () => {
  // 1. New complaint (no selected case)
  const newCaseDecision = selectRecordingContext({
    hasSelectedCase: false,
    caseCode: null,
    caseStatus: null,
    currentSectionId: "voice-recorder-section",
    clarificationOpen: false,
    clarificationHasActiveQuestion: false,
    clarificationQuestionLabel: null,
    clarificationQuestionIsConflict: false,
    activeMicOwner: "voice_nav",
    caseRecorderBusy: false,
    clarificationRecorderBusy: false,
  });
  assert.equal(newCaseDecision.target, "case_recorder");
  assert.equal(newCaseDecision.modeLabel, "new_complaint");

  // 2. Active non-conflict clarification question while in clarification section
  const clarifDecision = selectRecordingContext({
    hasSelectedCase: true,
    caseCode: "CASE-0001",
    caseStatus: "draft",
    currentSectionId: "clarification-section",
    clarificationOpen: true,
    clarificationHasActiveQuestion: true,
    clarificationQuestionLabel: "Payout period",
    clarificationQuestionIsConflict: false,
    activeMicOwner: "voice_nav",
    caseRecorderBusy: false,
    clarificationRecorderBusy: false,
  });
  assert.equal(clarifDecision.target, "clarification_recorder");
  assert.equal(clarifDecision.modeLabel, "clarification_answer");

  // 3. Conflict card active in clarification -> must NOT silently trigger wrong recorder
  const conflictBlocked = selectRecordingContext({
    hasSelectedCase: true,
    caseCode: "CASE-0001",
    caseStatus: "draft",
    currentSectionId: "clarification-section",
    clarificationOpen: true,
    clarificationHasActiveQuestion: true,
    clarificationQuestionLabel: "Disputed amount",
    clarificationQuestionIsConflict: true,
    activeMicOwner: "voice_nav",
    caseRecorderBusy: false,
    clarificationRecorderBusy: false,
  });
  assert.equal(conflictBlocked.target, "blocked");
  if (conflictBlocked.target === "blocked") {
    assert.match(conflictBlocked.reason, /conflicting values/i);
  }

  // 4. Existing case outside clarification (or confirmed case) -> additional voice note
  const noteDecision = selectRecordingContext({
    hasSelectedCase: true,
    caseCode: "CASE-0001",
    caseStatus: "confirmed",
    currentSectionId: "case-review-section",
    clarificationOpen: false,
    clarificationHasActiveQuestion: false,
    clarificationQuestionLabel: null,
    clarificationQuestionIsConflict: false,
    activeMicOwner: "voice_nav",
    caseRecorderBusy: false,
    clarificationRecorderBusy: false,
  });
  assert.equal(noteDecision.target, "case_recorder");
  assert.equal(noteDecision.modeLabel, "additional_voice_note");

  // 5. Already recording -> safely blocked
  const busyBlocked = selectRecordingContext({
    hasSelectedCase: true,
    caseCode: "CASE-0001",
    caseStatus: "draft",
    currentSectionId: "voice-recorder-section",
    clarificationOpen: false,
    clarificationHasActiveQuestion: false,
    clarificationQuestionLabel: null,
    clarificationQuestionIsConflict: false,
    activeMicOwner: "case_recorder",
    caseRecorderBusy: true,
    clarificationRecorderBusy: false,
  });
  assert.equal(busyBlocked.target, "blocked");
});

test("describeVoiceNavState exposes clear worker-facing interaction states", () => {
  assert.equal(
    describeVoiceNavState({
      supported: true,
      optedIn: false,
      listening: false,
      interactionState: "off",
      activeMicOwner: "none",
    }).label,
    "Voice navigation is off"
  );
  assert.equal(
    describeVoiceNavState({
      supported: true,
      optedIn: true,
      listening: false,
      interactionState: "ready",
      activeMicOwner: "none",
    }).label,
    "Ready to listen"
  );
  assert.equal(
    describeVoiceNavState({
      supported: true,
      optedIn: true,
      listening: true,
      interactionState: "listening",
      activeMicOwner: "voice_nav",
    }).label,
    "Listening"
  );
  assert.equal(
    describeVoiceNavState({
      supported: true,
      optedIn: true,
      listening: true,
      interactionState: "processing",
      activeMicOwner: "voice_nav",
    }).label,
    "Processing recognised command..."
  );
  assert.equal(
    describeVoiceNavState({
      supported: true,
      optedIn: true,
      listening: false,
      interactionState: "ready",
      activeMicOwner: "case_recorder",
    }).label,
    "Paused while recording"
  );
  assert.equal(
    describeVoiceNavState({
      supported: true,
      optedIn: true,
      listening: false,
      interactionState: "mic_error",
      activeMicOwner: "none",
    }).label,
    "Microphone unavailable or handover failed"
  );
});

test("missing case information and missing evidence summaries stay cleanly separated and handle empty wallets", () => {
  assert.match(summarizeMissingCaseInformation(null), /no case is open/i);
  assert.match(summarizeMissingEvidence(null), /no case is open/i);

  const sampleCase = {
    case_code: "CASE-0009",
    missing_fields: [
      { field: "payout_cycle_raw", importance: "required_core", prompt: "Which week?" },
      { field: "discrepancy_amount_inr", importance: "required_core", prompt: "How much?" },
    ],
    evidence_checklist: {
      supported: true,
      category: "payment_discrepancy",
      essential_total: 2,
      essential_uploaded: 1,
      essential_missing: 1,
      helpful_total: 2,
      helpful_uploaded: 0,
      helpful_missing: 2,
      ready_for_escalation: false,
      items: [
        {
          key: "payout_summary",
          label: "Payout summary",
          priority: "essential",
          status: "uploaded",
          uploaded_count: 1,
          guidance: "Upload payout summary.",
        },
        {
          key: "incentive_offer",
          label: "Incentive scheme / offer details",
          priority: "essential",
          status: "missing",
          uploaded_count: 0,
          guidance: "Upload offer screenshot.",
        },
        {
          key: "order_or_trip_records",
          label: "Relevant order or trip records",
          priority: "helpful",
          status: "missing",
          uploaded_count: 0,
          guidance: "Upload order records.",
        },
      ],
    },
  } as unknown as GrievanceCase;

  const missingInfoText = summarizeMissingCaseInformation(sampleCase);
  assert.match(missingInfoText, /payout cycle raw/i);
  assert.match(missingInfoText, /discrepancy amount inr/i);
  assert.doesNotMatch(missingInfoText, /Incentive scheme/);

  const missingEvidenceText = summarizeMissingEvidence(sampleCase);
  assert.match(missingEvidenceText, /Essential missing: Incentive scheme \/ offer details/);
  assert.match(missingEvidenceText, /Helpful missing: Relevant order or trip records/);
});
