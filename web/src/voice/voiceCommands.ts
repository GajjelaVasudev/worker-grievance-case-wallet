export type VoiceCommandId =
  | "start_new_complaint"
  | "go_back"
  | "repeat_question"
  | "show_case"
  | "show_evidence_checklist"
  | "add_voice_note"
  | "review_details"
  | "confirm_case_details"
  | "delete_recording";

export interface VoiceCommandDefinition {
  id: VoiceCommandId;
  canonicalPhrase: string;
  variants: readonly string[];
  description: string;
  sensitive: boolean;
}

export const VOICE_COMMANDS: readonly VoiceCommandDefinition[] = [
  {
    id: "start_new_complaint",
    canonicalPhrase: "Start a new complaint",
    variants: ["start a new complaint", "start new complaint"],
    description: "Switch to a fresh complaint draft in the voice recorder",
    sensitive: false,
  },
  {
    id: "go_back",
    canonicalPhrase: "Go back",
    variants: ["go back"],
    description: "Return to the previous application screen or section",
    sensitive: false,
  },
  {
    id: "repeat_question",
    canonicalPhrase: "Repeat the question",
    variants: ["repeat the question", "repeat question"],
    description: "Visually highlight and announce the active clarification question",
    sensitive: false,
  },
  {
    id: "show_case",
    canonicalPhrase: "Show my case",
    variants: ["show my case", "show case"],
    description: "Jump to the selected case details",
    sensitive: false,
  },
  {
    id: "show_evidence_checklist",
    canonicalPhrase: "Show my evidence checklist",
    variants: ["show my evidence checklist", "show evidence checklist"],
    description: "Jump to the payment discrepancy evidence checklist",
    sensitive: false,
  },
  {
    id: "add_voice_note",
    canonicalPhrase: "Add another voice note",
    variants: ["add another voice note", "add voice note", "add a voice note"],
    description: "Jump to the voice recorder to add another recording",
    sensitive: false,
  },
  {
    id: "review_details",
    canonicalPhrase: "Review my details",
    variants: ["review my details", "review details"],
    description: "Jump to the editable case details and pre-confirmation summary",
    sensitive: false,
  },
  {
    id: "confirm_case_details",
    canonicalPhrase: "Confirm my case details",
    variants: ["confirm my case details", "confirm case details"],
    description: "Open confirmation prompt for case details (requires explicit button click)",
    sensitive: true,
  },
  {
    id: "delete_recording",
    canonicalPhrase: "Delete this recording",
    variants: ["delete this recording", "delete recording"],
    description: "Open confirmation prompt to delete the active recording (requires explicit button click)",
    sensitive: true,
  },
];

export function normalizeSpeechCommand(rawSpeech: string): string {
  return rawSpeech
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
