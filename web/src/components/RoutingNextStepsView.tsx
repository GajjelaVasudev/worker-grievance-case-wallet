import type { GrievanceCase } from "../api/client";
import { formatPlatformDisplayName } from "../voice/postSubmissionHelpers";
import {
  AlertIcon,
  ArrowForwardIcon,
  ClockIcon,
  ExternalLinkIcon,
  FolderIcon,
  LockIcon,
  ShieldIcon,
} from "./ui/Icons";
import { CaseStatusBadge, LilacCard, NoticeBanner, StatusPill } from "./ui/LilacPrimitives";

interface RoutingNextStepsViewProps {
  selectedCase: GrievanceCase;
  onStartRecordSubmission: (preselectedChannelId?: string) => void;
  onOpenEvidence: () => void;
  onOpenTimeline: () => void;
}

/**
 * Stitch 08 Grievance Routing & Next Steps (Lilac Meadow).
 * Never invents platform grievance URLs, union contacts, or claims unverified routes are verified.
 */
export function RoutingNextStepsView({
  selectedCase,
  onStartRecordSubmission,
  onOpenEvidence,
  onOpenTimeline,
}: RoutingNextStepsViewProps) {
  const activeDetails = selectedCase.confirmed_details ?? selectedCase.draft_details;
  const platformLabel = formatPlatformDisplayName(selectedCase.platform);
  const { platform_channels: platformChannels, statutory_channels: statutoryChannels } =
    selectedCase.routing;
  const isDraft = selectedCase.status === "draft";
  const totalRoutes =
    (platformChannels.length > 0 ? platformChannels.length : 1) + statutoryChannels.length;

  return (
    <div
      id="routing-section"
      tabIndex={-1}
      data-testid="routing-next-steps-view"
      className="space-y-5 focus:outline-none focus:ring-2 focus:ring-violet-action rounded-2xl"
    >
      {/* Case Context Pill & Brief Card */}
      <LilacCard className="relative overflow-hidden space-y-3.5">
        <div
          aria-hidden="true"
          className="absolute -right-8 -top-8 w-28 h-28 rounded-full bg-lilac-fixed/40 pointer-events-none blur-xl"
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone="lilac" dot>
              {platformLabel} Partner Case
            </StatusPill>
            <CaseStatusBadge status={selectedCase.status} />
          </div>
          <StatusPill tone="neutral">
            {activeDetails?.discrepancy_amount_inr !== null &&
            activeDetails?.discrepancy_amount_inr !== undefined
              ? `₹${activeDetails.discrepancy_amount_inr} Disputed`
              : "Amount unknown"}
          </StatusPill>
        </div>

        <div className="relative z-10 space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
            Grievance Routing &amp; Next Steps ({selectedCase.case_code})
          </h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Your case details and evidence stay in your wallet. You decide where and when to lodge
            your complaint externally.
          </p>
        </div>

        <div
          data-testid="routing-external-open-disclaimer"
          className="relative z-10 rounded-2xl bg-surface-low p-3.5 flex items-start gap-2.5 text-xs text-ink-muted"
        >
          <ShieldIcon className="w-4 h-4 text-violet-deep shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-ink">Opening an external link never auto-submits your case.</strong>{" "}
            Submit directly on your chosen channel, then return here to record the date, channel, and
            ticket reference number.
          </p>
        </div>
      </LilacCard>

      {isDraft && (
        <NoticeBanner tone="warning">
          <strong>Confirm case details first:</strong> You can inspect routing options below, but
          logging an external submission requires confirming your case facts on Case Review first.
        </NoticeBanner>
      )}

      {/* Channels List Heading */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="w-2 h-2 rounded-full bg-violet-deep" />
          <span className="text-xs font-bold uppercase tracking-wider text-ink">
            Available Channels &amp; Verification Status
          </span>
        </div>
        <span className="text-xs font-semibold text-violet-deep">
          {totalRoutes} {totalRoutes === 1 ? "Option" : "Options"} Listed
        </span>
      </div>

      {/* Platform Support Channel(s) */}
      {platformChannels.length > 0 ? (
        platformChannels.map((ch) => (
          <LilacCard key={ch.id} className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-ink">{ch.channel_name}</h3>
                <div className="text-xs text-ink-muted">{ch.tier.replace(/_/g, " ")}</div>
              </div>
              <StatusPill tone="success" dot>
                Verified Route
              </StatusPill>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">{ch.instructions}</p>
            <div className="text-xs text-ink-muted">Source confirms: {ch.what_source_confirms}</div>
            {ch.source_url && (
              <a
                href={ch.source_url}
                target="_blank"
                rel="noreferrer"
                className="w-full min-h-[44px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-4 py-2.5 text-xs font-semibold text-violet-label inline-flex items-center justify-center gap-1.5"
              >
                <span>Open Verified Channel</span>
                <ExternalLinkIcon className="w-4 h-4" />
              </a>
            )}
          </LilacCard>
        ))
      ) : (
        <LilacCard
          testId="routing-platform-unverified-card"
          className="space-y-3 border-warning-ink/25"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-ink">{platformLabel} Partner Support</h3>
              <div className="text-xs text-ink-muted">In-App Help / Grievance Mechanism</div>
            </div>
            <StatusPill tone="warning" dot testId="routing-platform-verification-status">
              Requires Verification
            </StatusPill>
          </div>

          <p className="text-xs text-ink-muted leading-relaxed">
            {selectedCase.routing.reason ??
              `No external ${platformLabel} delivery-partner payout dispute URL is verified in our registry.`}
          </p>

          <div className="rounded-2xl bg-warning-fill/40 border border-warning-ink/20 p-3 flex items-start gap-2 text-xs text-warning-ink">
            <AlertIcon className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              Check your official <strong>{platformLabel} Partner App &rarr; Help / Payout Support</strong>{" "}
              or partner agreement directly. Case Wallet never invents platform grievance URLs,
              escalation emails, or guaranteed SLA response times.
            </div>
          </div>

          {!isDraft && (
            <button
              type="button"
              onClick={() => onStartRecordSubmission("worker_verified_platform_support")}
              className="w-full min-h-[44px] rounded-full bg-surface-container hover:bg-surface-high px-4 py-2 text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5"
            >
              <span>Log Submission to {platformLabel} Partner Support</span>
              <ArrowForwardIcon className="w-4 h-4" />
            </button>
          )}
        </LilacCard>
      )}

      {/* Official Statutory Portal Cards (e.g. SAMADHAN) */}
      {statutoryChannels.map((ch) => (
        <LilacCard
          key={ch.id}
          testId={`routing-channel-card-${ch.id}`}
          className="relative overflow-hidden space-y-3 border-success-mint/60"
        >
          <div
            aria-hidden="true"
            className="absolute top-0 right-0 w-24 h-24 bg-success-fill/45 rounded-bl-full pointer-events-none"
          />

          <div className="relative z-10 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-ink">{ch.channel_name}</h3>
              <div className="text-xs text-ink-muted">
                Verified source ({ch.last_verified_at})
              </div>
            </div>
            <StatusPill tone="success" dot>
              Official Portal · Verified
            </StatusPill>
          </div>

          <div className="relative z-10 space-y-1 text-xs">
            <p className="text-ink-muted leading-relaxed">{ch.instructions}</p>
            <div className="text-violet-deep font-medium break-all">{ch.source_url}</div>
            <div className="text-[11px] text-ink-muted">
              <strong>What the source confirms:</strong> {ch.what_source_confirms}
            </div>
          </div>

          <div className="relative z-10 rounded-2xl bg-surface-low p-3 flex items-start gap-2 text-xs text-ink-muted">
            <ClockIcon className="w-4 h-4 text-violet-deep shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-ink">Statutory Eligibility Caveat:</strong> {ch.disclaimer_text}
            </p>
          </div>

          <div className="relative z-10 flex flex-col sm:flex-row gap-2">
            {ch.source_url && (
              <a
                href={ch.source_url}
                target="_blank"
                rel="noreferrer"
                data-testid={`open-external-portal-${ch.id}`}
                className="flex-1 min-h-[46px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-4 py-2.5 text-xs font-semibold text-violet-label inline-flex items-center justify-center gap-1.5 shadow-sm"
              >
                <span>Open External Portal</span>
                <ExternalLinkIcon className="w-4 h-4" />
              </a>
            )}
            {!isDraft && (
              <button
                type="button"
                onClick={() => onStartRecordSubmission(ch.id)}
                className="min-h-[46px] rounded-full bg-surface-container hover:bg-surface-high px-4 py-2.5 text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5"
              >
                <span>Submitted Here</span>
                <ArrowForwardIcon className="w-4 h-4" />
              </button>
            )}
          </div>
        </LilacCard>
      ))}

      {/* Primary Action Block: I Have Submitted Externally */}
      <LilacCard className="space-y-3 shadow-lilac-card">
        <button
          type="button"
          data-testid="i-have-submitted-btn"
          disabled={isDraft}
          onClick={() => onStartRecordSubmission()}
          className="w-full min-h-[52px] rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim px-6 py-3.5 text-sm font-bold text-white inline-flex items-center justify-center gap-2 shadow-lilac-sm active:scale-[0.99] transition-transform"
        >
          <span>I Have Submitted Externally</span>
          <ArrowForwardIcon className="w-4 h-4" />
        </button>
        <p className="text-xs text-ink-muted text-center px-2">
          {isDraft
            ? "Confirm your case details on Case Review first before recording an external submission."
            : "Record your submission date, channel, ticket/reference number, and supporting evidence in your Case Wallet."}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={onOpenEvidence}
            className="min-h-[40px] rounded-full bg-surface-low hover:bg-surface-container px-4 py-2 text-xs font-semibold text-ink inline-flex items-center gap-2"
          >
            <FolderIcon className="w-4 h-4 text-violet-deep" />
            <span>Evidence Wallet ({selectedCase.evidence_items.length} files)</span>
          </button>
          <button
            type="button"
            onClick={onOpenTimeline}
            className="min-h-[40px] rounded-full bg-lilac-tint/60 hover:bg-lilac-fixed px-4 py-2 text-xs font-semibold text-violet-label inline-flex items-center gap-2"
          >
            <ClockIcon className="w-4 h-4" />
            <span>Progress Timeline ({selectedCase.timeline.length})</span>
          </button>
        </div>
      </LilacCard>

      <div className="flex items-center justify-center gap-1.5 text-[11px] text-ink-muted pb-2">
        <LockIcon className="w-3.5 h-3.5 text-violet-deep" />
        <span>All external submission logs remain strictly worker-reported inside your local wallet.</span>
      </div>
    </div>
  );
}
