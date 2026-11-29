import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { MicCoordinator, MicOwner } from "../voice/micCoordinator";
import {
  formatSpeechRecognitionError,
  getSpeechRecognitionConstructor,
  isVoiceNavigationSupported,
  matchVoiceCommand,
  type SpeechRecognitionLike,
  type VoiceCommandDefinition,
} from "../voice/voiceCommands";
import {
  loadOnboardingDismissed,
  type OnboardingScreenContext,
  saveOnboardingDismissed,
} from "../voice/voiceOnboarding";
import { describeVoiceNavState, type VoiceNavInteractionState } from "../voice/voiceWorkflowHelpers";
import { VoiceOnboardingGuide } from "./VoiceOnboardingGuide";

export interface VoiceNavigationBarHandle {
  stopListening: () => Promise<void>;
  optOut: () => Promise<void>;
  openPrivacyInfo: () => void;
  openHelp: () => void;
  closeOverlays: () => boolean;
  reportFeedback: (state: VoiceNavInteractionState, message: string) => void;
}

interface VoiceNavigationBarProps {
  micCoordinator: MicCoordinator;
  activeMicOwner: MicOwner;
  screenContext: OnboardingScreenContext;
  onCommand: (command: VoiceCommandDefinition, spokenPhrase?: string) => void;
}

const HANDOVER_TIMEOUT_MS = 1500;

export const VoiceNavigationBar = forwardRef<VoiceNavigationBarHandle, VoiceNavigationBarProps>(
  function VoiceNavigationBar({ micCoordinator, activeMicOwner, screenContext, onCommand }, ref) {
    const supported = isVoiceNavigationSupported();

    // Strictly OFF by default; requires explicit disclosure & opt-in.
    const [optedIn, setOptedIn] = useState(false);
    const [showDisclosure, setShowDisclosure] = useState(false);
    const [disclosureAccepted, setDisclosureAccepted] = useState(false);
    const [listening, setListening] = useState(false);
    const [interactionState, setInteractionState] = useState<VoiceNavInteractionState>("off");
    const [navError, setNavError] = useState<string | null>(null);

    // Onboarding state (boolean dismissal only — zero transcript persistence).
    const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() =>
      loadOnboardingDismissed()
    );
    const [showOnboarding, setShowOnboarding] = useState(false);
    const [isFirstTimeIntro, setIsFirstTimeIntro] = useState(false);

    // Ephemeral command feedback only — never persisted or sent to Sarvam/Gemini/backend.
    const [lastHeardPhrase, setLastHeardPhrase] = useState<string | null>(null);
    const [commandFeedback, setCommandFeedback] = useState<string | null>(null);

    const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
    const pendingReleaseResolveRef = useRef<((released: boolean) => void) | null>(null);
    const pendingReleaseTimerRef = useRef<number | null>(null);
    const optedInRef = useRef(optedIn);
    optedInRef.current = optedIn;
    const onCommandRef = useRef(onCommand);
    onCommandRef.current = onCommand;

    function resolvePendingRelease(released: boolean) {
      if (pendingReleaseTimerRef.current !== null) {
        window.clearTimeout(pendingReleaseTimerRef.current);
        pendingReleaseTimerRef.current = null;
      }
      const resolver = pendingReleaseResolveRef.current;
      pendingReleaseResolveRef.current = null;
      if (resolver) {
        resolver(released);
      }
    }

    function releaseViaEndEvent(useAbort = false): Promise<boolean> {
      const rec = recognitionRef.current;
      if (!rec) {
        micCoordinator.release("voice_nav");
        setListening(false);
        return Promise.resolve(true);
      }
      if (pendingReleaseResolveRef.current) {
        return Promise.resolve(false);
      }
      return new Promise<boolean>((resolve) => {
        pendingReleaseResolveRef.current = resolve;
        pendingReleaseTimerRef.current = window.setTimeout(() => {
          pendingReleaseTimerRef.current = null;
          const staleResolver = pendingReleaseResolveRef.current;
          pendingReleaseResolveRef.current = null;
          if (staleResolver) {
            setInteractionState("mic_error");
            staleResolver(false);
          }
        }, HANDOVER_TIMEOUT_MS);

        try {
          if (useAbort) {
            rec.abort();
          } else {
            rec.stop();
          }
        } catch {
          resolvePendingRelease(false);
        }
      });
    }

    // Register real SpeechRecognition.onend handover releaser with coordinator
    useEffect(() => {
      micCoordinator.registerVoiceNavReleaser(() => releaseViaEndEvent(false));
      return () => {
        micCoordinator.registerVoiceNavReleaser(null);
      };
    }, [micCoordinator]);

    // Clean up on unmount (never leave microphone open)
    useEffect(() => {
      return () => {
        if (pendingReleaseTimerRef.current !== null) {
          window.clearTimeout(pendingReleaseTimerRef.current);
        }
        if (recognitionRef.current) {
          try {
            recognitionRef.current.abort();
          } catch {
            // ignore cleanup failure
          }
          recognitionRef.current = null;
        }
        micCoordinator.release("voice_nav");
      };
    }, [micCoordinator]);

    function startListening() {
      setNavError(null);
      setCommandFeedback(null);

      const SpeechCtor = getSpeechRecognitionConstructor();
      if (!SpeechCtor) {
        setInteractionState("mic_error");
        setNavError(
          "Voice navigation is unavailable in this browser. All manual buttons and keyboard navigation remain active."
        );
        return;
      }

      const lock = micCoordinator.tryAcquireVoiceNav();
      if (!lock.ok) {
        setInteractionState("mic_error");
        setNavError(lock.reason);
        return;
      }

      try {
        const recognition = new SpeechCtor();
        recognition.lang = "en-IN";
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onresult = (ev) => {
          const startIdx = ev.resultIndex ?? 0;
          for (let i = startIdx; i < ev.results.length; i += 1) {
            const result = ev.results[i];
            if (!result || result.isFinal === false) continue;
            const spoken = result[0]?.transcript?.trim() ?? "";
            if (!spoken) continue;

            // Keep strictly in ephemeral React state; never persisted or forwarded externally.
            setLastHeardPhrase(spoken);
            setInteractionState("processing");

            const matched = matchVoiceCommand(spoken);
            if (!matched) {
              setInteractionState("unrecognized");
              setCommandFeedback(
                "Command not recognised or unsupported — only listed voice commands trigger actions."
              );
              continue;
            }

            setInteractionState("executed");
            setCommandFeedback(
              matched.sensitive
                ? `Recognised "${matched.canonicalPhrase}" — awaiting your explicit click confirmation.`
                : `Recognised "${matched.canonicalPhrase}" — performing action.`
            );
            onCommandRef.current(matched, spoken);
          }
        };

        recognition.onerror = (ev) => {
          const msg = formatSpeechRecognitionError(ev.error);
          if (msg) {
            if (ev.error === "not-allowed" || ev.error === "service-not-allowed" || ev.error === "audio-capture") {
              setInteractionState("mic_error");
            }
            setNavError(msg);
          }
        };

        // Authoritative SpeechRecognition release point
        recognition.onend = () => {
          recognitionRef.current = null;
          setListening(false);
          micCoordinator.release("voice_nav");
          setInteractionState((prev) => {
            if (!optedInRef.current) return "off";
            return prev === "mic_error" ? "mic_error" : "ready";
          });
          resolvePendingRelease(true);
        };

        recognitionRef.current = recognition;
        recognition.start();
        setListening(true);
        setInteractionState("listening");
      } catch {
        recognitionRef.current = null;
        setListening(false);
        micCoordinator.release("voice_nav");
        setInteractionState("mic_error");
        setNavError(
          "Could not start browser voice recognition. Check microphone permissions or use manual controls."
        );
      }
    }

    async function stopListening() {
      setNavError(null);
      const released = await releaseViaEndEvent(false);
      if (!released) {
        await releaseViaEndEvent(true);
      }
      if (optedInRef.current) {
        setInteractionState("ready");
        setCommandFeedback("Listening stopped. You remain opted in — start listening again anytime.");
      }
    }

    function handleConfirmOptIn() {
      if (!disclosureAccepted) return;
      setOptedIn(true);
      setShowDisclosure(false);
      setNavError(null);
      if (!onboardingDismissed) {
        setIsFirstTimeIntro(true);
        setShowOnboarding(true);
      }
      startListening();
    }

    async function handleOptOut() {
      setNavError(null);
      if (recognitionRef.current) {
        const released = await releaseViaEndEvent(true);
        if (!released) {
          recognitionRef.current = null;
          setListening(false);
          micCoordinator.release("voice_nav");
        }
      }
      setOptedIn(false);
      setShowDisclosure(false);
      setDisclosureAccepted(false);
      setInteractionState("off");
      // Wipe ephemeral state immediately upon opt-out
      setLastHeardPhrase(null);
      setCommandFeedback(null);
    }

    function handleDismissOnboarding() {
      setShowOnboarding(false);
      if (isFirstTimeIntro) {
        setOnboardingDismissed(true);
        saveOnboardingDismissed(true);
      }
      setIsFirstTimeIntro(false);
    }

    function handleOpenHelp() {
      setIsFirstTimeIntro(false);
      setShowOnboarding(true);
    }

    useImperativeHandle(ref, () => ({
      stopListening,
      optOut: handleOptOut,
      openPrivacyInfo: () => setShowDisclosure(true),
      openHelp: handleOpenHelp,
      closeOverlays: () => {
        if (showDisclosure) {
          setShowDisclosure(false);
          return true;
        }
        if (showOnboarding) {
          handleDismissOnboarding();
          return true;
        }
        return false;
      },
      reportFeedback: (state, message) => {
        setInteractionState(state);
        setCommandFeedback(message);
      },
    }));

    const recorderBusy =
      activeMicOwner === "case_recorder" || activeMicOwner === "clarification_recorder";
    const statusBadge = describeVoiceNavState({
      supported,
      optedIn,
      listening,
      interactionState,
      activeMicOwner,
    });

    return (
      <aside
        aria-label="Opt-in Voice Navigation Controls"
        data-testid="voice-navigation-bar"
        className="rounded-lg border border-stone-300 bg-white p-4 space-y-3 text-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-stone-900">Voice Navigation</span>
            <span
              data-testid="voice-nav-status-pill"
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadge.toneClass}`}
            >
              {listening && (
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-indigo-600 animate-pulse" />
              )}
              <span>{statusBadge.label}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              data-testid="voice-nav-help-btn"
              onClick={() => (showOnboarding ? handleDismissOnboarding() : handleOpenHelp())}
              className="rounded-md border border-stone-300 bg-stone-50 hover:bg-stone-100 px-2.5 py-1.5 font-medium text-stone-800"
            >
              {showOnboarding ? "Hide voice guide" : "How voice navigation works"}
            </button>

            <button
              type="button"
              data-testid="voice-nav-privacy-btn"
              onClick={() => setShowDisclosure((prev) => !prev)}
              className="rounded-md border border-stone-300 bg-stone-50 hover:bg-stone-100 px-2.5 py-1.5 font-medium text-stone-800"
            >
              Privacy info
            </button>

            {!optedIn ? (
              <button
                type="button"
                data-testid="voice-nav-enable-btn"
                disabled={!supported}
                onClick={() => {
                  setNavError(null);
                  setShowDisclosure((prev) => !prev);
                }}
                className="rounded-md bg-indigo-700 hover:bg-indigo-800 disabled:bg-stone-300 px-3 py-1.5 font-medium text-white"
              >
                Enable Voice Navigation
              </button>
            ) : (
              <>
                {listening ? (
                  <button
                    type="button"
                    aria-pressed="true"
                    data-testid="voice-nav-stop-btn"
                    onClick={stopListening}
                    className="rounded-md bg-stone-900 hover:bg-stone-800 px-3 py-1.5 font-medium text-white"
                  >
                    Stop Listening
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="voice-nav-start-btn"
                    disabled={!supported || recorderBusy}
                    onClick={startListening}
                    className="rounded-md bg-indigo-700 hover:bg-indigo-800 disabled:bg-stone-300 px-3 py-1.5 font-medium text-white"
                  >
                    Start Listening
                  </button>
                )}
                <button
                  type="button"
                  data-testid="voice-nav-opt-out-btn"
                  onClick={handleOptOut}
                  className="rounded-md border border-stone-300 bg-white hover:bg-stone-100 px-2.5 py-1.5 text-stone-800"
                >
                  Turn Off
                </button>
              </>
            )}
          </div>
        </div>

        {!supported && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 leading-relaxed">
            Browser voice recognition is unavailable here (supported mainly in desktop/Android Chrome and
            Edge over HTTPS or localhost, and not offline). Manual buttons and keyboard navigation work fully.
          </div>
        )}

        {showDisclosure && (
          <div
            data-testid="voice-nav-privacy-disclosure"
            className="rounded-md border border-indigo-200 bg-indigo-50/70 p-4 space-y-2.5 text-xs text-stone-800 leading-relaxed"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-indigo-950 text-sm">
                Voice Navigation Privacy &amp; Microphone Disclosure
              </div>
              {optedIn && (
                <button
                  type="button"
                  onClick={() => setShowDisclosure(false)}
                  className="rounded border border-stone-300 bg-white px-2.5 py-1 text-xs text-stone-800"
                >
                  Close
                </button>
              )}
            </div>
            <p>
              Voice navigation is <strong>off by default</strong> and never listens when stopped. It uses
              your browser&apos;s <code>SpeechRecognition</code> service, which requires microphone
              permission and may send short command audio to your browser vendor&apos;s speech service (it
              does not work offline or in all browsers).
            </p>
            <p>
              Recognised commands remain strictly ephemeral — never saved to your case, timeline, or
              storage — and are <strong>never</strong> sent to Sarvam AI or Google Gemini. Sensitive actions
              always require a second manual click.
            </p>

            {!optedIn && (
              <>
                <label className="flex items-start gap-2 cursor-pointer text-stone-900 pt-1">
                  <input
                    type="checkbox"
                    checked={disclosureAccepted}
                    onChange={(e) => setDisclosureAccepted(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>I understand and want to enable opt-in voice navigation.</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="voice-nav-confirm-opt-in-btn"
                    disabled={!disclosureAccepted || recorderBusy}
                    onClick={handleConfirmOptIn}
                    className="rounded-md bg-indigo-700 hover:bg-indigo-800 disabled:bg-stone-300 px-3 py-1.5 font-medium text-white"
                  >
                    Opt In &amp; Start Listening
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowDisclosure(false);
                      setDisclosureAccepted(false);
                    }}
                    className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-stone-800"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <VoiceOnboardingGuide
          open={showOnboarding}
          isFirstTimeIntro={isFirstTimeIntro}
          screenContext={screenContext}
          onDismiss={handleDismissOnboarding}
        />

        {navError && (
          <div
            role="alert"
            data-testid="voice-nav-error"
            className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 leading-relaxed"
          >
            {navError}
          </div>
        )}

        {/* Ephemeral live feedback region — cleared on opt-out, never saved */}
        {(lastHeardPhrase || commandFeedback) && (
          <div
            role="status"
            aria-live="polite"
            data-testid="voice-nav-feedback"
            className="rounded-md border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-800 flex flex-wrap justify-between gap-2"
          >
            <span>
              {lastHeardPhrase ? (
                <>
                  Heard (not saved): &ldquo;<strong>{lastHeardPhrase}</strong>&rdquo;
                </>
              ) : null}
            </span>
            {commandFeedback && <span className="font-medium text-stone-900">{commandFeedback}</span>}
          </div>
        )}
      </aside>
    );
  }
);
