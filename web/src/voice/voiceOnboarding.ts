import { matchVoiceCommand } from "./voiceCommands.ts";

export interface OnboardingCommandExample {
  command: string;
  explanation: string;
}

export interface OnboardingCommandGroup {
  title: string;
  items: readonly OnboardingCommandExample[];
}

export const VOICE_ONBOARDING_STEPS: readonly string[] = [
  "Turn on voice navigation and allow browser microphone permission.",
  "Start listening using the Start Listening button.",
  "Speak one supported command clearly.",
  "Wait for the app to recognise the command and perform the action.",
  "Stop listening or turn off voice navigation whenever you wish.",
];

export const VOICE_ONBOARDING_NOTICES: readonly string[] = [
  "Voice navigation is OFF by default and does not listen continuously when stopped.",
  "Browser microphone permission is required while listening.",
  "Browser speech recognition may rely on an external browser vendor service and does not work offline or in every browser.",
  "Manual buttons and keyboard navigation always remain available.",
];

export const VOICE_ONBOARDING_GROUPS: readonly OnboardingCommandGroup[] = [
  {
    title: "Navigation",
    items: [
      { command: "Go home", explanation: "Returns to the top overview of your wallet." },
      { command: "Show my cases", explanation: "Opens your local wallet cases list." },
      { command: "Go back", explanation: "Returns to the previous application screen." },
    ],
  },
  {
    title: "Recording",
    items: [
      {
        command: "Start recording",
        explanation: "Hands off the microphone to record for your current screen.",
      },
      {
        command: "Add another voice note",
        explanation: "Opens the voice recorder without automatically starting the microphone.",
      },
    ],
  },
  {
    title: "Clarification",
    items: [
      { command: "Skip this question", explanation: "Marks the current question as skipped." },
      { command: "I don't know", explanation: "Skips the current question safely." },
      {
        command: "Finish answering",
        explanation: "Closes clarification safely without losing saved details.",
      },
    ],
  },
  {
    title: "Case Management",
    items: [
      { command: "Review details", explanation: "Opens editable details and summary." },
      { command: "Correct the amount", explanation: "Moves focus to the disputed amount field." },
      { command: "Show missing information", explanation: "Shows incomplete case details." },
    ],
  },
  {
    title: "Evidence",
    items: [
      { command: "Show missing evidence", explanation: "Highlights evidence files still needed." },
      { command: "Add evidence", explanation: "Focuses the manual upload form so you can pick a file." },
    ],
  },
  {
    title: "Privacy",
    items: [
      { command: "Stop listening", explanation: "Stops the microphone while keeping voice nav opted in." },
      { command: "Turn off voice navigation", explanation: "Fully turns off voice nav and clears state." },
    ],
  },
];

export type OnboardingScreenContext =
  | "home"
  | "recorder"
  | "clarification"
  | "review"
  | "evidence";

export function deriveOnboardingScreenContext(params: {
  hasSelectedCase: boolean;
  currentSectionId: string;
}): OnboardingScreenContext {
  if (params.currentSectionId === "clarification-section" && params.hasSelectedCase) {
    return "clarification";
  }
  if (params.currentSectionId === "evidence-checklist-section" || params.currentSectionId === "evidence-upload-form") {
    return "evidence";
  }
  if (
    params.currentSectionId === "case-review-section" ||
    params.currentSectionId === "pre-confirmation-summary"
  ) {
    return "review";
  }
  if (params.currentSectionId === "voice-recorder-section" || params.currentSectionId === "saved-recordings-section") {
    return "recorder";
  }
  return "home";
}

export function getContextualOnboardingExamples(
  context: OnboardingScreenContext
): readonly OnboardingCommandExample[] {
  const candidates: Record<OnboardingScreenContext, OnboardingCommandExample[]> = {
    home: [
      { command: "Start a new complaint", explanation: "Begins a fresh complaint draft." },
      { command: "Start recording", explanation: "Starts voice recording when ready." },
      { command: "Show my cases", explanation: "Moves to your saved cases list." },
      { command: "Stop listening", explanation: "Pauses voice navigation anytime." },
    ],
    recorder: [
      { command: "Start recording", explanation: "Starts voice recording on this screen." },
      { command: "Show my recordings", explanation: "Jumps to saved audio clips." },
      { command: "Review details", explanation: "Opens structured details below." },
      { command: "Go back", explanation: "Returns to your previous screen." },
    ],
    clarification: [
      { command: "Repeat the question", explanation: "Highlights and repeats the current question." },
      { command: "Start recording", explanation: "Records a voice answer for this question." },
      { command: "Skip this question", explanation: "Moves to the next detail (alias: \"I don't know\")." },
      { command: "Finish answering", explanation: "Stops clarification and shows summary." },
    ],
    review: [
      { command: "Correct the amount", explanation: "Focuses the disputed amount field." },
      { command: "Show missing information", explanation: "Shows remaining empty case fields." },
      { command: "Confirm my details", explanation: "Prompts for final click confirmation." },
      { command: "Show missing evidence", explanation: "Checks outstanding proof files." },
    ],
    evidence: [
      { command: "Show missing evidence", explanation: "Lists essential vs helpful missing files." },
      { command: "Add evidence", explanation: "Focuses the manual upload form." },
      { command: "Review details", explanation: "Returns to case review summary." },
      { command: "Go back", explanation: "Returns to your previous screen." },
    ],
  };
  return candidates[context].filter((ex) => matchVoiceCommand(ex.command) !== null);
}

const ONBOARDING_STORAGE_KEY = "wgw_voice_onboarding_dismissed_v1";

export function loadOnboardingDismissed(storage?: Pick<Storage, "getItem"> | null): boolean {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    return store?.getItem(ONBOARDING_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveOnboardingDismissed(
  dismissed: boolean,
  storage?: Pick<Storage, "setItem" | "removeItem"> | null
): void {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!store) return;
    if (dismissed) {
      store.setItem(ONBOARDING_STORAGE_KEY, "true");
    } else {
      store.removeItem(ONBOARDING_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailability cleanly; manual/session state still tracks dismissal
  }
}
