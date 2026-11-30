export type VoiceCommandCategory =
  | "navigation"
  | "recording"
  | "clarification"
  | "case_management"
  | "evidence"
  | "privacy";

export type VoiceCommandId =
  | "start_new_complaint"
  | "go_home"
  | "go_back"
  | "show_cases"
  | "open_latest_case"
  | "help_me"
  | "repeat_question"
  | "show_case"
  | "show_evidence_checklist"
  | "add_voice_note"
  | "start_recording"
  | "show_recordings"
  | "show_case_timeline"
  | "skip_question"
  | "change_previous_answer"
  | "finish_answering"
  | "review_details"
  | "correct_amount"
  | "change_platform"
  | "change_payment_period"
  | "show_missing_information"
  | "confirm_case_details"
  | "delete_recording"
  | "show_missing_evidence"
  | "add_evidence"
  | "stop_listening"
  | "turn_off_voice_navigation"
  | "cancel_action"
  | "show_privacy_information";

export interface VoiceCommandDefinition {
  id: VoiceCommandId;
  category: VoiceCommandCategory;
  canonicalPhrase: string;
  variants: readonly string[];
  description: string;
  sensitive: boolean;
}

export const VOICE_COMMANDS: readonly VoiceCommandDefinition[] = [
  // Navigation
  {
    id: "go_home",
    category: "navigation",
    canonicalPhrase: "Go home",
    variants: ["go home"],
    description: "Return to the top home overview of your case wallet",
    sensitive: false,
  },
  {
    id: "go_back",
    category: "navigation",
    canonicalPhrase: "Go back",
    variants: ["go back"],
    description: "Return to the previous application screen or section",
    sensitive: false,
  },
  {
    id: "show_cases",
    category: "navigation",
    canonicalPhrase: "Show my cases",
    variants: ["show my cases", "show cases"],
    description: "Open and focus your local wallet cases list",
    sensitive: false,
  },
  {
    id: "open_latest_case",
    category: "navigation",
    canonicalPhrase: "Open my latest case",
    variants: ["open my latest case", "open latest case"],
    description: "Open the most recent case in your wallet",
    sensitive: false,
  },
  {
    id: "start_new_complaint",
    category: "navigation",
    canonicalPhrase: "Start a new complaint",
    variants: ["start a new complaint", "start new complaint"],
    description: "Switch to a fresh complaint draft in the voice recorder",
    sensitive: false,
  },
  {
    id: "show_case",
    category: "navigation",
    canonicalPhrase: "Show my case",
    variants: ["show my case", "show case"],
    description: "Jump to the selected case details",
    sensitive: false,
  },
  {
    id: "show_case_timeline",
    category: "navigation",
    canonicalPhrase: "Show my case timeline",
    variants: ["show my case timeline", "show case timeline"],
    description: "Jump to the append-only case timeline",
    sensitive: false,
  },
  {
    id: "help_me",
    category: "navigation",
    canonicalPhrase: "Help me",
    variants: ["help me", "how voice navigation works", "view voice commands"],
    description: "Open the step-by-step voice navigation guide and command examples",
    sensitive: false,
  },

  // Recording
  {
    id: "start_recording",
    category: "recording",
    canonicalPhrase: "Start recording",
    variants: ["start recording"],
    description: "Hands off the microphone to start recording for the current screen",
    sensitive: false,
  },
  {
    id: "add_voice_note",
    category: "recording",
    canonicalPhrase: "Add another voice note",
    variants: ["add another voice note", "add voice note", "add a voice note"],
    description: "Open the voice recorder without automatically starting the microphone",
    sensitive: false,
  },
  {
    id: "show_recordings",
    category: "recording",
    canonicalPhrase: "Show my recordings",
    variants: ["show my recordings", "show recordings"],
    description: "Jump to saved voice recordings on the active case",
    sensitive: false,
  },
  {
    id: "delete_recording",
    category: "recording",
    canonicalPhrase: "Delete this recording",
    variants: ["delete this recording", "delete recording"],
    description: "Open confirmation prompt to delete the active recording (requires explicit button click)",
    sensitive: true,
  },

  // Clarification
  {
    id: "repeat_question",
    category: "clarification",
    canonicalPhrase: "Repeat the question",
    variants: ["repeat the question", "repeat question"],
    description: "Visually highlight and announce the active clarification question",
    sensitive: false,
  },
  {
    id: "skip_question",
    category: "clarification",
    canonicalPhrase: "Skip this question",
    variants: ["skip this question", "skip question", "i don't know", "i do not know"],
    description: "Mark the active clarification question as skipped and move to the next one (alias: \"I don't know\")",
    sensitive: false,
  },
  {
    id: "change_previous_answer",
    category: "clarification",
    canonicalPhrase: "Change my previous answer",
    variants: ["change my previous answer", "change previous answer"],
    description: "Reopen the most recently answered clarification question for review or correction",
    sensitive: false,
  },
  {
    id: "finish_answering",
    category: "clarification",
    canonicalPhrase: "Finish answering",
    variants: ["finish answering"],
    description: "Close the active clarification card safely and review your summary",
    sensitive: false,
  },

  // Case Editing & Review
  {
    id: "review_details",
    category: "case_management",
    canonicalPhrase: "Review my details",
    variants: ["review my details", "review details"],
    description: "Jump to the editable case details and pre-confirmation summary",
    sensitive: false,
  },
  {
    id: "correct_amount",
    category: "case_management",
    canonicalPhrase: "Correct the amount",
    variants: ["correct the amount", "correct amount"],
    description: "Navigate to the disputed amount field for manual editing or amendment",
    sensitive: false,
  },
  {
    id: "change_platform",
    category: "case_management",
    canonicalPhrase: "Change the platform",
    variants: ["change the platform", "change platform"],
    description: "Navigate to the delivery or ride platform field",
    sensitive: false,
  },
  {
    id: "change_payment_period",
    category: "case_management",
    canonicalPhrase: "Change the payment period",
    variants: ["change the payment period", "change payment period"],
    description: "Navigate to the payout period field",
    sensitive: false,
  },
  {
    id: "show_missing_information",
    category: "case_management",
    canonicalPhrase: "Show missing information",
    variants: ["show missing information", "show missing details"],
    description: "Show incomplete case fields without confusing them with evidence files",
    sensitive: false,
  },
  {
    id: "confirm_case_details",
    category: "case_management",
    canonicalPhrase: "Confirm my case details",
    variants: ["confirm my case details", "confirm case details", "confirm my details"],
    description: "Open confirmation prompt for case details (requires explicit button click; alias: \"Confirm my details\")",
    sensitive: true,
  },

  // Evidence
  {
    id: "show_evidence_checklist",
    category: "evidence",
    canonicalPhrase: "Show my evidence checklist",
    variants: ["show my evidence checklist", "show evidence checklist"],
    description: "Jump to the payment discrepancy evidence checklist",
    sensitive: false,
  },
  {
    id: "show_missing_evidence",
    category: "evidence",
    canonicalPhrase: "Show missing evidence",
    variants: ["show missing evidence"],
    description: "Show outstanding evidence files required or helpful for your case",
    sensitive: false,
  },
  {
    id: "add_evidence",
    category: "evidence",
    canonicalPhrase: "Add evidence",
    variants: ["add evidence"],
    description: "Focus the manual evidence upload form so you can attach a file",
    sensitive: false,
  },

  // Privacy & Safety
  {
    id: "stop_listening",
    category: "privacy",
    canonicalPhrase: "Stop listening",
    variants: ["stop listening"],
    description: "Stop the microphone while keeping voice navigation opted in",
    sensitive: false,
  },
  {
    id: "turn_off_voice_navigation",
    category: "privacy",
    canonicalPhrase: "Turn off voice navigation",
    variants: ["turn off voice navigation"],
    description: "Opt out completely and clear ephemeral voice command state",
    sensitive: false,
  },
  {
    id: "cancel_action",
    category: "privacy",
    canonicalPhrase: "Cancel this action",
    variants: ["cancel this action"],
    description: "Dismiss the open confirmation prompt or help dialog without losing data",
    sensitive: false,
  },
  {
    id: "show_privacy_information",
    category: "privacy",
    canonicalPhrase: "Show privacy information",
    variants: ["show privacy information"],
    description: "Open the voice navigation privacy disclosure at any time",
    sensitive: false,
  },
];

export function normalizeSpeechCommand(rawSpeech: string): string {
  return rawSpeech
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase()
    .trim()
    .replace(/^[.,!?;:'"()\s]+|[.,!?;:'"()\s]+$/g, "")
    .replace(/\s+/g, " ");
}

/** Match ONLY explicitly allowlisted phrases; arbitrary speech always returns null. */
export function matchVoiceCommand(rawSpeech: string): VoiceCommandDefinition | null {
  const normalized = normalizeSpeechCommand(rawSpeech);
  if (!normalized) return null;
  for (const cmd of VOICE_COMMANDS) {
    if (cmd.variants.includes(normalized)) {
      return cmd;
    }
  }
  return null;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onresult: ((ev: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface SpeechRecognitionResultEventLike {
  resultIndex?: number;
  results: ArrayLike<{
    isFinal?: boolean;
    length: number;
    [index: number]: { transcript: string } | undefined;
  }>;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isVoiceNavigationSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function formatSpeechRecognitionError(errorCode: string): string {
  switch (errorCode) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone or browser speech permission was denied. Manual buttons and keyboard navigation remain fully available.";
    case "audio-capture":
      return "No microphone was found or audio capture failed. Manual buttons and keyboard navigation remain available.";
    case "network":
      return "Browser speech recognition service reported a network error. Manual controls remain available.";
    case "no-speech":
      return "No speech detected while listening. Speak an allowlisted command or stop listening.";
    case "aborted":
      return "";
    default:
      return "Voice navigation stopped due to a browser speech error. Manual buttons and keyboard navigation remain available.";
  }
}
