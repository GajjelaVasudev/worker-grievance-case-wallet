import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { buildSync } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { GrievanceCase, PaymentDiscrepancyDetails } from "../src/api/client.ts";
import {
  applyFieldDictationEventToUiState,
  applyMissingDetailValueToPayload,
  computeMissingDetailsProgress,
  createFieldDictationController,
  type FieldDictationEvent,
  type FieldDictationUiState,
  mergeTrackedMissingFields,
} from "../src/voice/fieldDictation.ts";
import { createMicCoordinator } from "../src/voice/micCoordinator.ts";
import type {
  SpeechRecognitionConstructor,
  SpeechRecognitionLike,
} from "../src/voice/voiceCommands.ts";

function makeBaseDetails(
  overrides: Partial<PaymentDiscrepancyDetails> = {}
): PaymentDiscrepancyDetails {
  return {
    platform: "swiggy",
    work_city: "Bengaluru",
    payout_cycle_raw: "this week",
    payout_cycle_start: null,
    payout_cycle_end: null,
    incentive_scheme_name: null,
    expected_amount_inr: 3000,
    received_amount_inr: 2150,
    discrepancy_amount_inr: 850,
    currency: "INR",
    work_completed_summary: "Completed all eligible orders",
    affected_order_or_trip_ids: null,
    prior_ticket_id: null,
    support_contact_summary: null,
    support_response_summary: null,
    issue_description: "Incentive missing",
    ...overrides,
  };
}

function makeCase(overrides: Partial<GrievanceCase> = {}): GrievanceCase {
  return {
    id: "case-missing-1",
    case_code: "WGW-2026-0042",
    worker_id: "worker-local",
    category: "payment_discrepancy",
    platform: "swiggy",
    jurisdiction_state: null,
    status: "draft",
    summary_title: "Short incentive payout",
    draft_details: makeBaseDetails(),
    field_provenance: {},
    confirmed_details: null,
    confirmed_at: null,
    worker_confirmation_note: null,
    missing_fields: [
      { field: "incentive_scheme_name", importance: "helpful", prompt: "" },
      { field: "affected_order_or_trip_ids", importance: "helpful", prompt: "" },
      { field: "support_contact_summary", importance: "helpful", prompt: "" },
      { field: "prior_ticket_id", importance: "helpful", prompt: "" },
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
    ...overrides,
  };
}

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

test("progress tracking counts completed vs missing items accurately and preserves completed items", () => {
  const initialMissing = makeCase().missing_fields;
  const tracked = mergeTrackedMissingFields([], initialMissing);
  assert.equal(tracked.length, 4);

  const zeroProgress = computeMissingDetailsProgress({
    trackedItems: tracked,
    details: makeBaseDetails(),
    platform: "swiggy",
  });
  assert.equal(zeroProgress.label, "0 of 4 details completed");
  assert.equal(zeroProgress.percent, 0);

  // Worker answers 2 of 4 details; backend updates missing_fields to just the remaining 2
  const updatedDetails = makeBaseDetails({
    incentive_scheme_name: "Weekend Bonus Guarantee",
    prior_ticket_id: "TCK-991",
  });
  const afterSaveTracked = mergeTrackedMissingFields(tracked, [
    { field: "affected_order_or_trip_ids", importance: "helpful", prompt: "" },
    { field: "support_contact_summary", importance: "helpful", prompt: "" },
  ]);
  assert.equal(afterSaveTracked.length, 4);

  const halfProgress = computeMissingDetailsProgress({
    trackedItems: afterSaveTracked,
    details: updatedDetails,
    platform: "swiggy",
  });
  assert.equal(halfProgress.completed, 2);
  assert.equal(halfProgress.total, 4);
  assert.equal(halfProgress.label, "2 of 4 details completed");
  assert.equal(halfProgress.percent, 50);

  // If 4 of 4 are filled, progress reaches 100%
  const fullDetails = makeBaseDetails({
    incentive_scheme_name: "Weekend Bonus",
    affected_order_or_trip_ids: ["ORD-1", "ORD-2"],
    support_contact_summary: "Called Monday morning",
    prior_ticket_id: "TCK-991",
  });
  const fullProgress = computeMissingDetailsProgress({
    trackedItems: afterSaveTracked,
    details: fullDetails,
    platform: "swiggy",
  });
  assert.equal(fullProgress.label, "4 of 4 details completed");
  assert.equal(fullProgress.percent, 100);
});

test("Case Review UI highlights missing vs completed cards, renders mic buttons, and shows unsupported fallback", () => {
  const ExtractionReviewSection = loadExtractionReviewSectionComponent();

  // Partial completion: 2 answered already, 2 still missing -> only those 2 show as Missing / Unknown
  const caseWithTwoMissing = makeCase({
    draft_details: makeBaseDetails({
      incentive_scheme_name: "Monsoon Bonus",
      prior_ticket_id: "TCK-104",
    }),
    missing_fields: [
      { field: "affected_order_or_trip_ids", importance: "helpful", prompt: "" },
      { field: "support_contact_summary", importance: "helpful", prompt: "" },
    ],
  });

  const htmlMissing = renderToStaticMarkup(
    React.createElement(ExtractionReviewSection, {
      capabilities: null,
      selectedCase: caseWithTwoMissing,
      dismissedConflictKeys: {},
      onDismissConflict: () => {},
      onApplyConflict: () => {},
      onSaveMissingDetail: async () => ({ ok: true }),
    })
  );

  assert.match(htmlMissing, /data-testid="missing-details-progress"[^>]*>.*0 of 2 details completed/);
  assert.match(htmlMissing, /data-testid="missing-detail-card-affected_order_or_trip_ids"/);
  assert.match(htmlMissing, /data-testid="missing-detail-status-affected_order_or_trip_ids"[^>]*>.*Missing \/ Unknown/);
  assert.match(htmlMissing, /data-testid="dictate-btn-affected_order_or_trip_ids"/);
  assert.match(htmlMissing, /data-testid="save-missing-btn-affected_order_or_trip_ids"/);
  // Node test runtime has no SpeechRecognition: fallback banner must render without crashing
  assert.match(htmlMissing, /data-testid="missing-details-speech-unsupported"/);

  // Completed case when tracked items already have answers saved (simulated post-confirmation view)
  const confirmedCompletedCase = makeCase({
    status: "confirmed",
    confirmed_at: "2026-11-30T01:00:00Z",
    confirmed_details: makeBaseDetails({
      incentive_scheme_name: "Monsoon Bonus",
    }),
    missing_fields: [
      // Even if a single remaining helpful item was missing on draft, confirm remained unblocked;
      // completed state renders cleanly when details exist on a tracked field
      { field: "prior_ticket_id", importance: "helpful", prompt: "" },
    ],
  });
  const htmlConfirmed = renderToStaticMarkup(
    React.createElement(ExtractionReviewSection, {
      capabilities: null,
      selectedCase: confirmedCompletedCase,
      dismissedConflictKeys: {},
      onDismissConflict: () => {},
      onApplyConflict: () => {},
    })
  );
  assert.match(htmlConfirmed, /Optional missing details do not block confirming your case/);
});

test("MicCoordinator enforces strict handover and mutual exclusion between voice_nav, field_dictation, and recorders", async () => {
  const coordinator = createMicCoordinator();

  // 1. Voice nav holds mic -> field dictation fails safely if VoiceNav doesn't release
  assert.deepEqual(coordinator.tryAcquireVoiceNav(), { ok: true });
  coordinator.registerVoiceNavReleaser(async () => false);
  const blockedDictation = await coordinator.acquireForFieldDictation();
  assert.equal(blockedDictation.ok, false);
  assert.match(blockedDictation.reason, /did not confirm microphone release/i);
  assert.equal(coordinator.getOwner(), "voice_nav");

  // 2. Clean handover from voice_nav -> field_dictation when SpeechRecognition onend releases
  coordinator.registerVoiceNavReleaser(async () => {
    await new Promise((r) => setTimeout(r, 5));
    coordinator.release("voice_nav");
    return true;
  });
  const okDictation = await coordinator.acquireForFieldDictation();
  assert.deepEqual(okDictation, { ok: true });
  assert.equal(coordinator.getOwner(), "field_dictation");

  // 3. While field_dictation holds mic, voice_nav cannot start simultaneously
  const blockedVoiceNav = coordinator.tryAcquireVoiceNav();
  assert.equal(blockedVoiceNav.ok, false);
  assert.match(blockedVoiceNav.reason, /dictation/i);

  // 4. Case recorder waits cleanly for field_dictation release before starting MediaRecorder
  coordinator.registerFieldDictationReleaser(async () => {
    await new Promise((r) => setTimeout(r, 5));
    coordinator.release("field_dictation");
    return true;
  });
  const okRecorder = await coordinator.acquireForRecorder("case_recorder");
  assert.deepEqual(okRecorder, { ok: true });
  assert.equal(coordinator.getOwner(), "case_recorder");

  // 5. While recording, field dictation is blocked with manual fallback notice
  const blockedDuringRecording = await coordinator.acquireForFieldDictation();
  assert.equal(blockedDuringRecording.ok, false);
  assert.match(blockedDuringRecording.reason, /type your answer manually/i);
});

test("field dictation controller populates ephemeral input text, handles errors/empty/cancel, and releases mic", async () => {
  const coordinator = createMicCoordinator();
  const events: FieldDictationEvent[] = [];
  const instances: Array<{
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: SpeechRecognitionLike["onresult"];
    onerror: SpeechRecognitionLike["onerror"];
    onend: SpeechRecognitionLike["onend"];
    stopped: boolean;
    aborted: boolean;
  }> = [];

  const FakeSpeechCtor = class implements SpeechRecognitionLike {
    lang = "";
    continuous = true;
    interimResults = true;
    maxAlternatives = 1;
    onresult: SpeechRecognitionLike["onresult"] = null;
    onerror: SpeechRecognitionLike["onerror"] = null;
    onend: SpeechRecognitionLike["onend"] = null;
    stopped = false;
    aborted = false;
    constructor() {
      instances.push(this);
    }
    start() {}
    stop() {
      this.stopped = true;
      this.onend?.();
    }
    abort() {
      this.aborted = true;
      this.onend?.();
    }
  } as unknown as SpeechRecognitionConstructor;

  const controller = createFieldDictationController({
    micCoordinator: coordinator,
    onEvent: (ev) => events.push(ev),
    getSpeechCtor: () => FakeSpeechCtor,
  });

  // Start dictation on prior_ticket_id
  assert.equal(controller.isSupported(), true);
  const started = await controller.startForField("prior_ticket_id");
  assert.equal(started, true);
  assert.equal(coordinator.getOwner(), "field_dictation");
  assert.equal(instances[0].lang, "en-IN");
  assert.equal(instances[0].continuous, false);
  assert.equal(instances[0].interimResults, false);

  // Produce recognized speech + trigger onend
  instances[0].onresult?.({
    resultIndex: 0,
    results: {
      length: 1,
      0: { isFinal: true, length: 1, 0: { transcript: "TCK 4488" } },
    },
  });
  instances[0].onend?.();

  assert.equal(coordinator.getOwner(), "none");
  assert.equal(controller.getActiveField(), null);
  assert.ok(events.some((e) => e.type === "recognized" && e.fieldName === "prior_ticket_id" && e.text === "TCK 4488"));

  // Empty result emits empty_result notice cleanly and releases mic on end
  await controller.startForField("incentive_scheme_name");
  instances[1].onresult?.({
    resultIndex: 0,
    results: {
      length: 1,
      0: { isFinal: true, length: 1, 0: { transcript: "   " } },
    },
  });
  instances[1].onend?.();
  assert.ok(events.some((e) => e.type === "empty_result" && e.fieldName === "incentive_scheme_name"));
  assert.equal(coordinator.getOwner(), "none");

  // Recognition permission denied error emits friendly fallback error & releases mic
  await controller.startForField("support_contact_summary");
  instances[2].onerror?.({ error: "not-allowed" });
  instances[2].onend?.();
  assert.ok(
    events.some(
      (e) =>
        e.type === "error" &&
        e.fieldName === "support_contact_summary" &&
        /permission was denied/i.test(e.message)
    )
  );
  assert.equal(coordinator.getOwner(), "none");

  // Cancellation stops cleanly and releases coordinator
  await controller.startForField("affected_order_or_trip_ids");
  assert.equal(coordinator.getOwner(), "field_dictation");
  const stoppedOk = await controller.stop();
  assert.equal(stoppedOk, true);
  assert.equal(instances[3].stopped, true);
  assert.equal(coordinator.getOwner(), "none");

  // Unsupported browser fails gracefully without touching mic
  const unsupportedController = createFieldDictationController({
    micCoordinator: coordinator,
    onEvent: (ev) => events.push(ev),
    getSpeechCtor: () => null,
  });
  assert.equal(unsupportedController.isSupported(), false);
  assert.equal(await unsupportedController.startForField("prior_ticket_id"), false);
  assert.ok(
    events.some((e) => e.type === "error" && /unavailable in this browser/i.test(e.message))
  );
  assert.equal(coordinator.getOwner(), "none");
});

test("applyMissingDetailValueToPayload parses order IDs, validates numbers, and records worker_input provenance", () => {
  const orderResult = applyMissingDetailValueToPayload({
    details: makeBaseDetails(),
    platform: "swiggy",
    fieldName: "affected_order_or_trip_ids",
    rawInput: "ORD-101, ORD-102",
    provenance: {},
  });
  assert.equal(orderResult.ok, true);
  if (orderResult.ok) {
    assert.deepEqual(orderResult.updatedDetails.affected_order_or_trip_ids, ["ORD-101", "ORD-102"]);
    assert.equal(orderResult.updatedProvenance.affected_order_or_trip_ids.origin, "worker_input");
  }

  const badNum = applyMissingDetailValueToPayload({
    details: makeBaseDetails(),
    platform: "swiggy",
    fieldName: "expected_amount_inr",
    rawInput: "-50",
    provenance: {},
  });
  assert.equal(badNum.ok, false);

  const clearedResult = applyMissingDetailValueToPayload({
    details: makeBaseDetails({ prior_ticket_id: "TCK-1" }),
    platform: "swiggy",
    fieldName: "prior_ticket_id",
    rawInput: "   ",
    provenance: {
      prior_ticket_id: {
        origin: "worker_input",
        source_quote: null,
        voice_recording_id: null,
        transcript_layer: null,
      },
    },
  });
  assert.equal(clearedResult.ok, true);
  if (clearedResult.ok) {
    assert.equal(clearedResult.updatedDetails.prior_ticket_id, null);
    assert.equal(clearedResult.updatedProvenance.prior_ticket_id, undefined);
  }
});

interface MockRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: SpeechRecognitionLike["onresult"];
  onerror: SpeechRecognitionLike["onerror"];
  onend: SpeechRecognitionLike["onend"];
  started: boolean;
  stopped: boolean;
  aborted: boolean;
}

function createMockSpeechHarness(options: { autoEndOnStop?: boolean } = {}) {
  const { autoEndOnStop = true } = options;
  const instances: MockRecognitionInstance[] = [];

  const SpeechCtor = class implements SpeechRecognitionLike {
    lang = "";
    continuous = true;
    interimResults = true;
    maxAlternatives = 1;
    onresult: SpeechRecognitionLike["onresult"] = null;
    onerror: SpeechRecognitionLike["onerror"] = null;
    onend: SpeechRecognitionLike["onend"] = null;
    started = false;
    stopped = false;
    aborted = false;
    constructor() {
      instances.push(this);
    }
    start() {
      this.started = true;
    }
    stop() {
      this.stopped = true;
      if (autoEndOnStop) {
        this.onend?.();
      }
    }
    abort() {
      this.aborted = true;
      if (autoEndOnStop) {
        this.onend?.();
      }
    }
  } as unknown as SpeechRecognitionConstructor;

  return { SpeechCtor, instances };
}

function initialDictationUi(): FieldDictationUiState {
  return {
    listeningField: null,
    draftValues: {},
    dictatedPendingReview: {},
    fieldErrors: {},
    fieldNotices: {},
  };
}

function emitSpeechResult(instance: MockRecognitionInstance, transcript: string) {
  instance.onresult?.({
    resultIndex: 0,
    results: {
      length: 1,
      0: { isFinal: true, length: 1, 0: { transcript } },
    },
  });
}

test("Start -> Speak -> Stop -> Speak on intermediate and final questions resets Stop button and retains editable answer", async () => {
  const coordinator = createMicCoordinator();
  const { SpeechCtor, instances } = createMockSpeechHarness();
  let ui = initialDictationUi();

  const controller = createFieldDictationController({
    micCoordinator: coordinator,
    onEvent: (ev) => {
      ui = applyFieldDictationEventToUiState(ui, ev);
    },
    getSpeechCtor: () => SpeechCtor,
  });

  // Intermediate question: incentive_scheme_name
  assert.equal(await controller.startForField("incentive_scheme_name"), true);
  assert.equal(ui.listeningField, "incentive_scheme_name");

  emitSpeechResult(instances[0], "Rain Surge Guarantee");
  assert.equal(ui.draftValues.incentive_scheme_name, "Rain Surge Guarantee");
  assert.equal(ui.dictatedPendingReview.incentive_scheme_name, true);

  // Stop while active -> button returns to Speak immediately and answer stays retained
  assert.equal(await controller.stop(false, "incentive_scheme_name"), true);
  assert.equal(ui.listeningField, null);
  assert.equal(controller.getActiveField(), null);
  assert.equal(coordinator.getOwner(), "none");
  assert.equal(ui.draftValues.incentive_scheme_name, "Rain Surge Guarantee");

  // Worker can edit retained answer manually
  ui = {
    ...ui,
    draftValues: { ...ui.draftValues, incentive_scheme_name: "Rain Surge Guarantee v2" },
    dictatedPendingReview: { ...ui.dictatedPendingReview, incentive_scheme_name: false },
  };
  assert.equal(ui.draftValues.incentive_scheme_name, "Rain Surge Guarantee v2");

  // Final question: prior_ticket_id -> Speak -> answer -> natural onend BEFORE Stop click, then Stop click
  assert.equal(await controller.startForField("prior_ticket_id"), true);
  assert.equal(ui.listeningField, "prior_ticket_id");

  emitSpeechResult(instances[1], "TCK-9910");
  // Natural onend fires first (standard SpeechRecognition continuous=false behavior)
  instances[1].onend?.();
  assert.equal(ui.listeningField, null);
  assert.equal(ui.draftValues.prior_ticket_id, "TCK-9910");
  assert.match(ui.fieldNotices.prior_ticket_id, /Speech captured/i);

  // Explicit Stop click on final question also leaves UI cleanly on Speak
  assert.equal(await controller.stop(false, "prior_ticket_id"), true);
  assert.equal(ui.listeningField, null);
  assert.equal(coordinator.getOwner(), "none");

  // Second Start -> Speak -> Stop directly on final question without prior natural onend
  assert.equal(await controller.startForField("prior_ticket_id"), true);
  assert.equal(ui.listeningField, "prior_ticket_id");
  emitSpeechResult(instances[2], "ALT-2");
  assert.equal(await controller.stop(false, "prior_ticket_id"), true);
  assert.equal(ui.listeningField, null);
  assert.equal(ui.draftValues.prior_ticket_id, "TCK-9910 ALT-2");
});

test("Recognition errors and permission denial reset Stop button and allow retrying without stuck release", async () => {
  const coordinator = createMicCoordinator();
  const { SpeechCtor, instances } = createMockSpeechHarness();
  let ui = initialDictationUi();

  const controller = createFieldDictationController({
    micCoordinator: coordinator,
    onEvent: (ev) => {
      ui = applyFieldDictationEventToUiState(ui, ev);
    },
    getSpeechCtor: () => SpeechCtor,
  });

  // Error even if browser has not fired onend yet
  assert.equal(await controller.startForField("support_contact_summary"), true);
  assert.equal(ui.listeningField, "support_contact_summary");
  instances[0].onerror?.({ error: "not-allowed" });

  assert.equal(ui.listeningField, null);
  assert.match(ui.fieldErrors.support_contact_summary, /permission was denied/i);
  assert.equal(ui.fieldNotices.support_contact_summary, undefined);

  // Clicking Speak again cleans up stale errored session via abort() and starts fresh cleanly
  assert.equal(await controller.startForField("support_contact_summary"), true);
  assert.equal(instances[0].aborted, true);
  assert.equal(ui.listeningField, "support_contact_summary");
  assert.equal(ui.fieldErrors.support_contact_summary, undefined);

  assert.equal(await controller.stop(false, "support_contact_summary"), true);
  assert.equal(ui.listeningField, null);
  assert.equal(coordinator.getOwner(), "none");
});

test("Navigating to next question while recognition is active stops previous session cleanly", async () => {
  const coordinator = createMicCoordinator();
  const { SpeechCtor, instances } = createMockSpeechHarness();
  let ui = initialDictationUi();

  const controller = createFieldDictationController({
    micCoordinator: coordinator,
    onEvent: (ev) => {
      ui = applyFieldDictationEventToUiState(ui, ev);
    },
    getSpeechCtor: () => SpeechCtor,
  });

  assert.equal(await controller.startForField("incentive_scheme_name"), true);
  assert.equal(ui.listeningField, "incentive_scheme_name");

  // User clicks Speak on next question while previous question is still listening
  assert.equal(await controller.startForField("affected_order_or_trip_ids"), true);
  assert.equal(instances.length, 2);
  assert.equal(instances[0].stopped, true);
  assert.equal(ui.listeningField, "affected_order_or_trip_ids");
  assert.equal(ui.fieldNotices.incentive_scheme_name, undefined);
  assert.equal(controller.getActiveField(), "affected_order_or_trip_ids");

  await controller.stop(false, "affected_order_or_trip_ids");
  assert.equal(ui.listeningField, null);
  assert.equal(coordinator.getOwner(), "none");
});

test("Repeated Start/Stop interactions do not create duplicate sessions or leak mic locks", async () => {
  const coordinator = createMicCoordinator();
  // Hold voice_nav briefly so acquireForFieldDictation completes asynchronously
  assert.deepEqual(coordinator.tryAcquireVoiceNav(), { ok: true });
  coordinator.registerVoiceNavReleaser(async () => {
    await new Promise((r) => setTimeout(r, 15));
    coordinator.release("voice_nav");
    return true;
  });

  const { SpeechCtor, instances } = createMockSpeechHarness({ autoEndOnStop: false });
  let ui = initialDictationUi();
  const controller = createFieldDictationController({
    micCoordinator: coordinator,
    onEvent: (ev) => {
      ui = applyFieldDictationEventToUiState(ui, ev);
    },
    getSpeechCtor: () => SpeechCtor,
    handoverTimeoutMs: 40,
  });

  // Rapid double Start on the same field -> only the second start survives
  const p1 = controller.startForField("prior_ticket_id");
  const p2 = controller.startForField("prior_ticket_id");
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1, false);
  assert.equal(r2, true);
  assert.equal(instances.length, 1);
  assert.equal(ui.listeningField, "prior_ticket_id");

  // Concurrent double Stop while onend is delayed -> shares release promise and completes cleanly on onend
  const s1 = controller.stop(false, "prior_ticket_id");
  const s2 = controller.stop(false, "prior_ticket_id");
  instances[0].onend?.();
  assert.deepEqual(await Promise.all([s1, s2]), [true, true]);
  assert.equal(ui.listeningField, null);
  assert.equal(coordinator.getOwner(), "none");

  // Start immediately cancelled by Stop before async lock resolves -> 0 sessions created
  assert.deepEqual(coordinator.tryAcquireVoiceNav(), { ok: true });
  coordinator.registerVoiceNavReleaser(async () => {
    await new Promise((r) => setTimeout(r, 15));
    coordinator.release("voice_nav");
    return true;
  });
  const cancelledStart = controller.startForField("incentive_scheme_name");
  const earlyStop = controller.stop(false, "incentive_scheme_name");
  assert.equal(await cancelledStart, false);
  assert.equal(await earlyStop, true);
  assert.equal(instances.length, 1);
  assert.equal(ui.listeningField, null);
  assert.equal(coordinator.getOwner(), "none");
});

test("Component cleanup (dispose) aborts active recognition, releases MicCoordinator, and ignores late events", async () => {
  const coordinator = createMicCoordinator();
  const { SpeechCtor, instances } = createMockSpeechHarness({ autoEndOnStop: false });
  const postDisposeEvents: FieldDictationEvent[] = [];
  let disposed = false;

  const controller = createFieldDictationController({
    micCoordinator: coordinator,
    onEvent: (ev) => {
      if (disposed) postDisposeEvents.push(ev);
    },
    getSpeechCtor: () => SpeechCtor,
  });

  assert.equal(await controller.startForField("incentive_scheme_name"), true);
  assert.equal(coordinator.getOwner(), "field_dictation");

  disposed = true;
  controller.dispose();

  assert.equal(instances[0].aborted, true);
  assert.equal(controller.getActiveField(), null);
  assert.equal(coordinator.getOwner(), "none");

  // Late browser callbacks after unmount must be ignored cleanly
  emitSpeechResult(instances[0], "ignored late speech");
  instances[0].onend?.();
  assert.equal(postDisposeEvents.length, 0);
});
