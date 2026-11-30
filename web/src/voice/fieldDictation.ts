import type {
  FieldProvenanceEntry,
  MissingFieldItem,
  PaymentDiscrepancyDetails,
  PlatformName,
} from "../api/client.ts";
import type { MicCoordinator } from "./micCoordinator.ts";
import {
  formatSpeechRecognitionError,
  getSpeechRecognitionConstructor,
  type SpeechRecognitionConstructor,
} from "./voiceCommands.ts";

export type MissingFieldInputKind = "platform" | "number" | "textarea" | "text";

export interface MissingDetailsProgress {
  total: number;
  completed: number;
  remaining: number;
  percent: number;
  label: string;
}

const NUMERIC_FIELDS = new Set([
  "expected_amount_inr",
  "received_amount_inr",
  "discrepancy_amount_inr",
]);

const VALID_PLATFORMS: ReadonlySet<PlatformName> = new Set([
  "swiggy",
  "zomato",
  "rapido",
  "uber",
  "other",
]);

export function getMissingFieldInputKind(fieldName: string): MissingFieldInputKind {
  if (fieldName === "platform") return "platform";
  if (NUMERIC_FIELDS.has(fieldName)) return "number";
  if (fieldName === "issue_description") return "textarea";
  return "text";
}

export function parseOrderIdsInput(raw: string): string[] | null {
  const tokens = raw
    .split(/[,\n]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return tokens.length > 0 ? tokens : null;
}

export function isCaseFieldFilled(
  details: PaymentDiscrepancyDetails | null | undefined,
  platform: PlatformName | string | null | undefined,
  fieldName: string,
  provenance?: Record<string, FieldProvenanceEntry> | null
): boolean {
  if (fieldName === "platform") {
    const resolved = details?.platform ?? platform ?? null;
    if (!resolved) return false;
    if (resolved !== "other") return true;
    const provOrigin = provenance?.platform?.origin;
    return provOrigin === "worker_edited" || provOrigin === "worker_input" || provOrigin === "transcript_quote";
  }
  if (!details) return false;
  const raw = (details as unknown as Record<string, unknown>)[fieldName];
  if (raw === null || raw === undefined) return false;
  if (Array.isArray(raw)) return raw.length > 0;
  if (typeof raw === "number") return Number.isFinite(raw);
  if (typeof raw === "string") return raw.trim().length > 0;
  return Boolean(raw);
}

export function formatFieldValueForInput(
  details: PaymentDiscrepancyDetails | null | undefined,
  platform: PlatformName | string | null | undefined,
  fieldName: string
): string {
  if (fieldName === "platform") {
    const resolved = details?.platform ?? platform ?? "";
    return resolved === "other" ? "" : String(resolved);
  }
  if (!details) return "";
  const raw = (details as unknown as Record<string, unknown>)[fieldName];
  if (raw === null || raw === undefined) return "";
  if (Array.isArray(raw)) return raw.join(", ");
  return String(raw);
}

/**
 * Merge newly detected missing facts with previously tracked session questions so
 * answered fields remain visible in the Case Review list as "Completed" rather than vanishing.
 */
export function mergeTrackedMissingFields(
  previousTracked: MissingFieldItem[],
  currentMissingFacts: MissingFieldItem[]
): MissingFieldItem[] {
  const byField = new Map<string, MissingFieldItem>();
  for (const item of previousTracked) {
    byField.set(item.field, item);
  }
  for (const item of currentMissingFacts) {
    byField.set(item.field, item);
  }
  return Array.from(byField.values());
}

export function computeMissingDetailsProgress(params: {
  trackedItems: MissingFieldItem[];
  details: PaymentDiscrepancyDetails | null | undefined;
  platform: PlatformName | string | null | undefined;
  provenance?: Record<string, FieldProvenanceEntry> | null;
}): MissingDetailsProgress {
  const { trackedItems, details, platform, provenance } = params;
  const total = trackedItems.length;
  let completed = 0;
  for (const item of trackedItems) {
    if (isCaseFieldFilled(details, platform, item.field, provenance)) {
      completed += 1;
    }
  }
  const remaining = Math.max(0, total - completed);
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return {
    total,
    completed,
    remaining,
    percent,
    label: `${completed} of ${total} ${total === 1 ? "detail" : "details"} completed`,
  };
}

export function applyMissingDetailValueToPayload(params: {
  details: PaymentDiscrepancyDetails;
  platform: PlatformName;
  fieldName: string;
  rawInput: string;
  provenance: Record<string, FieldProvenanceEntry> | null | undefined;
}):
  | {
      ok: true;
      updatedPlatform: PlatformName;
      updatedDetails: PaymentDiscrepancyDetails;
      updatedProvenance: Record<string, FieldProvenanceEntry>;
    }
  | { ok: false; error: string } {
  const { details, platform, fieldName, rawInput, provenance } = params;
  const trimmed = rawInput.trim();
  const updatedDetails: PaymentDiscrepancyDetails = { ...details };
  let updatedPlatform: PlatformName = platform;
  const updatedProvenance: Record<string, FieldProvenanceEntry> = { ...(provenance ?? {}) };

  if (fieldName === "platform") {
    const normalized = trimmed.toLowerCase() as PlatformName;
    if (!VALID_PLATFORMS.has(normalized)) {
      return { ok: false, error: "Select a supported platform before saving." };
    }
    updatedPlatform = normalized;
    updatedDetails.platform = normalized;
  } else if (NUMERIC_FIELDS.has(fieldName)) {
    if (!trimmed) {
      (updatedDetails as unknown as Record<string, unknown>)[fieldName] = null;
    } else {
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return { ok: false, error: "Please enter a valid non-negative number." };
      }
      (updatedDetails as unknown as Record<string, unknown>)[fieldName] = parsed;
    }
  } else if (fieldName === "affected_order_or_trip_ids") {
    updatedDetails.affected_order_or_trip_ids = parseOrderIdsInput(rawInput);
  } else {
    (updatedDetails as unknown as Record<string, unknown>)[fieldName] = trimmed || null;
  }

  const hasSavedValue = isCaseFieldFilled(
    updatedDetails,
    updatedPlatform,
    fieldName,
    updatedProvenance
  );
  if (hasSavedValue || (fieldName === "platform" && updatedPlatform === "other")) {
    updatedProvenance[fieldName] = {
      origin: "worker_input",
      source_quote: null,
      voice_recording_id: null,
      transcript_layer: null,
    };
  } else {
    delete updatedProvenance[fieldName];
  }

  return {
    ok: true,
    updatedPlatform,
    updatedDetails,
    updatedProvenance,
  };
}

export type FieldDictationEvent =
  | { type: "listening_started"; fieldName: string }
  | { type: "recognized"; fieldName: string; text: string }
  | { type: "empty_result"; fieldName: string; message: string }
  | { type: "error"; fieldName: string; message: string }
  | { type: "stopped"; fieldName: string };

export interface FieldDictationUiState {
  listeningField: string | null;
  draftValues: Record<string, string>;
  dictatedPendingReview: Record<string, boolean>;
  fieldErrors: Record<string, string>;
  fieldNotices: Record<string, string>;
}

/**
 * Pure state transition helper used by the Missing Case Details UI so recognition start,
 * captured results, errors, empty results, and stop/onend lifecycle always leave UI controls consistent.
 */
export function applyFieldDictationEventToUiState(
  state: FieldDictationUiState,
  ev: FieldDictationEvent
): FieldDictationUiState {
  if (ev.type === "listening_started") {
    const nextErrors = { ...state.fieldErrors };
    delete nextErrors[ev.fieldName];
    return {
      ...state,
      listeningField: ev.fieldName,
      fieldErrors: nextErrors,
      fieldNotices: {
        ...state.fieldNotices,
        [ev.fieldName]:
          "Listening via browser speech recognition... Speak clearly or tap Stop.",
      },
    };
  }

  if (ev.type === "recognized") {
    const existing = (state.draftValues[ev.fieldName] ?? "").trim();
    const isPlatform = getMissingFieldInputKind(ev.fieldName) === "platform";
    const nextValue = isPlatform
      ? ev.text.trim().toLowerCase()
      : existing
      ? `${existing} ${ev.text}`.trim()
      : ev.text.trim();
    const nextErrors = { ...state.fieldErrors };
    delete nextErrors[ev.fieldName];
    return {
      ...state,
      draftValues: { ...state.draftValues, [ev.fieldName]: nextValue },
      dictatedPendingReview: { ...state.dictatedPendingReview, [ev.fieldName]: true },
      fieldErrors: nextErrors,
      fieldNotices: {
        ...state.fieldNotices,
        [ev.fieldName]:
          "Speech captured (not saved or confirmed yet). Review or edit above, then click Confirm & Save Answer.",
      },
    };
  }

  if (ev.type === "empty_result") {
    return {
      ...state,
      listeningField: state.listeningField === ev.fieldName ? null : state.listeningField,
      fieldNotices: {
        ...state.fieldNotices,
        [ev.fieldName]: ev.message,
      },
    };
  }

  if (ev.type === "error") {
    const nextNotices = { ...state.fieldNotices };
    if ((nextNotices[ev.fieldName] ?? "").startsWith("Listening")) {
      delete nextNotices[ev.fieldName];
    }
    return {
      ...state,
      listeningField: state.listeningField === ev.fieldName ? null : state.listeningField,
      fieldErrors: {
        ...state.fieldErrors,
        [ev.fieldName]: ev.message,
      },
      fieldNotices: nextNotices,
    };
  }

  // "stopped"
  const nextNotices = { ...state.fieldNotices };
  if ((nextNotices[ev.fieldName] ?? "").startsWith("Listening")) {
    delete nextNotices[ev.fieldName];
  }
  return {
    ...state,
    listeningField: state.listeningField === ev.fieldName ? null : state.listeningField,
    fieldNotices: nextNotices,
  };
}

export interface FieldDictationController {
  isSupported: () => boolean;
  getActiveField: () => string | null;
  startForField: (fieldName: string) => Promise<boolean>;
  stop: (useAbort?: boolean, expectedField?: string) => Promise<boolean>;
  dispose: () => void;
}

const HANDOVER_TIMEOUT_MS = 1500;

/**
 * Reuse Web Speech API + shared MicCoordinator for ephemeral per-field dictation.
 * Never persists raw speech transcripts automatically and never uses Sarvam STT or MediaRecorder.
 */
export function createFieldDictationController(params: {
  micCoordinator: MicCoordinator;
  onEvent: (event: FieldDictationEvent) => void;
  getSpeechCtor?: () => SpeechRecognitionConstructor | null;
  lang?: string;
  handoverTimeoutMs?: number;
}): FieldDictationController {
  const {
    micCoordinator,
    onEvent,
    getSpeechCtor = getSpeechRecognitionConstructor,
    lang = "en-IN",
    handoverTimeoutMs = HANDOVER_TIMEOUT_MS,
  } = params;

  let disposed = false;
  let activeField: string | null = null;
  let activeRecognition: ReturnType<SpeechRecognitionConstructor["prototype"]["constructor"]> | null =
    null;
  let activeSessionId = 0;
  let activeSessionEndedEmitted = false;
  let activeSessionHadError = false;
  let opSeq = 0;
  let latestOpKind: "start" | "stop" | "dispose" = "stop";
  let pendingAcquirePromise: Promise<unknown> | null = null;
  let pendingReleasePromise: Promise<boolean> | null = null;
  let pendingReleaseResolve: ((released: boolean) => void) | null = null;
  let pendingReleaseTimer: ReturnType<typeof setTimeout> | null = null;

  function emitIfAlive(event: FieldDictationEvent) {
    if (!disposed) {
      onEvent(event);
    }
  }

  function emitStoppedForSession(sessionId: number, fieldName: string | null) {
    if (
      disposed ||
      !fieldName ||
      sessionId !== activeSessionId ||
      activeSessionEndedEmitted
    ) {
      return;
    }
    activeSessionEndedEmitted = true;
    onEvent({ type: "stopped", fieldName });
  }

  function resolvePendingRelease(released: boolean) {
    if (pendingReleaseTimer !== null) {
      clearTimeout(pendingReleaseTimer);
      pendingReleaseTimer = null;
    }
    const resolver = pendingReleaseResolve;
    pendingReleaseResolve = null;
    pendingReleasePromise = null;
    if (resolver) {
      resolver(released);
    }
  }

  function stopViaEndEvent(useAbort = false): Promise<boolean> {
    const rec = activeRecognition;
    if (!rec) {
      const staleField = activeField;
      const staleSessionId = activeSessionId;
      activeField = null;
      micCoordinator.release("field_dictation");
      emitStoppedForSession(staleSessionId, staleField);
      return Promise.resolve(true);
    }
    if (pendingReleasePromise) {
      return pendingReleasePromise;
    }

    const stoppingSessionId = activeSessionId;
    const stoppingField = activeField;
    const shouldAbort = useAbort || activeSessionHadError;

    let settledSync = false;
    const promise = new Promise<boolean>((resolve) => {
      pendingReleaseResolve = (released: boolean) => {
        settledSync = true;
        resolve(released);
      };
      pendingReleaseTimer = setTimeout(() => {
        pendingReleaseTimer = null;
        if (activeSessionId === stoppingSessionId) {
          activeRecognition = null;
          activeField = null;
          micCoordinator.release("field_dictation");
          emitStoppedForSession(stoppingSessionId, stoppingField);
        }
        resolvePendingRelease(false);
      }, handoverTimeoutMs);

      try {
        if (shouldAbort) {
          rec.abort();
        } else {
          rec.stop();
        }
      } catch {
        if (activeSessionId === stoppingSessionId) {
          activeRecognition = null;
          activeField = null;
          micCoordinator.release("field_dictation");
          emitStoppedForSession(stoppingSessionId, stoppingField);
        }
        resolvePendingRelease(false);
      }
    });

    if (!settledSync) {
      pendingReleasePromise = promise;
    }
    return promise;
  }

  micCoordinator.registerFieldDictationReleaser(() => stopViaEndEvent(false));

  return {
    isSupported() {
      return getSpeechCtor() !== null;
    },

    getActiveField() {
      return activeField;
    },

    async startForField(fieldName: string) {
      if (disposed) {
        return false;
      }

      const myOp = ++opSeq;
      latestOpKind = "start";
      const SpeechCtor = getSpeechCtor();
      if (!SpeechCtor) {
        emitIfAlive({
          type: "error",
          fieldName,
          message:
            "Browser speech recognition is unavailable in this browser. Type your answer directly in the box below.",
        });
        return false;
      }

      if (pendingAcquirePromise) {
        try {
          await pendingAcquirePromise;
        } catch {
          // ignore previous acquire failures
        }
        if (disposed || myOp !== opSeq) {
          return false;
        }
      }

      if (pendingReleasePromise) {
        await pendingReleasePromise;
        if (disposed || myOp !== opSeq) {
          return false;
        }
      }

      if (activeField !== null || activeRecognition !== null) {
        const releasedPrev = await stopViaEndEvent(false);
        if (disposed || myOp !== opSeq) {
          return false;
        }
        if (!releasedPrev) {
          emitIfAlive({
            type: "error",
            fieldName,
            message:
              "Previous microphone dictation did not finish releasing. Stop it or type your answer manually.",
          });
          return false;
        }
      }

      const acquirePromise = micCoordinator.acquireForFieldDictation();
      pendingAcquirePromise = acquirePromise;
      const lock = await acquirePromise;
      if (pendingAcquirePromise === acquirePromise) {
        pendingAcquirePromise = null;
      }
      if (disposed || myOp !== opSeq) {
        if (latestOpKind !== "start" && !activeRecognition) {
          micCoordinator.release("field_dictation");
        }
        return false;
      }
      if (!lock.ok) {
        emitIfAlive({
          type: "error",
          fieldName,
          message: lock.reason,
        });
        return false;
      }

      if (activeRecognition !== null) {
        return false;
      }

      const sessionId = ++activeSessionId;
      activeSessionEndedEmitted = false;
      activeSessionHadError = false;

      try {
        const recognition = new SpeechCtor();
        recognition.lang = lang;
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onresult = (ev) => {
          if (
            disposed ||
            sessionId !== activeSessionId ||
            activeRecognition !== recognition
          ) {
            return;
          }
          const parts: string[] = [];
          const startIdx = ev.resultIndex ?? 0;
          for (let i = startIdx; i < ev.results.length; i += 1) {
            const result = ev.results[i];
            if (!result || result.isFinal === false) continue;
            const spoken = result[0]?.transcript?.trim() ?? "";
            if (spoken) parts.push(spoken);
          }
          const combined = parts.join(" ").trim();
          if (!combined) {
            emitIfAlive({
              type: "empty_result",
              fieldName,
              message:
                "No clear speech was detected. Try speaking again or type your answer manually.",
            });
            return;
          }
          emitIfAlive({
            type: "recognized",
            fieldName,
            text: combined,
          });
        };

        recognition.onerror = (ev) => {
          if (
            disposed ||
            sessionId !== activeSessionId ||
            activeRecognition !== recognition
          ) {
            return;
          }
          activeSessionHadError = true;
          const formatted = formatSpeechRecognitionError(ev.error);
          if (formatted) {
            emitIfAlive({
              type: "error",
              fieldName,
              message: formatted,
            });
          } else if (ev.error === "aborted") {
            emitStoppedForSession(sessionId, fieldName);
          }
        };

        recognition.onend = () => {
          if (
            disposed ||
            sessionId !== activeSessionId ||
            activeRecognition !== recognition
          ) {
            return;
          }
          const endedField = activeField ?? fieldName;
          activeRecognition = null;
          activeField = null;
          micCoordinator.release("field_dictation");
          resolvePendingRelease(true);
          // Always notify listeners that recognition ended so Stop resets to Speak even after speech capture.
          emitStoppedForSession(sessionId, endedField);
        };

        activeField = fieldName;
        activeRecognition = recognition;
        recognition.start();
        emitIfAlive({ type: "listening_started", fieldName });
        return true;
      } catch {
        if (sessionId === activeSessionId) {
          activeRecognition = null;
          activeField = null;
          activeSessionEndedEmitted = true;
        }
        micCoordinator.release("field_dictation");
        emitIfAlive({
          type: "error",
          fieldName,
          message:
            "Could not start browser speech recognition. Check microphone permissions or type your answer manually.",
        });
        return false;
      }
    },

    async stop(useAbort = false, expectedField?: string) {
      ++opSeq;
      latestOpKind = "stop";
      const targetField = activeField ?? expectedField ?? null;
      const released = await stopViaEndEvent(useAbort);
      if (targetField && !disposed && !activeSessionEndedEmitted && activeField === null) {
        activeSessionEndedEmitted = true;
        emitIfAlive({ type: "stopped", fieldName: targetField });
      }
      return released;
    },

    dispose() {
      disposed = true;
      ++opSeq;
      latestOpKind = "dispose";
      ++activeSessionId;
      activeSessionEndedEmitted = true;
      micCoordinator.registerFieldDictationReleaser(null);
      resolvePendingRelease(false);
      if (activeRecognition) {
        const rec = activeRecognition;
        activeRecognition = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          rec.abort();
        } catch {
          // ignore unmount abort errors
        }
      }
      activeField = null;
      micCoordinator.release("field_dictation");
    },
  };
}
