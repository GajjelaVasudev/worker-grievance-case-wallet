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

test("VOICE_COMMANDS matches all nine allowlisted commands and rejects arbitrary speech", () => {
  assert.equal(VOICE_COMMANDS.length, 9);

  const expectedPhrases: Array<[string, string, boolean]> = [
    ["Start a new complaint.", "start_new_complaint", false],
    ["  go back! ", "go_back", false],
    ["Repeat the question?", "repeat_question", false],
    ["Show my case", "show_case", false],
    ["Show my evidence checklist", "show_evidence_checklist", false],
    ["Add another voice note", "add_voice_note", false],
    ["Review my details", "review_details", false],
    ["Confirm my case details", "confirm_case_details", true],
    ["Delete this recording", "delete_recording", true],
  ];

  for (const [spoken, expectedId, expectedSensitive] of expectedPhrases) {
    const match = matchVoiceCommand(spoken);
    assert.ok(match, `Expected '${spoken}' to match command ${expectedId}`);
    assert.equal(match.id, expectedId);
    assert.equal(match.sensitive, expectedSensitive);
  }

  // Arbitrary or ambiguous speech must NEVER trigger actions
  for (const arbitrary of [
    "",
    "hello world",
    "delete everything",
    "confirm my case details right now please",
    "previous clarification question",
    "send this to gemini",
    "call sarvam",
  ]) {
    assert.equal(matchVoiceCommand(arbitrary), null, `Unexpected match for '${arbitrary}'`);
  }

  assert.equal(normalizeSpeechCommand("  Go   Back!! "), "go back");
});

test("MicCoordinator enforces exclusive mic ownership and waits for confirmed release before recording", async () => {
  const coordinator = createMicCoordinator();
  assert.equal(coordinator.getOwner(), "none");

  // 1. Voice nav acquires mic; fails if already recording
  assert.deepEqual(coordinator.tryAcquireVoiceNav(), { ok: true });
  assert.equal(coordinator.getOwner(), "voice_nav");

  // 2. If SpeechRecognition end event does NOT fire (releaser returns false), recording MUST NOT start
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
  // Node environment has no window.SpeechRecognition
  assert.equal(isVoiceNavigationSupported(), false);

  assert.match(formatSpeechRecognitionError("not-allowed"), /permission was denied.*manual/i);
  assert.match(formatSpeechRecognitionError("service-not-allowed"), /permission was denied/i);
  assert.match(formatSpeechRecognitionError("audio-capture"), /no microphone/i);
  assert.match(formatSpeechRecognitionError("network"), /network error/i);
  assert.match(formatSpeechRecognitionError("no-speech"), /no speech detected/i);
  assert.equal(formatSpeechRecognitionError("aborted"), "");
});
