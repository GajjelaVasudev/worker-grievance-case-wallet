import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { buildSync } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { GrievanceCase } from "../src/api/client.ts";
import {
  buildExternalSubmissionPayload,
  buildOutcomeMilestonePayload,
  describeTimelineEvent,
  getSubmissionChannelOptions,
  isPostSubmissionActiveStatus,
  OUTCOME_OPTIONS,
} from "../src/voice/postSubmissionHelpers.ts";
import {
  buildLocationSearchForState,
  createSingleFlightLock,
  parseNavigationFromLocationSearch,
} from "../src/voice/workflowNavigation.ts";

function makeCase(overrides: Partial<GrievanceCase> = {}): GrievanceCase {
  return {
    id: "case-post-1",
    case_code: "WGW-2026-0099",
    worker_id: "worker-local",
    category: "payment_discrepancy",
    platform: "swiggy",
    jurisdiction_state: null,
    status: "confirmed",
    summary_title: "Missing weekend incentive",
    draft_details: {
      platform: "swiggy",
      work_city: "Bengaluru",
      payout_cycle_raw: "10-16 Nov",
      payout_cycle_start: null,
      payout_cycle_end: null,
      incentive_scheme_name: "Weekend Bonus",
      expected_amount_inr: 1200,
      received_amount_inr: 850,
      discrepancy_amount_inr: 350,
      currency: "INR",
      work_completed_summary: "18 deliveries completed",
      affected_order_or_trip_ids: ["ORD-1"],
      prior_ticket_id: null,
      support_contact_summary: null,
      support_response_summary: null,
      issue_description: "Surge bonus shortfall of Rs 350.",
    },
    field_provenance: {},
    confirmed_details: {
      platform: "swiggy",
      work_city: "Bengaluru",
      payout_cycle_raw: "10-16 Nov",
      payout_cycle_start: null,
      payout_cycle_end: null,
      incentive_scheme_name: "Weekend Bonus",
      expected_amount_inr: 1200,
      received_amount_inr: 850,
      discrepancy_amount_inr: 350,
      currency: "INR",
      work_completed_summary: "18 deliveries completed",
      affected_order_or_trip_ids: ["ORD-1"],
      prior_ticket_id: null,
      support_contact_summary: null,
      support_response_summary: null,
      issue_description: "Surge bonus shortfall of Rs 350.",
    },
    confirmed_at: "2026-11-18T10:00:00Z",
    worker_confirmation_note: "Checked app earnings.",
    missing_fields: [],
    evidence_items: [
      {
        id: "ev-1",
        case_id: "case-post-1",
        evidence_category: "payout_summary",
        original_filename: "payout_nov16.png",
        mime_type: "image/png",
        size_bytes: 2048,
        sha256_hash: "abc123",
        worker_note: "Earnings screen",
        uploaded_at: "2026-11-18T10:05:00Z",
      },
    ],
    evidence_checklist: {
      category: "payment_discrepancy",
      supported: true,
      items: [],
      essential_total: 2,
      essential_uploaded: 1,
      essential_missing: 1,
      helpful_total: 2,
      helpful_uploaded: 0,
      helpful_missing: 2,
      ready_for_escalation: false,
    },
    routing: {
      route_status: "requires_verification",
      status_message: "Route requires verification",
      reason: "No verified platform route is recorded for platform 'swiggy'.",
      platform_channels: [],
      statutory_channels: [
        {
          id: "india_samadhan_labour_portal",
          platform: "statutory",
          category: "payment_discrepancy",
          jurisdiction: "national",
          tier: "tier_3_statutory",
          channel_name: "SAMADHAN Portal (Ministry of Labour & Employment, Govt. of India)",
          contact_type: "portal_url",
          contact_value: "https://samadhan.labour.gov.in",
          instructions: "Official central government portal.",
          expected_sla_days: null,
          verification_status: "verified",
          source_url: "https://samadhan.labour.gov.in",
          what_source_confirms: "Official Ministry portal for industrial/wage disputes.",
          last_verified_at: "2026-11-27",
          disclaimer_text: "Does not establish statutory eligibility for gig workers.",
        },
      ],
    },
    voice_recordings: [],
    extraction_drafts: [],
    timeline: [
      {
        id: "t1",
        event_type: "case_created",
        event_source: "system",
        title: "Case created",
        notes: null,
        external_reference_id: null,
        routing_channel_id: null,
        linked_evidence_ids: null,
        snapshot_payload: null,
        occurred_at: "2026-11-18T09:50:00Z",
        created_at: "2026-11-18T09:50:00Z",
      },
      {
        id: "t2",
        event_type: "case_confirmed",
        event_source: "system",
        title: "Worker reviewed and confirmed case details",
        notes: "Checked app earnings.",
        external_reference_id: null,
        routing_channel_id: null,
        linked_evidence_ids: null,
        snapshot_payload: null,
        occurred_at: "2026-11-18T10:00:00Z",
        created_at: "2026-11-18T10:00:00Z",
      },
    ],
    created_at: "2026-11-18T09:50:00Z",
    updated_at: "2026-11-18T10:05:00Z",
    ...overrides,
  };
}

function loadViewComponent(relPath: string, exportName: string) {
  const bundle = buildSync({
    entryPoints: [path.resolve(relPath)],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    jsx: "automatic",
    external: ["react", "react/jsx-runtime", "react-dom", "react-dom/server"],
  });
  const mod = { exports: {} as Record<string, React.ComponentType<Record<string, unknown>>> };
  const localRequire = createRequire(import.meta.url);
  const fn = new Function("require", "module", "exports", bundle.outputFiles[0].text);
  fn(localRequire, mod, mod.exports);
  return mod.exports[exportName];
}

test("RoutingNextStepsView preserves verification caveats, portal links, and never auto-submits on link click", () => {
  const RoutingNextStepsView = loadViewComponent(
    "src/components/RoutingNextStepsView.tsx",
    "RoutingNextStepsView"
  );
  const sampleCase = makeCase();

  const html = renderToStaticMarkup(
    React.createElement(RoutingNextStepsView, {
      selectedCase: sampleCase,
      onStartRecordSubmission: () => {},
      onOpenEvidence: () => {},
      onOpenTimeline: () => {},
    })
  );

  assert.match(html, /Requires Verification/);
  assert.match(html, /Swiggy Partner Support/);
  assert.match(html, /https:\/\/samadhan\.labour\.gov\.in/);
  assert.match(html, /Open External Portal/);
  assert.match(html, /Opening an external link never auto-submits your case/);
  assert.match(html, /I Have Submitted Externally/);

  // External anchor tag opens link without firing submission API calls
  const routingSource = fs.readFileSync(
    path.resolve("src/components/RoutingNextStepsView.tsx"),
    "utf8"
  );
  assert.doesNotMatch(routingSource, /appendMilestone/);
});

test("Record external submission builder attaches channel, occurred_at, ticket ref, notes, and evidence IDs", () => {
  const confirmedCase = makeCase();
  const options = getSubmissionChannelOptions(confirmedCase);
  assert.equal(options[0].id, "worker_verified_platform_support");
  assert.equal(options[1].id, "india_samadhan_labour_portal");

  // With evidence -> evidence_backed_submission
  const withEvidence = buildExternalSubmissionPayload({
    selectedCase: confirmedCase,
    channelId: "india_samadhan_labour_portal",
    submittedAtLocal: "2026-11-20T14:30",
    referenceId: "SAM-2026-091",
    notes: "Submitted PDF packet online.",
    linkedEvidenceIds: ["ev-1"],
  });
  assert.equal(withEvidence.ok, true);
  if (withEvidence.ok) {
    assert.equal(withEvidence.payload.event_type, "evidence_backed_submission");
    assert.equal(withEvidence.payload.routing_channel_id, "india_samadhan_labour_portal");
    assert.equal(withEvidence.payload.external_reference_id, "SAM-2026-091");
    assert.deepEqual(withEvidence.payload.linked_evidence_ids, ["ev-1"]);
    assert.ok(withEvidence.payload.occurred_at);
  }

  // Without evidence -> worker_reported_submission
  const withoutEvidence = buildExternalSubmissionPayload({
    selectedCase: confirmedCase,
    channelId: "worker_verified_platform_support",
    submittedAtLocal: "2026-11-20T14:30",
    referenceId: "",
    notes: "Raised ticket inside partner app.",
    linkedEvidenceIds: [],
  });
  assert.equal(withoutEvidence.ok, true);
  if (withoutEvidence.ok) {
    assert.equal(withoutEvidence.payload.event_type, "worker_reported_submission");
    assert.equal(withoutEvidence.payload.linked_evidence_ids, null);
  }

  // Draft cases cannot log external submissions
  const draftBlocked = buildExternalSubmissionPayload({
    selectedCase: makeCase({ status: "draft" }),
    channelId: "india_samadhan_labour_portal",
    submittedAtLocal: "2026-11-20T14:30",
    referenceId: "",
    notes: "",
    linkedEvidenceIds: [],
  });
  assert.equal(draftBlocked.ok, false);
});

test("RecordOutcomeView supports strictly the 4 approved outcomes (never 'No Response') and keeps unresolved cases open", () => {
  assert.deepEqual(
    OUTCOME_OPTIONS.map((o) => o.value),
    ["resolved", "partially_resolved", "rejected", "unresolved"]
  );
  assert.equal(
    OUTCOME_OPTIONS.some((o) => /no response/i.test(o.label)),
    false,
    "No Response must never be offered as an outcome"
  );

  const sampleCase = makeCase();
  const partialPayload = buildOutcomeMilestonePayload({
    selectedCase: sampleCase,
    outcome: "partially_resolved",
    amountRecoveredRaw: "250",
    whatHappened: "Hub credited Rs 250 goodwill payment.",
    unresolvedSummary: "Remaining Rs 100 surge unpaid.",
    referenceId: "UTR-9988",
    linkedEvidenceIds: ["ev-1"],
  });
  assert.equal(partialPayload.ok, true);
  if (partialPayload.ok) {
    assert.equal(partialPayload.payload.event_type, "outcome_reported");
    assert.equal(partialPayload.payload.outcome, "partially_resolved");
    assert.equal(partialPayload.payload.amount_recovered_inr, 250);
    assert.equal(partialPayload.payload.remaining_dispute_inr, 100);
    assert.equal(partialPayload.payload.unresolved_summary, "Remaining Rs 100 surge unpaid.");
    assert.deepEqual(partialPayload.payload.linked_evidence_ids, ["ev-1"]);
  }

  const RecordOutcomeView = loadViewComponent(
    "src/components/RecordOutcomeView.tsx",
    "RecordOutcomeView"
  );
  const html = renderToStaticMarkup(
    React.createElement(RecordOutcomeView, {
      selectedCase: sampleCase,
      submitting: false,
      onSaveOutcome: async () => true,
      onCancelToTimeline: () => {},
      onManageEvidence: () => {},
    })
  );
  assert.match(html, /outcome-option-resolved/);
  assert.match(html, /outcome-option-partially_resolved/);
  assert.match(html, /outcome-option-rejected/);
  assert.match(html, /outcome-option-unresolved/);
  assert.doesNotMatch(html, /No Response/);
  assert.match(html, /Unresolved or rejected cases remain open for continued follow-ups/i);
});

test("Timeline distinguishes system-recorded, evidence-backed, worker-reported, follow-up, escalation, and outcomes cleanly", () => {
  const sysMeta = describeTimelineEvent({
    id: "1",
    event_type: "case_confirmed",
    event_source: "system",
    title: "Confirmed",
    notes: null,
    external_reference_id: null,
    routing_channel_id: null,
    linked_evidence_ids: null,
    snapshot_payload: null,
    occurred_at: "2026-11-20T00:00:00Z",
    created_at: "2026-11-20T00:00:00Z",
  });
  assert.equal(sysMeta.badgeText, "System-recorded");

  const evSubMeta = describeTimelineEvent({
    id: "2",
    event_type: "evidence_backed_submission",
    event_source: "worker",
    title: "Submitted",
    notes: null,
    external_reference_id: null,
    routing_channel_id: null,
    linked_evidence_ids: ["ev-1"],
    snapshot_payload: null,
    occurred_at: "2026-11-20T00:00:00Z",
    created_at: "2026-11-20T00:00:00Z",
  });
  assert.equal(evSubMeta.badgeText, "Evidence-backed submission");
  assert.match(evSubMeta.disclaimer ?? "", /does not confirm official platform receipt/i);

  const workerSubMeta = describeTimelineEvent({
    id: "3",
    event_type: "worker_reported_submission",
    event_source: "worker",
    title: "Submitted",
    notes: null,
    external_reference_id: null,
    routing_channel_id: null,
    linked_evidence_ids: null,
    snapshot_payload: null,
    occurred_at: "2026-11-20T00:00:00Z",
    created_at: "2026-11-20T00:00:00Z",
  });
  assert.equal(workerSubMeta.badgeText, "Worker-reported submission");
  assert.match(workerSubMeta.disclaimer ?? "", /Does not verify submission or platform receipt/i);

  const followMeta = describeTimelineEvent({
    id: "4",
    event_type: "follow_up_reported",
    event_source: "worker",
    title: "Followed up",
    notes: null,
    external_reference_id: null,
    routing_channel_id: null,
    linked_evidence_ids: null,
    snapshot_payload: null,
    occurred_at: "2026-11-20T00:00:00Z",
    created_at: "2026-11-20T00:00:00Z",
  });
  assert.equal(followMeta.badgeText, "Worker follow-up");

  const CaseDetailsTimelineView = loadViewComponent(
    "src/components/CaseDetailsTimelineView.tsx",
    "CaseDetailsTimelineView"
  );
  const timelineHtml = renderToStaticMarkup(
    React.createElement(CaseDetailsTimelineView, {
      selectedCase: makeCase({ status: "unresolved" }),
      submittingMilestone: false,
      onAppendMilestonePayload: async () => true,
      onOpenRouting: () => {},
      onOpenRecordSubmission: () => {},
      onOpenRecordOutcome: () => {},
      onOpenEvidence: () => {},
      onOpenReview: () => {},
    })
  );
  assert.match(timelineHtml, /2 Events/);
  assert.match(timelineHtml, /timeline-add-update-btn/);
  assert.match(timelineHtml, /timeline-record-outcome-btn/);
});

test("Refresh & reopen URLs restore post-submission screens cleanly with same case ID and duplicate protection", async () => {
  const cases = [{ id: "case-post-1" }];
  for (const view of ["routing", "submit_external", "details", "record_outcome"] as const) {
    const query = buildLocationSearchForState({ view, caseId: "case-post-1" });
    const parsed = parseNavigationFromLocationSearch(query, cases);
    assert.equal(parsed.view, view);
    assert.equal(parsed.caseId, "case-post-1");
  }

  assert.equal(isPostSubmissionActiveStatus("draft"), false);
  assert.equal(isPostSubmissionActiveStatus("confirmed"), false);
  assert.equal(isPostSubmissionActiveStatus("submission_with_evidence"), true);
  assert.equal(isPostSubmissionActiveStatus("follow_up_reported"), true);
  assert.equal(isPostSubmissionActiveStatus("unresolved"), true);
  assert.equal(isPostSubmissionActiveStatus("rejected"), true);
  assert.equal(isPostSubmissionActiveStatus("resolved"), true);

  // Single-flight milestone lock prevents duplicate submissions
  const lock = createSingleFlightLock();
  let count = 0;
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const first = lock.run(async () => {
    count += 1;
    await gate;
    return true;
  });
  const second = await lock.run(async () => {
    count += 1;
    return true;
  });
  assert.deepEqual(second, { executed: false });
  assert.equal(count, 1);
  release();
  await first;
});
