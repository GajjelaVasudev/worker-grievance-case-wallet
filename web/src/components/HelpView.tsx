import type { CapabilitiesResponse, HealthResponse } from "../api/client";
import { LockIcon, ShieldIcon, SparklesIcon } from "./ui/Icons";
import { LilacCard, StatusPill } from "./ui/LilacPrimitives";
import {
  VOICE_ONBOARDING_GROUPS,
  VOICE_ONBOARDING_NOTICES,
  VOICE_ONBOARDING_STEPS,
} from "../voice/voiceOnboarding";

interface HelpViewProps {
  health: HealthResponse | null;
  capabilities: CapabilitiesResponse | null;
  online: boolean;
  canInstallPwa: boolean;
  isStandalone: boolean;
  onInstallPwa: () => void;
  onOpenVoiceGuide: () => void;
  onOpenPrivacyDisclosure: () => void;
}

export function HelpView({
  health,
  capabilities,
  online,
  canInstallPwa,
  isStandalone,
  onInstallPwa,
  onOpenVoiceGuide,
  onOpenPrivacyDisclosure,
}: HelpViewProps) {
  return (
    <div id="help-section" tabIndex={-1} className="space-y-5 focus:outline-none">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-ink">Help &amp; Privacy</h2>
        <p className="text-sm text-ink-muted">
          Learn how voice navigation works, inspect privacy guarantees, and check service readiness.
        </p>
      </div>

      {/* PWA Installation & Connectivity Status */}
      <LilacCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink">App Status &amp; Connectivity</h3>
          <StatusPill tone={online ? "success" : "warning"}>
            {online ? "Connected" : "Offline"}
          </StatusPill>
        </div>

        <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
          {online
            ? "You are connected. Recording uploads, Sarvam transcription, Gemini extraction, and case saves require active internet access to reach the Case Wallet server."
            : "You are offline. You can inspect this app shell, but recording uploads, Sarvam transcription, Gemini extraction, and case synchronization require an internet connection."}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-2xl bg-surface-low p-3">
            <div className="text-ink-muted font-medium">Wallet Server</div>
            <div className="font-bold text-ink mt-0.5">
              {health ? `${health.status} (DB: ${health.database})` : "Checking..."}
            </div>
          </div>
          <div className="rounded-2xl bg-surface-low p-3">
            <div className="text-ink-muted font-medium">Sarvam ASR</div>
            <div className="font-bold text-ink mt-0.5">
              {capabilities?.asr.configured
                ? `Configured (${capabilities.asr.model ?? "saaras"})`
                : capabilities?.asr.status_code ?? "Not set"}
            </div>
          </div>
          <div className="rounded-2xl bg-surface-low p-3">
            <div className="text-ink-muted font-medium">Gemini Extraction</div>
            <div className="font-bold text-ink mt-0.5">
              {capabilities?.llm.configured
                ? `Configured (${capabilities.llm.model ?? "gemini"})`
                : capabilities?.llm.status_code ?? "Not set"}
            </div>
          </div>
        </div>

        {canInstallPwa && !isStandalone && (
          <button
            type="button"
            onClick={onInstallPwa}
            className="min-h-[44px] rounded-full bg-ink hover:bg-ink/90 px-5 py-2 text-xs font-semibold text-white inline-flex items-center gap-2"
          >
            <SparklesIcon className="w-4 h-4 text-lilac-ring" />
            <span>Install Case Wallet App</span>
          </button>
        )}
        {isStandalone && (
          <StatusPill tone="success">Installed as Standalone App</StatusPill>
        )}
      </LilacCard>

      {/* Voice Navigation Guide Summary */}
      <LilacCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink">Using Optional Voice Navigation</h3>
          <button
            type="button"
            onClick={onOpenVoiceGuide}
            className="rounded-full bg-lilac-tint hover:bg-lilac-fixed px-3.5 py-1.5 text-xs font-semibold text-violet-label"
          >
            Open Interactive Guide
          </button>
        </div>

        <ol className="list-decimal pl-5 space-y-1.5 text-sm text-ink leading-relaxed">
          {VOICE_ONBOARDING_STEPS.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>

        <div className="rounded-2xl bg-surface-low p-4 space-y-2 text-xs text-ink-muted">
          <div className="font-bold text-ink flex items-center gap-1.5">
            <LockIcon className="w-4 h-4 text-violet-deep" />
            <span>Privacy &amp; Browser Disclosures</span>
          </div>
          <ul className="list-disc pl-4 space-y-1">
            {VOICE_ONBOARDING_NOTICES.map((notice, i) => (
              <li key={i}>{notice}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={onOpenPrivacyDisclosure}
            className="mt-1 inline-flex items-center gap-1 font-semibold text-violet-deep underline"
          >
            Inspect Voice Privacy Disclosure
          </button>
        </div>
      </LilacCard>

      {/* Supported Voice Command Reference */}
      <LilacCard className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldIcon className="w-5 h-5 text-violet-deep" />
          <h3 className="text-base font-bold text-ink">Implemented Voice Command Examples</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {VOICE_ONBOARDING_GROUPS.map((group) => (
            <div key={group.title} className="rounded-2xl bg-surface-low p-3.5 space-y-1.5">
              <div className="font-bold text-ink">{group.title}</div>
              <ul className="space-y-1 text-ink-muted">
                {group.items.map((item) => (
                  <li key={item.command}>
                    <span className="font-semibold text-ink">&ldquo;{item.command}&rdquo;</span> &mdash;{" "}
                    {item.explanation}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </LilacCard>
    </div>
  );
}
