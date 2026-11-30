import { FormEvent } from "react";
import type { GrievanceCase } from "../api/client";
import { CheckCircleIcon, ClockIcon, LockIcon, ShieldIcon } from "./ui/Icons";
import { CaseStatusBadge, LilacCard, NoticeBanner, StatusPill } from "./ui/LilacPrimitives";

type MilestoneType =
  | "worker_reported_submission"
  | "evidence_backed_submission"
  | "platform_acknowledgement_reported"
  | "platform_response_reported"
  | "escalation_reported"
  | "closed"
  | "note_added";

interface CaseDetailsTimelineViewProps {
  selectedCase: GrievanceCase;
  milestoneType: MilestoneType;
  setMilestoneType: (t: MilestoneType) => void;
  milestoneTitle: string;
  setMilestoneTitle: (v: string) => void;
  milestoneRef: string;
  setMilestoneRef: (v: string) => void;
  milestoneNotes: string;
  setMilestoneNotes: (v: string) => void;
  milestoneEvidenceIds: string[];
  onToggleMilestoneEvidence: (eid: string) => void;
  onAppendMilestone: (e: FormEvent) => Promise<void>;
  onOpenEvidence: () => void;
  onOpenReview: () => void;
}

export function CaseDetailsTimelineView({
  selectedCase,
  milestoneType,
  setMilestoneType,
  milestoneTitle,
  setMilestoneTitle,
  milestoneRef,
  setMilestoneRef,
  milestoneNotes,
  setMilestoneNotes,
  milestoneEvidenceIds,
  onToggleMilestoneEvidence,
  onAppendMilestone,
  onOpenEvidence,
  onOpenReview,
}: CaseDetailsTimelineViewProps) {
  const activeDetails = selectedCase.confirmed_details ?? selectedCase.draft_details;
  const routes = [
    ...selectedCase.routing.platform_channels,
    ...selectedCase.routing.statutory_channels,
  ];

  return (
    <div className="space-y-5">
      {/* Case Briefing Hero Card (Stitch 06-case-details-timeline) */}
      <LilacCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CaseStatusBadge status={selectedCase.status} />
          <span className="text-xs font-semibold text-ink-muted">{selectedCase.case_code}</span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-ink tabular-nums">
              {activeDetails?.discrepancy_amount_inr !== null &&
              activeDetails?.discrepancy_amount_inr !== undefined
                ? `₹${activeDetails.discrepancy_amount_inr} Disputed`
                : "Disputed Amount Unknown"}
            </h2>
            <p className="text-sm text-ink-muted mt-0.5">
              {selectedCase.summary_title ?? "Payment / Incentive Discrepancy"}
            </p>
          </div>

          <div className="text-right">
            <StatusPill tone="lilac" className="capitalize">
              {selectedCase.platform}
            </StatusPill>
            <div className="text-xs text-ink-muted mt-1">
              {activeDetails?.payout_cycle_raw
                ? `Period: ${activeDetails.payout_cycle_raw}`
                : "Period unknown"}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-2xl bg-surface-low p-3">
            <div className="text-ink-muted font-medium">Expected Payout</div>
            <div className="text-base font-bold text-ink tabular-nums mt-0.5">
              {activeDetails?.expected_amount_inr !== null &&
              activeDetails?.expected_amount_inr !== undefined
                ? `₹${activeDetails.expected_amount_inr}`
                : "Unknown"}
            </div>
          </div>
          <div className="rounded-2xl bg-surface-low p-3">
            <div className="text-ink-muted font-medium">Actual Received</div>
            <div className="text-base font-bold text-ink tabular-nums mt-0.5">
              {activeDetails?.received_amount_inr !== null &&
              activeDetails?.received_amount_inr !== undefined
                ? `₹${activeDetails.received_amount_inr}`
                : "Unknown"}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenEvidence}
            className="min-h-[42px] rounded-full bg-surface-low hover:bg-surface-container px-4 py-2 text-xs font-semibold text-ink"
          >
            Evidence Wallet ({selectedCase.evidence_items.length} attached) &rarr;
          </button>
          <button
            type="button"
            onClick={onOpenReview}
            className="min-h-[42px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-4 py-2 text-xs font-semibold text-violet-label"
          >
            Review / Amend Details &rarr;
          </button>
        </div>
      </LilacCard>

      {/* Verified Grievance Routing */}
      <LilacCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldIcon className="w-5 h-5 text-violet-deep" />
            <h3 className="text-base font-bold text-ink">Verified Grievance Routing</h3>
          </div>
          <StatusPill
            tone={selectedCase.routing.route_status === "verified" ? "success" : "warning"}
          >
            {selectedCase.routing.status_message}
          </StatusPill>
        </div>

        {selectedCase.routing.route_status === "requires_verification" && (
          <NoticeBanner tone="warning">
            <div className="font-semibold">Route requires verification</div>
            <div className="text-xs mt-0.5">{selectedCase.routing.reason}</div>
          </NoticeBanner>
        )}

        <div className="space-y-2.5 text-xs">
          {routes.map((ch) => (
            <div
              key={ch.id}
              className="rounded-2xl border border-surface-dim/70 bg-surface-low/50 p-3.5 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-ink text-sm">
                  [{ch.tier}] {ch.channel_name}
                </span>
                <StatusPill tone="lilac">{ch.contact_type}</StatusPill>
              </div>
              <div>
                Contact: <code className="font-semibold text-ink">{ch.contact_value}</code>
              </div>
              <p className="text-ink-muted leading-relaxed">{ch.instructions}</p>
              <div className="text-ink-muted">Source confirms: {ch.what_source_confirms}</div>
              <div className="text-ink-muted">
                Verified: {ch.last_verified_at} &middot;{" "}
                <a
                  href={ch.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-violet-deep underline break-all"
                >
                  {ch.source_url}
                </a>
              </div>
              <div className="text-[11px] italic text-ink-muted">{ch.disclaimer_text}</div>
            </div>
          ))}
        </div>
      </LilacCard>

      {/* Append-Only Case Timeline (Stitch 06 vertical spine) */}
      <LilacCard id="case-timeline-section" tabIndex={-1} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink">
              Append-Only Case Timeline ({selectedCase.timeline.length})
            </h3>
            <p className="text-xs text-ink-muted">
              Distinguishes system-recorded wallet actions from worker-reported external milestones.
            </p>
          </div>
          <StatusPill tone="lilac">{selectedCase.timeline.length} Events</StatusPill>
        </div>

        <div className="relative pl-6 space-y-4">
          <div
            aria-hidden="true"
            className="absolute left-2.5 top-2 bottom-2 w-0.5 bg-surface-container-high bg-surface-high -translate-x-1/2"
          />

          {selectedCase.timeline.map((ev, idx) => {
            const isLatest = idx === selectedCase.timeline.length - 1;
            const linkedNames = (ev.linked_evidence_ids ?? []).map(
              (eid) => selectedCase.evidence_items.find((item) => item.id === eid)?.original_filename ?? eid
            );
            return (
              <div key={ev.id} className="relative">
                <div
                  aria-hidden="true"
                  className="absolute -left-6 top-1 w-5 h-5 rounded-full bg-surface flex items-center justify-center -translate-x-1/2"
                >
                  {isLatest ? (
                    <span className="w-3.5 h-3.5 rounded-full bg-violet-deep ring-4 ring-lilac-tint" />
                  ) : (
                    <span className="w-4 h-4 rounded-full bg-success-fill text-success-ink flex items-center justify-center">
                      <CheckCircleIcon className="w-3 h-3" />
                    </span>
                  )}
                </div>

                <div className="rounded-2xl border border-surface-dim/70 bg-surface-low/50 p-3.5 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusPill tone={ev.event_source === "system" ? "neutral" : "lilac"}>
                      {ev.event_source === "system"
                        ? "System-recorded"
                        : "Worker-reported (unverified)"}
                    </StatusPill>
                    <span className="text-[11px] text-ink-muted inline-flex items-center gap-1">
                      <ClockIcon className="w-3 h-3" />
                      {new Date(ev.created_at).toLocaleString()}
                    </span>
                  </div>

                  <div className="font-bold text-ink text-sm">{ev.title}</div>
                  <div className="text-[11px] text-ink-muted">Event type: {ev.event_type}</div>

                  {ev.event_type === "worker_reported_submission" && (
                    <div className="rounded-xl bg-warning-fill/60 px-2.5 py-1.5 text-warning-ink font-medium">
                      Self-reported by worker without attached proof; does not confirm platform
                      receipt or acknowledgement.
                    </div>
                  )}
                  {ev.event_type === "evidence_backed_submission" && (
                    <div className="rounded-xl bg-lilac-tint/60 px-2.5 py-1.5 text-violet-label font-medium">
                      Worker submission backed by uploaded evidence; does not confirm platform
                      acknowledgement.
                    </div>
                  )}

                  {ev.notes && <div className="text-ink">{ev.notes}</div>}
                  {ev.external_reference_id && (
                    <div className="text-ink font-medium">Ref ID: {ev.external_reference_id}</div>
                  )}
                  {linkedNames.length > 0 && (
                    <div className="text-ink-muted">Linked evidence: {linkedNames.join(", ")}</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Log Worker Milestone Form */}
        <form
          onSubmit={onAppendMilestone}
          className="pt-4 border-t border-surface-low space-y-3 text-xs"
        >
          <div className="font-bold text-sm text-ink">Log External Milestone or Note</div>
          {selectedCase.status === "draft" && (
            <div className="rounded-2xl bg-lilac-tint/50 p-3 text-violet-label">
              Confirm your case details locally first before logging submission or escalation
              milestones. Notes can be logged anytime.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              value={milestoneType}
              onChange={(e) => setMilestoneType(e.target.value as MilestoneType)}
              className="min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-xs text-ink focus:border-violet-action focus:outline-none"
            >
              <option value="worker_reported_submission">
                Worker-reported submission (unverified)
              </option>
              <option value="evidence_backed_submission">
                Submission supported by recorded evidence
              </option>
              <option value="platform_acknowledgement_reported">
                Worker-reported platform acknowledgement
              </option>
              <option value="platform_response_reported">Worker-reported platform response</option>
              <option value="escalation_reported">Worker-reported escalation</option>
              <option value="closed">Case closed</option>
              <option value="note_added">Worker note</option>
            </select>

            <input
              type="text"
              required
              placeholder="Milestone title (e.g. Submitted via in-app ticket)"
              value={milestoneTitle}
              onChange={(e) => setMilestoneTitle(e.target.value)}
              className="min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-xs text-ink focus:border-violet-action focus:outline-none"
            />

            <input
              type="text"
              placeholder="Ticket / Ref ID (optional)"
              value={milestoneRef}
              onChange={(e) => setMilestoneRef(e.target.value)}
              className="min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-xs text-ink focus:border-violet-action focus:outline-none"
            />

            <input
              type="text"
              placeholder="Notes (optional)"
              value={milestoneNotes}
              onChange={(e) => setMilestoneNotes(e.target.value)}
              className="min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-xs text-ink focus:border-violet-action focus:outline-none"
            />
          </div>

          {selectedCase.evidence_items.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-ink-muted">
              <span className="font-semibold text-ink">Link uploaded evidence:</span>
              {selectedCase.evidence_items.map((ev) => (
                <label
                  key={ev.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-surface-low px-3 py-1 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={milestoneEvidenceIds.includes(ev.id)}
                    onChange={() => onToggleMilestoneEvidence(ev.id)}
                  />
                  <span>{ev.original_filename}</span>
                </label>
              ))}
            </div>
          )}

          <button
            type="submit"
            className="w-full sm:w-auto min-h-[46px] rounded-full bg-ink hover:bg-ink/90 px-6 py-2.5 text-xs font-semibold text-white shadow-lilac-sm"
          >
            Log Event to Timeline
          </button>

          <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
            <LockIcon className="w-3.5 h-3.5 text-violet-deep" />
            <span>
              Worker-reported events never falsely claim platform confirmation without evidence.
            </span>
          </div>
        </form>
      </LilacCard>
    </div>
  );
}
