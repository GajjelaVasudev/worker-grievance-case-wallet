import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { buildSync } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ApiError,
  extractVoiceCaseDraft,
  type ExtractionDraft,
  type FieldProvenanceEntry,
  type GrievanceCase,
  type PaymentDiscrepancyDetails,
  type VoiceRecording,
} from "../src/api/client.ts";
import {
  collectLatestRejectedClaims,
  collectUnresolvedConflicts,
  formatHumanFieldLabel,
  formatMissingFieldQuestion,
  groupMissingAndFollowupItems,
  markFieldAsWorkerEdited,
  resolveConflictIntoDetails,
  sanitizeProvenanceMap,
} from "../src/voice/extractionHelpers.ts";
import { formatVoiceErrorMessage } from "../src/voice/voiceErrors.ts";

test("extractVoiceCaseDraft calls existing extract endpoint and preserves ApiError.caseData", async () => {
  const originalFetch = globalThis.fetch;
  const captured: Array<{ url: string; method: string; body: string }> = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured.push({
        url: String(input),
        method: init?.method ?? "GET",
        body: String(init?.body ?? ""),
      });
      if (captured.length === 1) {
        return new Response(
          JSON.stringify({
            draft: {
              id: "d1",
              extraction_status: "completed",
              llm_model: "gemini-3.6-flash",
              source_transcript_layer: "worker_edited_transcript",
            },
            case: { id: "c1", status: "draft", extraction_drafts: [{ id: "d1" }] },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          error_code: "rate_limited",
          detail: "Gemini quota or rate limit reached (HTTP 429).",
          retryable: true,
          case: { id: "c1", status: "draft", extraction_drafts: [{ id: "d1" }, { id: "d2" }] },
        }),
        { status: 429 }
      );
    }) as typeof fetch;

    const res = await extractVoiceCaseDraft("c1", "r1", {
      consent_granted: true,
      transcript_approved_by_worker: true,
      transcript_layer: "worker_edited_transcript",
    });
    assert.equal(captured[0].url, "/api/cases/c1/voice/r1/extract");
    assert.equal(captured[0].method, "POST");
    assert.deepEqual(JSON.parse(captured[0].body), {
      consent_granted: true,
      transcript_approved_by_worker: true,
      transcript_layer: "worker_edited_transcript",
    });
    assert.equal(res.draft.llm_model, "gemini-3.6-flash");

    await assert.rejects(
      () =>
        extractVoiceCaseDraft("c1", "r1", {
          consent_granted: true,
          transcript_approved_by_worker: true,
          transcript_layer: "raw_transcript",
        }),
      (err: unknown) => {
        assert(err instanceof ApiError);
        assert.equal(err.status, 429);
        assert.equal(err.errorCode, "rate_limited");
        assert.equal(err.caseData?.extraction_drafts.length, 2);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("extraction error mapping covers Gemini keyless, auth, rate limit, timeout, and schema errors", () => {
  assert.match(
    formatVoiceErrorMessage(new ApiError({ message: "k", status: 503, errorCode: "key_not_set" }), "extract"),
    /Gemini API key is not configured/i
  );
  assert.match(
    formatVoiceErrorMessage(new ApiError({ message: "a", status: 502, errorCode: "provider_auth_error" }), "extract"),
    /Gemini authentication failed/i
  );
  assert.match(
    formatVoiceErrorMessage(new ApiError({ message: "r", status: 429, errorCode: "rate_limited" }), "extract"),
    /Gemini.*429/i
  );
  assert.match(
    formatVoiceErrorMessage(new ApiError({ message: "t", status: 504, errorCode: "provider_timeout" }), "extract"),
    /Gemini timed out/i
  );
  assert.match(
    formatVoiceErrorMessage(new ApiError({ message: "", status: 502, errorCode: "schema_violation" }), "extract"),
    /structured response/i
  );
});

test("worker edits update provenance to worker_edited while conflict resolution preserves recording provenance", () => {
  const initialProv: Record<string, FieldProvenanceEntry> = {
    platform: {
      origin: "llm_extracted",
      source_quote: "Swiggy",
      voice_recording_id: "rec-1",
      transcript_layer: "worker_edited_transcript",
      value: "swiggy",
    },
    discrepancy_amount_inr: {
      origin: "llm_extracted",
      source_quote: "850 rupees",
      voice_recording_id: "rec-1",
      transcript_layer: "worker_edited_transcript",
      value: 850,
    },
  };

  const editedProv = markFieldAsWorkerEdited(initialProv, "discrepancy_amount_inr");
  assert.equal(editedProv.discrepancy_amount_inr.origin, "worker_edited");
  assert.equal(editedProv.discrepancy_amount_inr.source_quote, null);
  // Untouched AI field preserves original quote provenance
  assert.equal(editedProv.platform.origin, "llm_extracted");
  assert.equal(editedProv.platform.source_quote, "Swiggy");

  const sanitized = sanitizeProvenanceMap(editedProv);
  assert.ok(sanitized);
  assert.equal("value" in sanitized.platform, false);

  const details: PaymentDiscrepancyDetails = {
    platform: "swiggy",
    work_city: null,
    payout_cycle_raw: "this week",
    payout_cycle_start: null,
    payout_cycle_end: null,
    incentive_scheme_name: null,
    expected_amount_inr: null,
    received_amount_inr: null,
    discrepancy_amount_inr: 850,
    currency: "rupees",
    work_completed_summary: null,
    affected_order_or_trip_ids: null,
    prior_ticket_id: null,
    support_contact_summary: null,
    support_response_summary: null,
    issue_description: "Short payout",
  };

  const resolved = resolveConflictIntoDetails({
    details,
    provenance: editedProv,
    conflict: {
      field: "discrepancy_amount_inr",
      existing_value: 850,
      existing_provenance: initialProv.discrepancy_amount_inr,
      proposed_value: 1200,
      proposed_provenance: {
        origin: "llm_extracted",
        source_quote: "1200 rupees",
        voice_recording_id: "rec-2",
        transcript_layer: "worker_edited_transcript",
      },
    },
  });
  assert.equal(resolved.updatedDetails.discrepancy_amount_inr, 1200);
  assert.equal(resolved.updatedProvenance.discrepancy_amount_inr.voice_recording_id, "rec-2");
  assert.equal(resolved.updatedProvenance.discrepancy_amount_inr.source_quote, "1200 rupees");
});

test("rejected claims, unresolved conflicts, and missing/followup grouping behave accurately", () => {
  const recordings = [
    { id: "rec-1", recording_order: 1 },
    { id: "rec-2", recording_order: 2 },
  ] as VoiceRecording[];

  const drafts: ExtractionDraft[] = [
    {
      id: "d1",
      case_id: "c1",
      voice_recording_id: "rec-1",
      source_transcript_layer: "worker_edited_transcript",
      source_transcript_snapshot: "Swiggy 850 rupees",
      llm_provider: "gemini",
      llm_model: "gemini-3.6-flash",
      extraction_status: "completed",
      gemini_consent_granted: true,
      gemini_consented_at: "2026-11-28T00:00:00Z",
      extracted_fields: { platform: "swiggy", discrepancy_amount_inr: 850 },
      field_provenance: null,
      stripped_ungrounded_fields: {
        expected_amount_inr: {
          rejected_value: 5000,
          rejected_quote: "850 rupees",
          reason: "Numeric mismatch between value and quote.",
        },
      },
      conflict_suggestions: null,
      missing_fields: [],
      error_message: null,
      created_at: "2026-11-28T00:01:00Z",
    },
    {
      id: "d2",
      case_id: "c1",
      voice_recording_id: "rec-2",
      source_transcript_layer: "worker_edited_transcript",
      source_transcript_snapshot: "Actually 1200 rupees",
      llm_provider: "gemini",
      llm_model: "gemini-3.6-flash",
      extraction_status: "completed",
      gemini_consent_granted: true,
      gemini_consented_at: "2026-11-28T00:02:00Z",
      extracted_fields: { discrepancy_amount_inr: 1200 },
      field_provenance: null,
      stripped_ungrounded_fields: null,
      conflict_suggestions: {
        discrepancy_amount_inr: {
          field: "discrepancy_amount_inr",
          existing_value: 850,
          existing_provenance: null,
          proposed_value: 1200,
          proposed_provenance: null,
        },
      },
      missing_fields: [],
      error_message: null,
      created_at: "2026-11-28T00:02:00Z",
    },
  ];

  const rejected = collectLatestRejectedClaims(drafts, recordings);
  assert.equal(rejected.expected_amount_inr.claim.rejected_value, 5000);
  assert.equal(rejected.expected_amount_inr.recordingOrder, 1);

  const unresolvedBefore = collectUnresolvedConflicts(
    drafts,
    { discrepancy_amount_inr: 850 } as PaymentDiscrepancyDetails,
    recordings
  );
  assert.equal(unresolvedBefore.length, 1);
  assert.equal(unresolvedBefore[0].proposedRecordingOrder, 2);

  // Once worker applies 1200 into active draft details, conflict badge clears while drafts history remains
  const unresolvedAfter = collectUnresolvedConflicts(
    drafts,
    { discrepancy_amount_inr: 1200 } as PaymentDiscrepancyDetails,
    recordings
  );
  assert.equal(unresolvedAfter.length, 0);

  const grouped = groupMissingAndFollowupItems([
    { field: "expected_amount_inr", importance: "clarification_required", prompt: "Clarify expected amount" },
    { field: "work_city", importance: "helpful", prompt: "Which city?" },
    { field: "followup_question", importance: "followup", prompt: "Did you get a ticket ID?" },
  ]);
  assert.equal(grouped.clarifications.length, 1);
  assert.equal(grouped.missingFacts.length, 1);
  assert.equal(grouped.followupQuestions.length, 1);
});

test("missing-field helpers return exact worker-friendly questions without leaking internal variable names", () => {
  assert.equal(
    formatMissingFieldQuestion({ field: "incentive_scheme_name", prompt: "raw backend prompt" }),
    "What was the name of the incentive scheme or guarantee?"
  );
  assert.equal(
    formatMissingFieldQuestion({ field: "affected_order_or_trip_ids", prompt: "raw backend prompt" }),
    "Do you have any order IDs or trip IDs related to the missed payment?"
  );
  assert.equal(
    formatMissingFieldQuestion({ field: "support_contact_summary", prompt: "raw backend prompt" }),
    "Have you contacted platform support about this issue? If yes, when?"
  );
  assert.equal(
    formatMissingFieldQuestion({ field: "prior_ticket_id", prompt: "raw backend prompt" }),
    "Do you have a support ticket number?"
  );

  // Unknown snake_case backend field never leaks snake_case identifier even if prompt contains one
  const unknownQuestion = formatMissingFieldQuestion({
    field: "custom_internal_metric",
    prompt: "Please provide custom_internal_metric",
  });
  assert.doesNotMatch(unknownQuestion, /\b[a-z]+_[a-z0-9_]+\b/);
  assert.equal(formatHumanFieldLabel("incentive_scheme_name"), "Incentive Scheme or Guarantee");
  assert.equal(formatHumanFieldLabel("prior_ticket_id"), "Support Ticket Number");
});

function loadExtractionReviewSectionComponent() {
  const bundle = buildSync({
    entryPoints: [path.resolve("src/components/ExtractionReviewSection.tsx")],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    jsx: "automatic",
    external: ["react", "react/jsx-runtime", "react-dom", "react-dom/server"],
  });
  const mod = { exports: {} as { ExtractionReviewSection: React.ComponentType<Record<string, unknown>> } };
  const localRequire = createRequire(import.meta.url);
  const fn = new Function("require", "module", "exports", bundle.outputFiles[0].text);
  fn(localRequire, mod, mod.exports);
  return mod.exports.ExtractionReviewSection;
}

test("Case Review Missing / Unknown Case Details renders only missing fields with natural-language questions and no backend names", () => {
  const ExtractionReviewSection = loadExtractionReviewSectionComponent();

  const partialMissingCase = {
    id: "case-1",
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
      incentive_scheme_name: null,
      expected_amount_inr: null,
      received_amount_inr: null,
      discrepancy_amount_inr: 850,
      currency: "INR",
      work_completed_summary: "Eligible trips completed",
      affected_order_or_trip_ids: ["ORD-100"],
      prior_ticket_id: null,
      support_contact_summary: "Contacted support twice",
      support_response_summary: null,
      issue_description: "Weekly incentive not included",
    },
    field_provenance: null,
    confirmed_details: null,
    confirmed_at: null,
    worker_confirmation_note: null,
    missing_fields: [
      {
        field: "incentive_scheme_name",
        importance: "helpful",
        prompt: "What was the name or condition of the incentive/guarantee scheme?",
      },
      {
        field: "prior_ticket_id",
        importance: "helpful",
        prompt: "If you raised a support ticket, what is the ticket ID?",
      },
    ],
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
  } satisfies GrievanceCase;

  const partialHtml = renderToStaticMarkup(
    React.createElement(ExtractionReviewSection, {
      capabilities: null,
      selectedCase: partialMissingCase,
      dismissedConflictKeys: {},
      onDismissConflict: () => {},
      onApplyConflict: () => {},
    })
  );

  // Only the 2 actually missing fields are displayed with progress indicator
  assert.match(partialHtml, /Missing \/ Unknown Case Details/);
  assert.match(partialHtml, /0 of 2 details completed/);
  assert.match(partialHtml, /What was the name of the incentive scheme or guarantee\?/);
  assert.match(partialHtml, /Do you have a support ticket number\?/);
  assert.doesNotMatch(
    partialHtml,
    /Do you have any order IDs or trip IDs related to the missed payment\?/
  );
  assert.doesNotMatch(
    partialHtml,
    /Have you contacted platform support about this issue\? If yes, when\?/
  );

  // Also test when all 4 fields are missing + ensure zero backend variable names appear in visible UI text
  const allFourCase: GrievanceCase = {
    ...partialMissingCase,
    draft_details: {
      ...partialMissingCase.draft_details!,
      incentive_scheme_name: null,
      affected_order_or_trip_ids: null,
      support_contact_summary: null,
      prior_ticket_id: null,
    },
    missing_fields: [
      { field: "incentive_scheme_name", importance: "helpful", prompt: "" },
      { field: "affected_order_or_trip_ids", importance: "helpful", prompt: "" },
      { field: "support_contact_summary", importance: "helpful", prompt: "" },
      { field: "prior_ticket_id", importance: "helpful", prompt: "" },
    ],
  };

  const fullHtml = renderToStaticMarkup(
    React.createElement(ExtractionReviewSection, {
      capabilities: null,
      selectedCase: allFourCase,
      dismissedConflictKeys: {},
      onDismissConflict: () => {},
      onApplyConflict: () => {},
    })
  );

  assert.match(fullHtml, /Missing \/ Unknown Case Details/);
  assert.match(fullHtml, /0 of 4 details completed/);
  assert.match(fullHtml, /What was the name of the incentive scheme or guarantee\?/);
  assert.match(fullHtml, /Do you have any order IDs or trip IDs related to the missed payment\?/);
  assert.match(fullHtml, /Have you contacted platform support about this issue\? If yes, when\?/);
  assert.match(fullHtml, /Do you have a support ticket number\?/);

  const visibleText = fullHtml.replace(/<[^>]+>/g, " ");
  for (const forbidden of [
    "incentive_scheme_name",
    "affected_order_or_trip_ids",
    "support_contact_summary",
    "prior_ticket_id",
    "(helpful)",
    "(important)",
  ]) {
    assert.equal(visibleText.includes(forbidden), false, `Forbidden internal name leaked in UI text: ${forbidden}`);
  }

  // Ensure ExtractionReviewSection source also never prints <code>{m.field}</code> or <code>{item.field}</code>
  const componentSource = fs.readFileSync(
    path.resolve("src/components/ExtractionReviewSection.tsx"),
    "utf8"
  );
  assert.doesNotMatch(componentSource, /<code>\s*\{(m|item|rc)\.field\}\s*<\/code>/);
});

