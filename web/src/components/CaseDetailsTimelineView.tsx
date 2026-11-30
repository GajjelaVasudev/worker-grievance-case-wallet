import { FormEvent, useMemo, useState } from "react";
import type { AppendMilestonePayload, GrievanceCase } from "../api/client";
import {
  describeTimelineEvent,
  getDefaultLocalDateTimeInput,
  getSubmissionChannelOptions,
  resolveChannelLabel,
  toIsoFromLocalDateTimeInput,
} from "../voice/postSubmissionHelpers";
import {
  CheckCircleIcon,
  ClockIcon,
  DownloadIcon,
  LockIcon,
  PlusIcon,
  ShieldIcon,
} from "./ui/Icons";
import { CaseStatusBadge, LilacCard, NoticeBanner, StatusPill } from "./ui/LilacPrimitives";

type UpdateMilestoneType =
  | "platform_acknowledgement_reported"
  | "platform_response_reported"
  | "follow_up_reported"
  | "escalation_reported"
  | "note_added";

const UPDATE_OPTIONS: ReadonlyArray<{
  value: UpdateMilestoneType;
  label: string;
  defaultTitle: string;
}> = [
  {
    value: "platform_acknowledgement_reported",
    label: "Platform / Portal Acknowledgement",
    defaultTitle: "Acknowledgement received for submitted grievance",
  },
  {
    value: "platform_response_reported",
    label: "Platform / Portal Response",
    defaultTitle: "Response received from support or portal",
  },
  {
    value: "follow_up_reported",
    label: "Follow-Up Sent (No Response / Reminder)",
    defaultTitle: "Sent follow-up reminder on open grievance",
  },
  {
    value: "escalation_reported",
    label: "Escalation Submitted",
    defaultTitle: "Escalated unresolved grievance to next tier",
  },
  {
    value: "note_added",
    label: "Private Wallet Note",
    defaultTitle: "Added case tracking note",
  },
];

interface CaseDetailsTimelineViewProps {
  selectedCase: GrievanceCase;
  submittingMilestone: boolean;
  onAppendMilestonePayload: (payload: AppendMilestonePayload) => Promise<boolean>;
  onOpenRouting: () => void;
  onOpenRecordSubmission: () => void;
  onOpenRecordOutcome: () => void;
  onOpenEvidence: () => void;
  onOpenReview: () => void;
}

/**
 * Stitch 10 Grievance Progress Timeline & Activity Ledger (Lilac Meadow).
 */
export function CaseDetailsTimelineView({
  selectedCase,
  submittingMilestone,
  onAppendMilestonePayload,
  onOpenRouting,
  onOpenRecordSubmission,
  onOpenRecordOutcome,
  onOpenEvidence,
  onOpenReview,
}: CaseDetailsTimelineViewProps) {
  const activeDetails = selectedCase.confirmed_details ?? selectedCase.draft_details;
  const isDraft = selectedCase.status === "draft";
  const channelOptions = useMemo(() => getSubmissionChannelOptions(selectedCase), [selectedCase]);

  const [showUpdateDrawer, setShowUpdateDrawer] = useState(false);
  const [updateType, setUpdateType] = useState<UpdateMilestoneType>("platform_acknowledgement_reported");
  const [updateTitle, setUpdateTitle] = useState("");
  const [updateChannelId, setUpdateChannelId] = useState<string>("");
  const [updateOccurredLocal, setUpdateOccurredLocal] = useState<string>(() =>
    getDefaultLocalDateTimeInput()
  );
  const [updateRef, setUpdateRef] = useState("");
  const [updateNotes, setUpdateNotes] = useState("");
  const [linkedEvidenceIds, setLinkedEvidenceIds] = useState<string[]>([]);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  function toggleEvidence(eid: string) {
    setLinkedEvidenceIds((prev) =>
      prev.includes(eid) ? prev.filter((item) => item !== eid) : [...prev, eid]
    );
  }

  async function handleSubmitUpdate(ev: FormEvent) {
    ev.preventDefault();
    if (submittingMilestone) return;
    setDrawerError(null);

    if (isDraft && updateType !== "note_added") {
      setDrawerError("Confirm your case details on Case Review before logging external updates.");
      return;
    }

    const occurredIso = toIsoFromLocalDateTimeInput(updateOccurredLocal);
    if (!occurredIso) {
      setDrawerError("Enter a valid date and time for this update.");
      return;
    }

    const opt = UPDATE_OPTIONS.find((item) => item.value === updateType)!;
    const chosenChannel = updateChannelId
      ? channelOptions.find((c) => c.id === updateChannelId) ?? null
      : null;

    const ok = await onAppendMilestonePayload({
      event_type: updateType,
      title: updateTitle.trim() || opt.defaultTitle,
      notes: updateNotes.trim() || null,
      external_reference_id: updateRef.trim() || null,
      routing_channel_id: chosenChannel?.id ?? null,
      channel_label: chosenChannel?.label ?? null,
      linked_evidence_ids: linkedEvidenceIds.length > 0 ? linkedEvidenceIds : null,
      occurred_at: occurredIso,
    });

    if (ok) {
      setUpdateTitle("");
      setUpdateRef("");
      setUpdateNotes("");
      setLinkedEvidenceIds([]);
      setShowUpdateDrawer(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Docket Briefing Hero Card (Stitch 10 Header) */}
      <LilacCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CaseStatusBadge status={selectedCase.status} testId="timeline-case-status" />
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
            data-testid="timeline-open-routing-btn"
            onClick={onOpenRouting}
            className="min-h-[40px] rounded-full bg-ink hover:bg-ink/90 px-4 py-2 text-xs font-semibold text-white"
          >
            Routing &amp; Channels &rarr;
          </button>
          <button
            type="button"
            onClick={onOpenEvidence}
            className="min-h-[40px] rounded-full bg-surface-low hover:bg-surface-container px-4 py-2 text-xs font-semibold text-ink"
          >
            Evidence ({selectedCase.evidence_items.length}) &rarr;
          </button>
          <button
            type="button"
            onClick={onOpenReview}
            className="min-h-[40px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-4 py-2 text-xs font-semibold text-violet-label"
          >
            Review / Amend &rarr;
          </button>
        </div>
      </LilacCard>

      {/* Append-Only Case Timeline (Stitch 10 Vertical Spine) */}
      <LilacCard id="case-timeline-section" tabIndex={-1} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink">
              Grievance Progress Timeline
            </h3>
            <p className="text-xs text-ink-muted">
              Append-only activity ledger distinguishing system checks, evidence-backed filings,
              and worker-reported updates.
            </p>
          </div>
          <StatusPill tone="lilac" testId="timeline-events-count">
            {selectedCase.timeline.length}{" "}
            {selectedCase.timeline.length === 1 ? "Event" : "Events"}
          </StatusPill>
        </div>

        <div className="relative pl-6 space-y-4">
          <div
            aria-hidden="true"
            className="absolute left-2.5 top-2 bottom-2 w-0.5 bg-lilac-fixed -translate-x-1/2"
          />

          {selectedCase.timeline.map((ev, idx) => {
            const isLatest = idx === selectedCase.timeline.length - 1;
            const meta = describeTimelineEvent(ev);
            const channelName = resolveChannelLabel(
              ev.routing_channel_id,
              selectedCase,
              ev.snapshot_payload
            );
            const recoveredAmt = ev.snapshot_payload?.amount_recovered_inr;
            const remainingAmt = ev.snapshot_payload?.remaining_dispute_inr;
            const linkedFiles = (ev.linked_evidence_ids ?? []).map((eid) => {
              const found = selectedCase.evidence_items.find((item) => item.id === eid);
              return {
                id: eid,
                name: found?.original_filename ?? "Uploaded file",
                exists: Boolean(found),
              };
            });

            return (
              <div key={ev.id} className="relative" data-testid={`timeline-event-${ev.event_type}`}>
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

                <div className="rounded-2xl border border-surface-dim/70 bg-surface-low/50 p-3.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusPill tone={meta.badgeTone}>{meta.badgeText}</StatusPill>
                    <span className="text-[11px] text-ink-muted inline-flex items-center gap-1">
                      <ClockIcon className="w-3 h-3" />
                      {new Date(ev.occurred_at).toLocaleString()}
                    </span>
                  </div>

                  <div>
                    <div className="font-bold text-ink text-sm">{ev.title}</div>
                    <div className="text-[11px] text-ink-muted">{meta.categoryLabel}</div>
                  </div>

                  {ev.notes && (
                    <p className="text-ink whitespace-pre-wrap leading-relaxed">{ev.notes}</p>
                  )}

                  {(channelName || ev.external_reference_id) && (
                    <div className="flex flex-wrap gap-1.5">
                      {channelName && (
                        <span className="inline-flex items-center rounded-full bg-surface border border-surface-dim/70 px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                          Channel: {channelName}
                        </span>
                      )}
                      {ev.external_reference_id && (
                        <span className="inline-flex items-center rounded-full bg-lilac-tint/70 px-2.5 py-0.5 text-[11px] font-semibold text-violet-label">
                          Ref: {ev.external_reference_id}
                        </span>
                      )}
                    </div>
                  )}

                  {(typeof recoveredAmt === "number" || typeof remainingAmt === "number") && (
                    <div className="flex flex-wrap gap-2">
                      {typeof recoveredAmt === "number" && (
                        <StatusPill tone="success">Received: ₹{recoveredAmt}</StatusPill>
                      )}
                      {typeof remainingAmt === "number" && (
                        <StatusPill tone={remainingAmt > 0 ? "warning" : "neutral"}>
                          Remaining: ₹{remainingAmt}
                        </StatusPill>
                      )}
                    </div>
                  )}

                  {linkedFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {linkedFiles.map((file) =>
                        file.exists ? (
                          <a
                            key={file.id}
                            href={`/api/cases/${selectedCase.id}/evidence/${file.id}/file`}
                            className="inline-flex items-center gap-1 rounded-full bg-surface border border-surface-dim/70 px-2.5 py-1 text-[11px] font-semibold text-violet-deep hover:bg-lilac-tint/40"
                          >
                            <DownloadIcon className="w-3 h-3" />
                            <span>{file.name}</span>
                          </a>
                        ) : (
                          <span
                            key={file.id}
                            className="inline-flex items-center rounded-full bg-surface-container px-2.5 py-1 text-[11px] text-ink-muted"
                          >
                            {file.name}
                          </span>
                        )
                      )}
                    </div>
                  )}

                  {meta.disclaimer && (
                    <div className="rounded-xl bg-surface border border-surface-dim/60 px-2.5 py-1.5 text-[11px] text-ink-muted">
                      {meta.disclaimer}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </LilacCard>

      {/* Safe Ledger Reassurance Card */}
      <div className="rounded-2xl bg-surface-low border border-surface-dim/60 p-3.5 flex items-start gap-2.5 text-xs text-ink-muted">
        <LockIcon className="w-4 h-4 text-violet-deep shrink-0 mt-0.5" />
        <span>
          Append-only wallet history: updates, follow-ups, escalations, and outcomes add new records
          without altering earlier timestamps or uploaded evidence.
        </span>
      </div>

      {/* Primary Action Buttons (Stitch 10 Footer CTAs) */}
      <div className="flex flex-col gap-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="timeline-add-update-btn"
            onClick={() => {
              setUpdateOccurredLocal(getDefaultLocalDateTimeInput());
              setShowUpdateDrawer((prev) => !prev);
            }}
            className="min-h-[50px] rounded-full bg-ink hover:bg-ink/90 px-5 py-3 text-sm font-semibold text-white inline-flex items-center justify-center gap-2 shadow-lilac-sm"
          >
            <PlusIcon className="w-4 h-4" />
            <span>{showUpdateDrawer ? "Hide Update Form" : "Add Update"}</span>
          </button>

          <button
            type="button"
            data-testid="timeline-record-outcome-btn"
            disabled={isDraft}
            onClick={onOpenRecordOutcome}
            className="min-h-[50px] rounded-full bg-lilac-tint hover:bg-lilac-fixed disabled:bg-surface-container disabled:text-ink-muted px-5 py-3 text-sm font-semibold text-violet-label inline-flex items-center justify-center gap-2"
          >
            <ShieldIcon className="w-4 h-4" />
            <span>Record Grievance Outcome</span>
          </button>
        </div>

        {!isDraft && (
          <button
            type="button"
            data-testid="timeline-record-submission-shortcut"
            onClick={onOpenRecordSubmission}
            className="min-h-[42px] rounded-full border border-surface-dim bg-surface hover:bg-surface-low px-4 py-2 text-xs font-semibold text-ink"
          >
            Record Another External Submission &rarr;
          </button>
        )}
      </div>

      {/* Add Update Drawer (Acknowledgement / Response / Follow-up / Escalation / Note) */}
      {showUpdateDrawer && (
        <LilacCard data-testid="timeline-add-update-drawer" className="space-y-4 border-violet-action/40">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-ink">Add Post-Submission Update</h3>
              <p className="text-xs text-ink-muted">
                Record acknowledgement, platform reply, follow-up, escalation, or a wallet note.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUpdateDrawer(false)}
              className="rounded-full bg-surface-low px-3 py-1 text-xs font-semibold text-ink"
            >
              Close
            </button>
          </div>

          {isDraft && (
            <NoticeBanner tone="warning">
              Confirm your case details locally first before logging acknowledgements, follow-ups,
              or escalations. Personal notes can be added anytime.
            </NoticeBanner>
          )}

          {drawerError && (
            <NoticeBanner tone="warning" role="alert">
              {drawerError}
            </NoticeBanner>
          )}

          <form onSubmit={handleSubmitUpdate} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block font-semibold text-ink">
                Update Type
                <select
                  data-testid="update-type-select"
                  value={updateType}
                  onChange={(e) => setUpdateType(e.target.value as UpdateMilestoneType)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-xs text-ink focus:border-violet-action focus:outline-none"
                >
                  {UPDATE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block font-semibold text-ink">
                Date &amp; Time
                <input
                  type="datetime-local"
                  value={updateOccurredLocal}
                  onChange={(e) => setUpdateOccurredLocal(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-xs text-ink focus:border-violet-action focus:outline-none"
                />
              </label>

              <label className="block font-semibold text-ink">
                Channel (Optional)
                <select
                  value={updateChannelId}
                  onChange={(e) => setUpdateChannelId(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-xs text-ink focus:border-violet-action focus:outline-none"
                >
                  <option value="">Not specified</option>
                  {channelOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block font-semibold text-ink">
                Ticket / Reference Number (Optional)
                <input
                  type="text"
                  placeholder="e.g. TCK-9012"
                  value={updateRef}
                  onChange={(e) => setUpdateRef(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-xs text-ink focus:border-violet-action focus:outline-none"
                />
              </label>
            </div>

            <label className="block font-semibold text-ink">
              Update Summary Title (Optional — auto-filled if blank)
              <input
                type="text"
                data-testid="update-title-input"
                placeholder={UPDATE_OPTIONS.find((item) => item.value === updateType)?.defaultTitle}
                value={updateTitle}
                onChange={(e) => setUpdateTitle(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-xs text-ink focus:border-violet-action focus:outline-none"
              />
            </label>

            <label className="block font-semibold text-ink">
              Details / Response Notes (Optional)
              <textarea
                rows={3}
                data-testid="update-notes-input"
                placeholder="Write what support or the portal replied, or what you followed up about..."
                value={updateNotes}
                onChange={(e) => setUpdateNotes(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-surface-dim bg-surface p-3 text-xs text-ink focus:border-violet-action focus:outline-none"
              />
            </label>

            {selectedCase.evidence_items.length > 0 && (
              <div className="space-y-1.5">
                <span className="font-semibold text-ink block">
                  Link Supporting Evidence (Optional):
                </span>
                <div className="flex flex-wrap gap-2">
                  {selectedCase.evidence_items.map((evItem) => (
                    <label
                      key={evItem.id}
                      className="inline-flex items-center gap-1.5 rounded-full bg-surface-low border border-surface-dim/60 px-3 py-1 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={linkedEvidenceIds.includes(evItem.id)}
                        onChange={() => toggleEvidence(evItem.id)}
                      />
                      <span>{evItem.original_filename}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              data-testid="submit-timeline-update-btn"
              disabled={submittingMilestone || (isDraft && updateType !== "note_added")}
              className="w-full sm:w-auto min-h-[46px] rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim px-6 py-2.5 text-xs font-semibold text-white"
            >
              {submittingMilestone ? "Saving Update..." : "Append Update to Timeline"}
            </button>
          </form>
        </LilacCard>
      )}
    </div>
  );
}
