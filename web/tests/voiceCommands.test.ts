import assert from "node:assert/strict";
import test from "node:test";
import { createMicCoordinator } from "../src/voice/micCoordinator.ts";
import {
  formatSpeechRecognitionError,
  isVoiceNavigationSupported,
  matchVoiceCommand,
  normalizeSpeechCommand,
  VOICE_COMMANDS,
} from "../src/voice/voiceCommands.ts";

test("VOICE_COMMANDS preserves all existing commands and matches all approved Phase 1 commands & aliases", () => {
  assert.equal(VOICE_COMMANDS.length, 29);

  const expectedPhrases: Array<[string, string, boolean]> = [
    // Existing 9 commands + approved Confirm my details alias
    ["Start a new complaint.", "start_new_complaint", false],
    ["  go back! ", "go_back", false],
    ["Repeat the question?", "repeat_question", false],
    ["Show my case", "show_case", false],
    ["Show my evidence checklist", "show_evidence_checklist", false],
    ["Show evidence checklist", "show_evidence_checklist", false],
    ["Add another voice note", "add_voice_note", false],
    ["Review my details", "review_details", false],
    ["Review details", "review_details", false],
    ["Confirm my case details", "confirm_case_details", true],
    ["Confirm my details", "confirm_case_details", true],
    ["Delete this recording", "delete_recording", true],

    // New Navigation
    ["Go home", "go_home", false],
    ["Show my cases", "show_cases", false],
    ["Open my latest case", "open_latest_case", false],
    ["Help me", "help_me", false],
    ["How voice navigation works", "help_me", false],
    ["View voice commands", "help_me", false],
    ["Show my case timeline", "show_case_timeline", false],

    // New Recording & Playback Navigation
    ["Start recording", "start_recording", false],
    ["Show my recordings", "show_recordings", false],

    // New Clarification + "I don't know" alias
    ["Skip this question", "skip_question", false],
    ["I don't know", "skip_question", false],
    ["I don\u2019t know.", "skip_question", false],
    ["Change my previous answer", "change_previous_answer", false],
    ["Finish answering", "finish_answering", false],

    // New Grievance Editing
    ["Correct the amount", "correct_amount", false],
    ["Change the platform", "change_platform", false],
    ["Change the payment period", "change_payment_period", false],
    ["Show missing information", "show_missing_information", false],

    // New Evidence
    ["Show missing evidence", "show_missing_evidence", false],
    ["Add evidence", "add_evidence", false],

    // New Privacy & Safety
    ["Stop listening", "stop_listening", false],
    ["Turn off voice navigation", "turn_off_voice_navigation", false],
    ["Cancel this action", "cancel_action", false],
    ["Show privacy information", "show_privacy_information", false],
  ];

  for (const [spoken, expectedId, expectedSensitive] of expectedPhrases) {
    const match = matchVoiceCommand(spoken);
    assert.ok(match, `Expected '${spoken}' to match command ${expectedId}`);
    assert.equal(match.id, expectedId);
    assert.equal(match.sensitive, expectedSensitive);
  }

  // Unsupported, unimplemented, planned, or arbitrary speech must NEVER execute actions
  for (const arbitrary of [
    "",
    "hello world",
    "delete everything",
    "confirm my case details right now please",
    "stop recording",
    "pause recording",
    "resume recording",
    "i submitted my complaint",
    "i received my payment",
    "send this to gemini",
    "call sarvam",
  ]) {
    assert.equal(matchVoiceCommand(arbitrary), null, `Unexpected match for '${arbitrary}'`);
  }

  assert.equal(normalizeSpeechCommand("  I   Don\u2019t Know!! "), "i don't know");
});

test("MicCoordinator enforces exclusive mic ownership and waits for confirmed release before recording", async () => {
  const coordinator = createMicCoordinator();
  assert.equal(coordinator.getOwner(), "none");

  // 1. Voice nav acquires mic; fails if already recording
  assert.deepEqual(coordinator.tryAcquireVoiceNav(), { ok: true });
  assert.equal(coordinator.getOwner(), "voice_nav");

  // 2. If SpeechRecognition end event does NOT fire (releaser returns false / times out), recording MUST NOT start
  coordinator.registerVoiceNavReleaser(async () => false);
  const failedHandover = await coordinator.acquireForRecorder("case_recorder");
  assert.equal(failedHandover.ok, false);
  assert.match(failedHandover.reason, /did not confirm microphone release/i);
  assert.equal(coordinator.getOwner(), "voice_nav");

  // 3. When SpeechRecognition end event fires cleanly (releases voice_nav & resolves true), handover succeeds
  coordinator.registerVoiceNavReleaser(async () => {
    await new Promise((r) => setTimeout(r, 10));
    coordinator.release("voice_nav");
    return true;
  });
  const okHandover = await coordinator.acquireForRecorder("case_recorder");
  assert.deepEqual(okHandover, { ok: true });
  assert.equal(coordinator.getOwner(), "case_recorder");

  // 4. Simultaneous clarification recorder or voice_nav acquisition is blocked while recording
  const concurrentRec = await coordinator.acquireForRecorder("clarification_recorder");
  assert.equal(concurrentRec.ok, false);
  const blockedNav = coordinator.tryAcquireVoiceNav();
  assert.equal(blockedNav.ok, false);

  // 5. After recording releases mic, clarification recorder & voice nav can acquire cleanly
  coordinator.release("case_recorder");
  assert.equal(coordinator.getOwner(), "none");
  assert.deepEqual(await coordinator.acquireForRecorder("clarification_recorder"), { ok: true });
  coordinator.release("clarification_recorder");
  assert.deepEqual(coordinator.tryAcquireVoiceNav(), { ok: true });
});

test("unsupported browser detection and SpeechRecognition error formatting preserve manual fallback", () => {
  assert.equal(isVoiceNavigationSupported(), false);

  assert.match(formatSpeechRecognitionError("not-allowed"), /permission was denied.*manual/i);
  assert.match(formatSpeechRecognitionError("service-not-allowed"), /permission was denied/i);
  assert.match(formatSpeechRecognitionError("audio-capture"), /no microphone/i);
  assert.match(formatSpeechRecognitionError("network"), /network error/i);
  assert.match(formatSpeechRecognitionError("no-speech"), /no speech detected/i);
  assert.equal(formatSpeechRecognitionError("aborted"), "");
});
