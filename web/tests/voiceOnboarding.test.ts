import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { matchVoiceCommand } from "../src/voice/voiceCommands.ts";
import {
  deriveOnboardingScreenContext,
  getContextualOnboardingExamples,
  loadOnboardingDismissed,
  type OnboardingScreenContext,
  saveOnboardingDismissed,
  VOICE_ONBOARDING_GROUPS,
  VOICE_ONBOARDING_NOTICES,
  VOICE_ONBOARDING_STEPS,
} from "../src/voice/voiceOnboarding.ts";

test("voice onboarding guide presents 5 plain steps and accurate privacy/browser disclosures", () => {
  assert.equal(VOICE_ONBOARDING_STEPS.length, 5);
  assert.match(VOICE_ONBOARDING_STEPS[0], /microphone permission/i);
  assert.match(VOICE_ONBOARDING_STEPS[1], /start listening/i);
  assert.match(VOICE_ONBOARDING_STEPS[4], /stop listening or turn off/i);

  const noticesText = VOICE_ONBOARDING_NOTICES.join(" ");
  assert.match(noticesText, /off by default/i);
  assert.match(noticesText, /microphone permission/i);
  assert.match(noticesText, /external browser.*service/i);
  assert.match(noticesText, /not work offline/i);
  assert.match(noticesText, /manual buttons and keyboard/i);
});

test("every command example demonstrated in onboarding is actually implemented and allowlisted", () => {
  assert.ok(VOICE_ONBOARDING_GROUPS.length >= 6);
  for (const group of VOICE_ONBOARDING_GROUPS) {
    assert.ok(group.items.length >= 2);
    for (const item of group.items) {
      const matched = matchVoiceCommand(item.command);
      assert.ok(
        matched !== null,
        `Onboarding example "${item.command}" MUST resolve cleanly in VOICE_COMMANDS`
      );
    }
  }

  const contexts: OnboardingScreenContext[] = [
    "home",
    "recorder",
    "clarification",
    "review",
    "evidence",
  ];
  for (const ctx of contexts) {
    const examples = getContextualOnboardingExamples(ctx);
    assert.ok(examples.length >= 3, `Expected contextual examples for ${ctx}`);
    for (const ex of examples) {
      assert.ok(
        matchVoiceCommand(ex.command) !== null,
        `Contextual example "${ex.command}" for ${ctx} MUST match VOICE_COMMANDS`
      );
    }
  }

  assert.equal(
    deriveOnboardingScreenContext({ hasSelectedCase: true, currentSectionId: "clarification-section" }),
    "clarification"
  );
  assert.equal(
    deriveOnboardingScreenContext({ hasSelectedCase: false, currentSectionId: "clarification-section" }),
    "home"
  );
  assert.equal(
    deriveOnboardingScreenContext({ hasSelectedCase: true, currentSectionId: "evidence-upload-form" }),
    "evidence"
  );
});

test("onboarding dismissal persists boolean state safely without touching microphone or speech recognition", () => {
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };

  assert.equal(loadOnboardingDismissed(mockStorage), false);
  saveOnboardingDismissed(true, mockStorage);
  assert.equal(loadOnboardingDismissed(mockStorage), true);
  saveOnboardingDismissed(false, mockStorage);
  assert.equal(loadOnboardingDismissed(mockStorage), false);

  // Storage error fallback never throws
  const brokenStorage = {
    getItem: () => {
      throw new Error("storage blocked");
    },
    setItem: () => {
      throw new Error("storage blocked");
    },
    removeItem: () => {
      throw new Error("storage blocked");
    },
  };
  assert.equal(loadOnboardingDismissed(brokenStorage), false);
  assert.doesNotThrow(() => saveOnboardingDismissed(true, brokenStorage));

  // Verify component boundaries: onboarding UI never touches MicCoordinator or SpeechRecognition,
  // and remains keyboard/screen-reader accessible.
  const guideSource = fs.readFileSync(
    path.resolve("src/components/VoiceOnboardingGuide.tsx"),
    "utf8"
  );
  assert.match(guideSource, /role="region"/);
  assert.match(guideSource, /aria-label="How Voice Navigation Works"/);
  assert.doesNotMatch(guideSource, /SpeechRecognition|micCoordinator|getUserMedia/i);

  // Verify VoiceNavigationBar allows reopening help & privacy info even after opt-in,
  // and keeps Add another voice note strictly non-auto-recording in App.tsx.
  const navBarSource = fs.readFileSync(
    path.resolve("src/components/VoiceNavigationBar.tsx"),
    "utf8"
  );
  assert.match(navBarSource, /data-testid="voice-nav-help-btn"/);
  assert.match(navBarSource, /data-testid="voice-nav-privacy-btn"/);
  assert.match(navBarSource, /setLastHeardPhrase\(null\);\s*setCommandFeedback\(null\);/);

  const appSource = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");
  assert.match(appSource, /case "add_voice_note":[\s\S]{0,240}without starting the microphone/i);
  assert.match(appSource, /case "cancel_action":/);
  assert.match(appSource, /type: "delete_case"/);
});
