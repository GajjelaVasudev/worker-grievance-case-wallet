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
      className="rounded-lg border border-stone-300 bg-stone-50/90 p-5 space-y-4 text-sm text-stone-800 leading-relaxed"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-stone-900">
            {isFirstTimeIntro ? "Welcome to Voice Navigation" : "How Voice Navigation Works"}
          </h3>
          <p className="text-xs text-stone-600">
            Optional hands-free shortcuts alongside your manual and keyboard controls.
          </p>
        </div>
        <button
          type="button"
          data-testid="voice-onboarding-dismiss-btn"
          onClick={onDismiss}
          className="rounded-md border border-stone-300 bg-white hover:bg-stone-100 px-3 py-1.5 text-xs font-medium text-stone-900"
        >
          {isFirstTimeIntro ? "Got it, continue" : "Close guide"}
        </button>
      </div>

      <ol className="space-y-1.5 text-xs sm:text-sm text-stone-800 list-decimal pl-5">
        {VOICE_ONBOARDING_STEPS.map((step, idx) => (
          <li key={idx}>{step}</li>
        ))}
      </ol>

      <div className="rounded-md border border-stone-200 bg-white p-3.5 space-y-1.5 text-xs text-stone-700">
        <div className="font-semibold text-stone-900">Important Privacy &amp; Browser Notes</div>
        <ul className="list-disc pl-4 space-y-1">
          {VOICE_ONBOARDING_NOTICES.map((notice, idx) => (
            <li key={idx}>{notice}</li>
          ))}
        </ul>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-stone-900">
            Try here ({CONTEXT_LABELS[screenContext]})
          </span>
          <button
            type="button"
            data-testid="voice-onboarding-toggle-all-btn"
            onClick={() => setShowAllExamples((prev) => !prev)}
            className="text-xs font-medium text-indigo-800 underline"
          >
            {showAllExamples ? "Show fewer examples" : "See all supported examples"}
          </button>
        </div>

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {contextualExamples.map((ex) => (
            <li key={ex.command} className="rounded-md border border-stone-200 bg-white px-3 py-2">
              <div className="font-semibold text-stone-900">&ldquo;{ex.command}&rdquo;</div>
              <div className="text-stone-600">{ex.explanation}</div>
            </li>
          ))}
        </ul>
      </div>

      {showAllExamples && (
        <div className="border-t border-stone-200 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {VOICE_ONBOARDING_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="font-semibold text-stone-900">{group.title}</div>
              <ul className="space-y-1 text-stone-700">
                {group.items.map((item) => (
                  <li key={item.command}>
                    <strong>&ldquo;{item.command}&rdquo;</strong> &mdash; {item.explanation}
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
