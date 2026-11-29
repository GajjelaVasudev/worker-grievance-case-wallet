import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchClarificationPlan,
  submitClarificationAnswer,
  type ClarificationPlan,
} from "../src/api/client.ts";
import {
  addSkippedField,
  canProceedWithAvailableDetails,
  formatAnswerSourceLabel,
  hasUnsavedClarificationWork,
  necessityBadgeLabel,
  pickActiveClarificationQuestion,
  popLastAnsweredField,
  pushAnsweredField,
  removeSkippedField,
} from "../src/voice/clarificationHelpers.ts";

test("clarification helper manages skipped fields, one-question focus, and optional non-blocking rules", () => {
  const skipped1 = addSkippedField([], "payout_cycle_raw");
  assert.deepEqual(addSkippedField(skipped1, "payout_cycle_raw"), ["payout_cycle_raw"]);
  assert.deepEqual(removeSkippedField(skipped1, "payout_cycle_raw"), []);

  const plan: ClarificationPlan = {
    supported: true,
    category: "payment_discrepancy",
    questions: [
      {
        field: "discrepancy_amount_inr",
        label: "Disputed amount (INR)",
        prompt: "How much is missing?",
        input_type: "number",
        question_type: "missing",
        necessity: "required_core",
        optional: false,
        reason: null,
        conflict: null,
      },
      {
        field: "prior_ticket_id",
        label: "Support ticket ID",
        prompt: "What is your ticket ID? (Optional)",
        input_type: "text",
        question_type: "missing",
        necessity: "optional",
        optional: true,
        reason: null,
        conflict: null,
      },
    ],
    next_question: {
      field: "discrepancy_amount_inr",
      label: "Disputed amount (INR)",
      prompt: "How much is missing?",
      input_type: "number",
      question_type: "missing",
      necessity: "required_core",
      optional: false,
      reason: null,
      conflict: null,
    },
    completed_fields: [],
    skipped_questions: [
      {
        field: "payout_cycle_raw",
        label: "Payout period",
        prompt: "Which payout week?",
        input_type: "text",
        question_type: "missing",
        necessity: "required_core",
        optional: false,
        reason: null,
        conflict: null,
      },
    ],
    optional_remaining: [],
    unresolved_conflicts: [],
  };

  // Default picks next_question (one at a time)
  assert.equal(pickActiveClarificationQuestion(plan, null)?.field, "discrepancy_amount_inr");
  // Revisiting a skipped question focuses that exact question
  assert.equal(pickActiveClarificationQuestion(plan, "payout_cycle_raw")?.field, "payout_cycle_raw");
  // Required question present -> not yet complete
  assert.equal(canProceedWithAvailableDetails(plan), false);

  // Only optional questions left -> confirmation must never be blocked
  const optionalOnlyPlan: ClarificationPlan = {
    ...plan,
    questions: [plan.questions[1]],
    next_question: plan.questions[1],
  };
  assert.equal(canProceedWithAvailableDetails(optionalOnlyPlan), true);
  assert.equal(necessityBadgeLabel("conflict").text, "Conflict to Resolve");
  assert.match(
    formatAnswerSourceLabel({
      origin: "worker_input",
      source_quote: null,
      voice_recording_id: null,
      transcript_layer: null,
    }),
    /worker manual input/i
  );
  assert.match(
    formatAnswerSourceLabel({
      origin: "transcript_quote",
      source_quote: "850 rupees",
      voice_recording_id: "r1",
      transcript_layer: "worker_edited_transcript",
    }),
    /850 rupees/
  );
});

test("clarification API client fetches dynamic plan and handles conflict_detected responses", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body?: string }> = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: init?.body ? String(init.body) : undefined });
      if (url.includes("/clarification?") || url.endsWith("/clarification")) {
        return new Response(
          JSON.stringify({
            clarification: {
              supported: true,
              category: "payment_discrepancy",
              questions: [],
              next_question: null,
              completed_fields: [],
              skipped_questions: [],
              optional_remaining: [],
              unresolved_conflicts: [],
            },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          status: "conflict_detected",
          conflict: {
            field: "discrepancy_amount_inr",
            existing_value: 850,
            existing_provenance: null,
            proposed_value: 1200,
            proposed_provenance: null,
          },
          case: { id: "c1" },
          clarification: { supported: true, category: "payment_discrepancy", questions: [] },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const plan = await fetchClarificationPlan("c1", ["prior_ticket_id", "work_city"]);
    assert.equal(plan.supported, true);
    assert.equal(calls[0].url, "/api/cases/c1/clarification?skipped=prior_ticket_id%2Cwork_city");

    const ans = await submitClarificationAnswer("c1", {
      field_name: "discrepancy_amount_inr",
      answer_mode: "manual",
      manual_value: 1200,
    });
    assert.equal(ans.status, "conflict_detected");
    assert.equal(ans.conflict?.proposed_value, 1200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("answered fields track separately from skipped fields and unsaved clarification work is protected", () => {
  let answered = pushAnsweredField([], "platform");
  answered = pushAnsweredField(answered, "discrepancy_amount_inr");
  answered = pushAnsweredField(answered, "platform"); // revisit moves to top without duplicating
  assert.deepEqual(answered, ["discrepancy_amount_inr", "platform"]);

  const popped = popLastAnsweredField(answered, [{ field: "payout_cycle_raw" }]);
  assert.equal(popped.targetField, "platform");
  assert.deepEqual(popped.nextHistory, ["discrepancy_amount_inr"]);

  // Falls back to completed_fields if answeredHistory is empty (e.g. post-extraction reload), never skipped fields
  const reloadFallback = popLastAnsweredField([], [{ field: "payout_cycle_raw" }]);
  assert.equal(reloadFallback.targetField, "payout_cycle_raw");
  assert.equal(popLastAnsweredField([], []).targetField, null);

  // Unsaved protection triggers on typed text, live recording, pending clip, unapplied upload, edited transcript, conflict
  assert.equal(
    hasUnsavedClarificationWork({
      manualInput: "",
      recState: "idle",
      hasPendingClip: false,
      hasUploadedUnappliedRecording: false,
      voiceEditDraft: "",
      savedVoiceTranscript: "",
      hasPendingConflict: false,
    }).hasUnsaved,
    false
  );

  assert.equal(
    hasUnsavedClarificationWork({
      manualInput: "850",
      recState: "idle",
      hasPendingClip: false,
      hasUploadedUnappliedRecording: false,
      voiceEditDraft: "",
      savedVoiceTranscript: "",
      hasPendingConflict: false,
    }).hasUnsaved,
    true
  );

  assert.equal(
    hasUnsavedClarificationWork({
      manualInput: "",
      recState: "recording",
      hasPendingClip: false,
      hasUploadedUnappliedRecording: false,
      voiceEditDraft: "",
      savedVoiceTranscript: "",
      hasPendingConflict: false,
    }).hasUnsaved,
    true
  );

  assert.equal(
    hasUnsavedClarificationWork({
      manualInput: "",
      recState: "idle",
      hasPendingClip: true,
      hasUploadedUnappliedRecording: false,
      voiceEditDraft: "",
      savedVoiceTranscript: "",
      hasPendingConflict: false,
    }).hasUnsaved,
    true
  );

  assert.equal(
    hasUnsavedClarificationWork({
      manualInput: "",
      recState: "idle",
      hasPendingClip: false,
      hasUploadedUnappliedRecording: true,
      voiceEditDraft: "my edited answer",
      savedVoiceTranscript: "my edited answer",
      hasPendingConflict: false,
    }).hasUnsaved,
    true
  );
});
