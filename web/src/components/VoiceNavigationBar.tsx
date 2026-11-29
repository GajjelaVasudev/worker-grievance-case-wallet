import { useEffect, useRef, useState } from "react";
import type { MicCoordinator, MicOwner } from "../voice/micCoordinator";
import {
  formatSpeechRecognitionError,
  getSpeechRecognitionConstructor,
  isVoiceNavigationSupported,
  matchVoiceCommand,
  type SpeechRecognitionLike,
  VOICE_COMMANDS,
  type VoiceCommandDefinition,
} from "../voice/voiceCommands";

interface VoiceNavigationBarProps {
  micCoordinator: MicCoordinator;
  activeMicOwner: MicOwner;
  onCommand: (command: VoiceCommandDefinition) => void;
}

const HANDOVER_TIMEOUT_MS = 1500;

export function VoiceNavigationBar({
  micCoordinator,
  activeMicOwner,
  onCommand,
}: VoiceNavigationBarProps) {
  const supported = isVoiceNavigationSupported();

  // Strictly OFF by default; requires explicit disclosure & opt-in.
  const [optedIn, setOptedIn] = useState(false);
  const [showDisclosure, setShowDisclosure] = useState(false);
  const [disclosureAccepted, setDisclosureAccepted] = useState(false);
  const [listening, setListening] = useState(false);
  const [navError, setNavError] = useState<string | null>(null);
  // Ephemeral command feedback only — never persisted or sent to Sarvam/Gemini/backend.
  const [lastHeardPhrase, setLastHeardPhrase] = useState<string | null>(null);
  const [commandFeedback, setCommandFeedback] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const pendingReleaseResolveRef = useRef<((released: boolean) => void) | null>(null);
  const pendingReleaseTimerRef = useRef<number | null>(null);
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
      setNavError(
        "Voice navigation is unavailable in this browser. All manual buttons and keyboard navigation remain active."
      );
      return;
    }

    const lock = micCoordinator.tryAcquireVoiceNav();
    if (!lock.ok) {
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
          const matched = matchVoiceCommand(spoken);
          if (!matched) {
            setCommandFeedback(
              "Unrecognized phrase (not in command allowlist) — no action executed."
            );
            continue;
          }

          setCommandFeedback(
            matched.sensitive
              ? `Recognized sensitive command "${matched.canonicalPhrase}" — awaiting explicit button confirmation.`
              : `Executed: "${matched.canonicalPhrase}".`
          );
          onCommandRef.current(matched);
        }
      };

      recognition.onerror = (ev) => {
        const msg = formatSpeechRecognitionError(ev.error);
        if (msg) {
          setNavError(msg);
        }
      };

      // Authoritative SpeechRecognition release point
      recognition.onend = () => {
        recognitionRef.current = null;
        setListening(false);
        micCoordinator.release("voice_nav");
        resolvePendingRelease(true);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      micCoordinator.release("voice_nav");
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
  }

  function handleConfirmOptIn() {
    if (!disclosureAccepted) return;
    setOptedIn(true);
    setShowDisclosure(false);
    setNavError(null);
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
    // Wipe ephemeral state immediately upon opt-out
    setLastHeardPhrase(null);
    setCommandFeedback(null);
  }

  const recorderBusy =
    activeMicOwner === "case_recorder" || activeMicOwner === "clarification_recorder";

  return (
    <aside
      aria-label="Opt-in Voice Navigation Controls"
      data-testid="voice-navigation-bar"
      className="rounded border border-slate-300 bg-white p-3.5 space-y-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900 text-sm">Voice Navigation (Optional)</span>
          <span
            data-testid="voice-nav-status-pill"
            className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-medium ${
              !supported
                ? "bg-slate-200 text-slate-700"
                : listening
                ? "bg-indigo-100 text-indigo-900"
                : recorderBusy
                ? "bg-amber-100 text-amber-900"
                : optedIn
                ? "bg-emerald-100 text-emerald-900"
                : "bg-slate-200 text-slate-800"
            }`}
          >
            {listening && (
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-indigo-600 animate-pulse" />
            )}
            <span>
              {!supported
                ? "Unsupported in this browser"
                : listening
                ? "Listening for commands..."
                : recorderBusy
                ? "Paused (Mic busy recording)"
                : optedIn
                ? "Opted in (Stopped)"
                : "OFF by default"}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!optedIn ? (
            <button
              type="button"
              disabled={!supported}
              onClick={() => {
                setNavError(null);
                setShowDisclosure((prev) => !prev);
              }}
              className="rounded border border-indigo-600 text-indigo-800 hover:bg-indigo-50 disabled:border-slate-300 disabled:text-slate-400 px-3 py-1 font-medium"
            >
              Enable Voice Navigation
            </button>
          ) : (
            <>
              {listening ? (
                <button
                  type="button"
                  aria-pressed="true"
                  onClick={stopListening}
                  className="rounded bg-slate-900 hover:bg-slate-800 px-3 py-1 font-medium text-white"
                >
                  Stop Listening
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!supported || recorderBusy}
                  onClick={startListening}
                  className="rounded bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 px-3 py-1 font-medium text-white"
                >
                  Start Listening
                </button>
              )}
              <button
                type="button"
                onClick={handleOptOut}
                className="rounded border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1 text-slate-800"
              >
                Turn Off &amp; Opt Out
              </button>
            </>
          )}
        </div>
      </div>

      {!supported && (
        <div className="rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
          Browser SpeechRecognition is unavailable here (supported mainly in desktop/Android Chrome
          and Edge over localhost or HTTPS). All manual buttons and keyboard navigation remain fully available.
        </div>
      )}

      {showDisclosure && !optedIn && (
        <div
          data-testid="voice-nav-privacy-disclosure"
          className="rounded border border-indigo-200 bg-indigo-50 p-3 space-y-2"
        >
          <div className="font-semibold text-indigo-950">Voice Navigation Privacy Disclosure</div>
          <p className="text-[11px] text-indigo-950">
            Voice navigation is off by default. Enabling it uses your browser&apos;s{" "}
            <code>SpeechRecognition</code> API, which may send short command audio to your browser
            vendor&apos;s speech service. Recognized command phrases are strictly ephemeral (never
            saved to your case, timeline, or storage) and are <strong>never</strong> sent to Sarvam AI
            or Google Gemini. Sensitive actions always require a second manual click.
          </p>
          <label className="flex items-start gap-2 cursor-pointer text-slate-900">
            <input
              type="checkbox"
              checked={disclosureAccepted}
              onChange={(e) => setDisclosureAccepted(e.target.checked)}
              className="mt-0.5"
            />
            <span>I understand and consent to enable opt-in browser voice navigation.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!disclosureAccepted || recorderBusy}
              onClick={handleConfirmOptIn}
              className="rounded bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 px-3 py-1 font-medium text-white"
            >
              Opt In &amp; Start Listening
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDisclosure(false);
                setDisclosureAccepted(false);
              }}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-800"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {navError && (
        <div role="alert" className="rounded border border-red-200 bg-red-50 p-2 text-[11px] text-red-900">
          {navError}
        </div>
      )}

      {/* Ephemeral live feedback region — cleared on opt-out, never saved */}
      {(lastHeardPhrase || commandFeedback) && (
        <div
          role="status"
          aria-live="polite"
          className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-800 flex flex-wrap justify-between gap-2"
        >
          <span>
            {lastHeardPhrase ? (
              <>
                Heard (ephemeral): &ldquo;<strong>{lastHeardPhrase}</strong>&rdquo;
              </>
            ) : null}
          </span>
          {commandFeedback && <span className="font-medium text-slate-900">{commandFeedback}</span>}
        </div>
      )}

      <details className="text-[11px] text-slate-700">
        <summary className="cursor-pointer font-medium text-slate-800">
          Supported voice commands ({VOICE_COMMANDS.length} allowlisted) &mdash; manual &amp; keyboard controls always available
        </summary>
        <ul className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
          {VOICE_COMMANDS.map((cmd) => (
            <li key={cmd.id} className="rounded border border-slate-200 bg-slate-50 px-2 py-1">
              <div className="font-semibold text-slate-900">
                &ldquo;{cmd.canonicalPhrase}&rdquo;
                {cmd.sensitive && (
                  <span className="ml-1 rounded bg-orange-100 px-1 text-[10px] text-orange-900">
                    Needs click confirm
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-600">{cmd.description}</div>
            </li>
          ))}
        </ul>
      </details>
    </aside>
  );
}
