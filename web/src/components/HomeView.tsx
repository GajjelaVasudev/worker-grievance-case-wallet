import type { CapabilitiesResponse, GrievanceCase } from "../api/client";
import {
  ChevronRightIcon,
  MicIcon,
  RupeeIcon,
  ShieldIcon,
  SparklesIcon,
} from "./ui/Icons";
import { CaseStatusBadge, LilacCard, StatusPill } from "./ui/LilacPrimitives";

interface HomeViewProps {
  capabilities: CapabilitiesResponse | null;
  cases: GrievanceCase[];
  casesLoading: boolean;
  casesError: string | null;
  online: boolean;
  onStartVoiceComplaint: (topicHint?: string) => void;
  onOpenMyCases: () => void;
  onOpenCase: (caseId: string) => void;
  onRetryLoad: () => void;
}

const COMMON_PROBLEMS: Array<{ label: string; tone: "lilac" | "success" }> = [
  { label: "Weekly payout shortfall", tone: "lilac" },
  { label: "Bonus or incentive missing", tone: "success" },
  { label: "Completed orders not paid", tone: "lilac" },
];

export function HomeView({
  capabilities,
  cases,
  casesLoading,
  casesError,
  online,
  onStartVoiceComplaint,
  onOpenMyCases,
  onOpenCase,
  onRetryLoad,
}: HomeViewProps) {
  const latestCase = cases[0] ?? null;
  const activeDetails = latestCase
    ? latestCase.confirmed_details ?? latestCase.draft_details
    : null;

  return (
    <div id="home-section" tabIndex={-1} className="space-y-6 focus:outline-none">
      {/* Greeting & Trust Header */}
      <section className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusPill tone="lilac" dot>
            {capabilities?.app_name ?? "Worker Grievance Case Wallet"}
          </StatusPill>
          <StatusPill tone={online ? "success" : "warning"}>
            {online ? "Local Wallet Ready" : "Offline — Network Needed"}
          </StatusPill>
        </div>

        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink leading-tight">
          Speak up about missing pay
        </h2>
        <p className="text-base text-ink-muted leading-relaxed max-w-xl">
          Record payment shortfalls, incentive issues, or deductions in your own language and keep all
          supporting proof in one safe place.
        </p>
      </section>

      {/* Hero Concentric Voice Hub (Stitch 01-home) */}
      <LilacCard className="bg-gradient-to-b from-surface to-surface-low/60 py-8 px-6">
        <div className="flex flex-col items-center justify-center text-center space-y-4">
          <div className="relative flex items-center justify-center w-60 h-60 sm:w-64 sm:h-64">
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-lilac-fixed/40 animate-ping opacity-30"
              style={{ animationDuration: "4s" }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-4 rounded-full bg-lilac-tint/80 border border-lilac-ring/40"
            />
            <div
              aria-hidden="true"
              className="absolute inset-8 rounded-full bg-surface shadow-lilac-sm flex items-center justify-center"
            >
              <div className="w-full h-full rounded-full bg-gradient-to-tr from-lilac-tint/70 via-surface-low to-transparent" />
            </div>

            <button
              type="button"
              data-testid="home-tap-speak-btn"
              onClick={() => onStartVoiceComplaint()}
              aria-label="Speak about a problem in your own language"
              className="relative z-10 w-28 h-28 rounded-full bg-ink text-lilac-fixed shadow-lilac-hub flex flex-col items-center justify-center gap-1 hover:scale-[1.03] active:scale-95 transition-transform focus:outline-none focus:ring-4 focus:ring-violet-action/40"
            >
              <MicIcon className="w-10 h-10 text-lilac-ring" />
              <span className="text-xs font-semibold tracking-wide text-white">Tap &amp; Speak</span>
            </button>
          </div>

          <div className="space-y-1">
            <h3 className="text-xl font-bold text-ink">Speak about a problem</h3>
            <p className="text-xs sm:text-sm text-ink-muted">
              Supports Hindi, Hinglish, English, Tamil, Telugu, Kannada, Bengali &amp; more (via consent-gated Sarvam ASR)
            </p>
          </div>
        </div>
      </LilacCard>

      {/* Common Problems Quick Prompts */}
      <section className="space-y-3" aria-label="Common payment issues">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            Common problems you can report
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-violet-deep">
            <SparklesIcon className="w-3.5 h-3.5" />
            <span>Quick start</span>
          </span>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {COMMON_PROBLEMS.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onStartVoiceComplaint(item.label)}
              className="min-h-[44px] rounded-full bg-surface border border-surface-dim/80 hover:border-lilac-ring hover:bg-surface-low px-4 py-2 text-sm font-semibold text-ink shadow-lilac-sm flex items-center gap-2.5 active:scale-[0.99] transition-all"
            >
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                  item.tone === "success"
                    ? "bg-success-fill text-success-ink"
                    : "bg-lilac-tint text-violet-deep"
                }`}
              >
                <RupeeIcon className="w-3.5 h-3.5" />
              </span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Dynamic Latest Case Card / Empty / Loading / Error */}
      <section className="space-y-3" aria-label="Your open grievances">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            {cases.length > 0 ? "Your Latest Case" : "Your Cases"}
          </span>
          <button
            type="button"
            onClick={onOpenMyCases}
            className="text-xs font-semibold text-violet-deep hover:underline min-h-[32px] px-1"
          >
            {cases.length > 0 ? `All ${cases.length} ${cases.length === 1 ? "Case" : "Cases"}` : "Open My Cases"}
          </button>
        </div>

        {casesLoading && cases.length === 0 ? (
          <LilacCard className="animate-pulse space-y-3">
            <div className="h-5 w-40 rounded-full bg-surface-container" />
            <div className="h-4 w-64 rounded-full bg-surface-low" />
          </LilacCard>
        ) : casesError ? (
          <LilacCard className="border-warning-ink/30 bg-warning-fill/40 space-y-3">
            <div className="text-sm font-semibold text-warning-ink">Unable to load your cases</div>
            <p className="text-xs text-ink-muted">{casesError}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white"
            >
              Retry
            </button>
          </LilacCard>
        ) : !latestCase ? (
          <LilacCard testId="home-empty-cases" className="space-y-3 bg-surface-low/60">
            <div className="text-base font-semibold text-ink">No grievances recorded yet</div>
            <p className="text-sm text-ink-muted leading-relaxed">
              Tap <strong>Tap &amp; Speak</strong> above to describe a payment issue in your own voice, or
              open <strong>My Cases</strong> to create a typed draft manually.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onOpenMyCases}
                className="min-h-[44px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-4 py-2 text-xs font-semibold text-violet-label"
              >
                Create Manual Draft
              </button>
            </div>
          </LilacCard>
        ) : (
          <button
            type="button"
            data-testid="home-latest-case-card"
            onClick={() => onOpenCase(latestCase.id)}
            className="w-full text-left rounded-2xl bg-surface border border-surface-dim/70 p-4 sm:p-5 shadow-lilac-card hover:border-lilac-ring active:scale-[0.99] transition-all space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-ink capitalize">
                    {latestCase.platform} &middot; {latestCase.summary_title ?? "Payment Discrepancy"}
                  </span>
                  <CaseStatusBadge status={latestCase.status} />
                </div>
                <p className="text-xs text-ink-muted truncate">
                  {latestCase.case_code} &middot;{" "}
                  {activeDetails?.payout_cycle_raw
                    ? `Period: ${activeDetails.payout_cycle_raw}`
                    : "Period not set yet"}
                </p>
              </div>

              <div className="flex flex-col items-end shrink-0">
                <span className="text-lg font-extrabold text-ink tabular-nums">
                  {activeDetails?.discrepancy_amount_inr !== null &&
                  activeDetails?.discrepancy_amount_inr !== undefined
                    ? `₹${activeDetails.discrepancy_amount_inr}`
                    : "Amount pending"}
                </span>
                <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-violet-deep mt-0.5">
                  <span>Open</span>
                  <ChevronRightIcon className="w-4 h-4" />
                </span>
              </div>
            </div>

            <div className="pt-2.5 border-t border-surface-low flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <span>
                {latestCase.voice_recordings.length} recording(s) &middot;{" "}
                {latestCase.evidence_items.length} evidence file(s)
              </span>
              <span>Updated {new Date(latestCase.updated_at).toLocaleDateString()}</span>
            </div>
          </button>
        )}
      </section>

      {/* Honest Grounding Privacy Card */}
      <div className="rounded-2xl bg-surface-low border border-surface-dim/60 p-4 flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-lilac-tint text-violet-deep flex items-center justify-center shrink-0">
          <ShieldIcon className="w-5 h-5" />
        </div>
        <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
          Your recordings and documents stay inside your local Case Wallet. Nothing is sent to Sarvam
          AI or Google Gemini without your explicit consent, and confirming locally never submits a
          complaint automatically.
        </p>
      </div>
    </div>
  );
}
