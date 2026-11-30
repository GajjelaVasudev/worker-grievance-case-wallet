import { useState } from "react";
import {
  getContextualOnboardingExamples,
  type OnboardingScreenContext,
  VOICE_ONBOARDING_GROUPS,
  VOICE_ONBOARDING_NOTICES,
  VOICE_ONBOARDING_STEPS,
} from "../voice/voiceOnboarding";

interface VoiceOnboardingGuideProps {
  open: boolean;
  isFirstTimeIntro: boolean;
  screenContext: OnboardingScreenContext;
  onDismiss: () => void;
}

const CONTEXT_LABELS: Record<OnboardingScreenContext, string> = {
  home: "Wallet Home",
  recorder: "Voice Recorder",
  clarification: "Clarification Questions",
  review: "Case Review",
  evidence: "Evidence Checklist",
};

export function VoiceOnboardingGuide({
  open,
  isFirstTimeIntro,
  screenContext,
  onDismiss,
}: VoiceOnboardingGuideProps) {
  const [showAllExamples, setShowAllExamples] = useState(false);

  if (!open) return null;

  const contextualExamples = getContextualOnboardingExamples(screenContext);

  return (
    <section
      role="region"
      aria-label="How Voice Navigation Works"
      data-testid="voice-onboarding-guide"
      className="rounded-2xl border border-lilac-ring/60 bg-surface-low p-5 space-y-4 text-sm text-ink leading-relaxed"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-ink">
            {isFirstTimeIntro ? "Welcome to Voice Navigation" : "How Voice Navigation Works"}
          </h3>
          <p className="text-xs text-ink-muted">
            Optional hands-free shortcuts alongside your manual and keyboard controls.
          </p>
        </div>
        <button
          type="button"
          data-testid="voice-onboarding-dismiss-btn"
          onClick={onDismiss}
          className="rounded-full border border-surface-dim bg-surface hover:bg-lilac-tint px-4 py-1.5 text-xs font-semibold text-ink"
        >
          {isFirstTimeIntro ? "Got it, continue" : "Close guide"}
        </button>
      </div>

      <ol className="space-y-1.5 text-xs sm:text-sm text-ink list-decimal pl-5">
        {VOICE_ONBOARDING_STEPS.map((step, idx) => (
          <li key={idx}>{step}</li>
        ))}
      </ol>

      <div className="rounded-2xl border border-surface-dim/70 bg-surface p-3.5 space-y-1.5 text-xs text-ink-muted">
        <div className="font-bold text-ink">Important Privacy &amp; Browser Notes</div>
        <ul className="list-disc pl-4 space-y-1">
          {VOICE_ONBOARDING_NOTICES.map((notice, idx) => (
            <li key={idx}>{notice}</li>
          ))}
        </ul>
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-ink">
            Try here ({CONTEXT_LABELS[screenContext]})
          </span>
          <button
            type="button"
            data-testid="voice-onboarding-toggle-all-btn"
            onClick={() => setShowAllExamples((prev) => !prev)}
            className="text-xs font-semibold text-violet-deep underline"
          >
            {showAllExamples ? "Show fewer examples" : "See all supported examples"}
          </button>
        </div>

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {contextualExamples.map((ex) => (
            <li
              key={ex.command}
              className="rounded-2xl border border-surface-dim/60 bg-surface px-3.5 py-2.5"
            >
              <div className="font-bold text-ink">&ldquo;{ex.command}&rdquo;</div>
              <div className="text-ink-muted">{ex.explanation}</div>
            </li>
          ))}
        </ul>
      </div>

      {showAllExamples && (
        <div className="border-t border-surface-dim/60 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {VOICE_ONBOARDING_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="font-bold text-ink">{group.title}</div>
              <ul className="space-y-1 text-ink-muted">
                {group.items.map((item) => (
                  <li key={item.command}>
                    <strong className="text-ink">&ldquo;{item.command}&rdquo;</strong> &mdash;{" "}
                    {item.explanation}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
