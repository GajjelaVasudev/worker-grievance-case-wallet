import { FormEvent, useMemo, useState } from "react";
import type { AppendMilestonePayload, GrievanceCase } from "../api/client";
import {
  buildExternalSubmissionPayload,
  getDefaultLocalDateTimeInput,
  getSubmissionChannelOptions,
  WORKER_OTHER_CHANNEL_ID,
} from "../voice/postSubmissionHelpers";
import { CheckCircleIcon, FolderIcon, LockIcon, ShieldIcon } from "./ui/Icons";
import { LilacCard, NoticeBanner, StatusPill } from "./ui/LilacPrimitives";

interface RecordSubmissionViewProps {
  selectedCase: GrievanceCase;
  initialChannelId?: string | null;
  submitting: boolean;
  onSaveSubmission: (payload: AppendMilestonePayload) => Promise<boolean>;
  onCancelToRouting: () => void;
  onManageEvidence: () => void;
}

/**
 * Stitch 09 Record External Submission (Lilac Meadow).
 * Explicit worker action to record an external complaint submission; opening portals never logs this.
 */
export function RecordSubmissionView({
  selectedCase,
  initialChannelId = null,
  submitting,
  onSaveSubmission,
  onCancelToRouting,
  onManageEvidence,
}: RecordSubmissionViewProps) {
  const channelOptions = useMemo(() => getSubmissionChannelOptions(selectedCase), [selectedCase]);
  const [channelId, setChannelId] = useState<string>(() => {
    if (initialChannelId && channelOptions.some((o) => o.id === initialChannelId)) {
      return initialChannelId;
    }
    return channelOptions[0]?.id ?? "";
  });
  const [customChannelNote, setCustomChannelNote] = useState("");
  const [submittedAtLocal, setSubmittedAtLocal] = useState<string>(() =>
    getDefaultLocalDateTimeInput()
  );
  const [referenceId, setReferenceId] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedEvidenceIds, setSelectedEvidenceIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const activeDetails = selectedCase.confirmed_details ?? selectedCase.draft_details;
  const isDraft = selectedCase.status === "draft";

  function toggleEvidence(id: string) {
    setSelectedEvidenceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (submitting) return;
    setFormError(null);

    const built = buildExternalSubmissionPayload({
      selectedCase,
      channelId,
      customChannelNote,
      submittedAtLocal,
      referenceId,
      notes,
      linkedEvidenceIds: selectedEvidenceIds,
    });
    if (!built.ok) {
      setFormError(built.error);
      return;
    }

    const ok = await onSaveSubmission(built.payload);
    if (!ok) {
      setFormError("Could not save submission record. Review your inputs and try again.");
    }
  }

  return (
    <div
      id="record-submission-section"
      tabIndex={-1}
      data-testid="record-external-submission-view"
      className="space-y-5 focus:outline-none focus:ring-2 focus:ring-violet-action rounded-2xl"
    >
      {/* Context Reassurance Card */}
      <LilacCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusPill tone="lilac" dot>
            {selectedCase.case_code}
          </StatusPill>
          <StatusPill tone="neutral">
            {activeDetails?.discrepancy_amount_inr !== null &&
            activeDetails?.discrepancy_amount_inr !== undefined
              ? `₹${activeDetails.discrepancy_amount_inr} Disputed`
              : "Amount unknown"}
          </StatusPill>
        </div>

        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
          Record External Submission
        </h2>

        <div className="flex items-start gap-2.5 text-xs sm:text-sm text-ink-muted">
          <span className="w-8 h-8 rounded-full bg-lilac-tint text-violet-deep flex items-center justify-center shrink-0">
            <ShieldIcon className="w-4 h-4" />
          </span>
          <div className="space-y-1">
            <p className="leading-relaxed">
              Log your submission details so your <strong className="text-ink">Case Wallet</strong>{" "}
              tracks milestones, follow-ups, and linked proof.
            </p>
            <p className="text-xs italic">
              (Note: Case Wallet never submits grievances on your behalf and does not verify platform
              receipt.)
            </p>
          </div>
        </div>
      </LilacCard>

      {isDraft && (
        <NoticeBanner tone="warning">
          Confirm your case details on Case Review first before recording an external submission.
        </NoticeBanner>
      )}

      {formError && (
        <NoticeBanner tone="warning" role="alert">
          {formError}
        </NoticeBanner>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Field 1: Submission Channel Radio Cards */}
        <LilacCard className="space-y-3">
          <div className="font-bold text-sm text-ink">Where did you submit your grievance?</div>
          <div role="radiogroup" aria-label="Submission Channel" className="space-y-2.5">
            {channelOptions.map((opt) => {
              const checked = channelId === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 cursor-pointer transition-all ${
                    checked
                      ? "bg-lilac-fixed/60 border-violet-deep shadow-lilac-sm"
                      : "bg-surface-low border-surface-dim/60 hover:bg-surface-container"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="radio"
                      name="submission_channel"
                      value={opt.id}
                      checked={checked}
                      onChange={() => setChannelId(opt.id)}
                      className="w-4 h-4 accent-violet-deep shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink">{opt.label}</div>
                      <div className="text-xs text-ink-muted">{opt.subtitle}</div>
                    </div>
                  </div>
                  <StatusPill tone={opt.verifiedRoute ? "success" : "neutral"}>
                    {opt.verifiedRoute ? "Official" : "External"}
                  </StatusPill>
                </label>
              );
            })}
          </div>

          {channelId === WORKER_OTHER_CHANNEL_ID && (
            <input
              type="text"
              placeholder="Name of external channel, union desk, or authority (optional)"
              value={customChannelNote}
              onChange={(e) => setCustomChannelNote(e.target.value)}
              className="w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3.5 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
          )}
        </LilacCard>

        {/* Field 2, 3, 4: Date & Time, Reference ID, Notes */}
        <LilacCard className="space-y-4 text-xs">
          <label className="block font-semibold text-ink">
            Submission Date &amp; Time
            <input
              type="datetime-local"
              data-testid="submission-occurred-at-input"
              required
              value={submittedAtLocal}
              onChange={(e) => setSubmittedAtLocal(e.target.value)}
              className="mt-1.5 w-full min-h-[46px] rounded-2xl border border-surface-dim bg-surface px-3.5 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <span className="mt-1 block text-[11px] font-normal text-ink-muted">
              Defaulted to current date &amp; time. Adjust if you submitted earlier.
            </span>
          </label>

          <label className="block font-semibold text-ink">
            <div className="flex items-center justify-between">
              <span>Ticket / Reference Number</span>
              <span className="font-normal text-ink-muted">Optional</span>
            </div>
            <input
              type="text"
              data-testid="submission-reference-input"
              placeholder="e.g. TCK-884192 or SAM-2026-091"
              value={referenceId}
              onChange={(e) => setReferenceId(e.target.value)}
              className="mt-1.5 w-full min-h-[46px] rounded-2xl border border-surface-dim bg-surface px-3.5 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <span className="mt-1 block text-[11px] font-normal text-ink-muted">
              Leave blank if no immediate ticket number was given.
            </span>
          </label>

          <label className="block font-semibold text-ink">
            <div className="flex items-center justify-between">
              <span>Additional Notes</span>
              <span className="font-normal text-ink-muted">Optional</span>
            </div>
            <textarea
              rows={3}
              data-testid="submission-notes-input"
              placeholder="Briefly describe how you submitted or who you spoke with..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1.5 w-full rounded-2xl border border-surface-dim bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
          </label>
        </LilacCard>

        {/* Field 5: Supporting Evidence Selector from Evidence Wallet */}
        <LilacCard className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-ink">Supporting Evidence</h3>
              <p className="text-xs text-ink-muted">
                Select files from your Evidence Wallet submitted with this grievance.
              </p>
            </div>
            <button
              type="button"
              onClick={onManageEvidence}
              className="text-xs font-semibold text-violet-deep underline inline-flex items-center gap-1"
            >
              <FolderIcon className="w-3.5 h-3.5" />
              <span>Evidence Wallet ({selectedCase.evidence_items.length})</span>
            </button>
          </div>

          {selectedCase.evidence_items.length === 0 ? (
            <div className="rounded-2xl bg-surface-low p-3.5 text-xs text-ink-muted">
              No evidence files uploaded yet. You can still record a self-reported submission now or{" "}
              <button
                type="button"
                onClick={onManageEvidence}
                className="font-semibold text-violet-deep underline"
              >
                upload proof in Evidence Wallet
              </button>{" "}
              first.
            </div>
          ) : (
            <ul className="space-y-2">
              {selectedCase.evidence_items.map((item) => {
                const checked = selectedEvidenceIds.includes(item.id);
                return (
                  <li key={item.id}>
                    <label
                      className={`flex items-center justify-between gap-3 rounded-2xl border p-3 cursor-pointer transition-colors ${
                        checked
                          ? "bg-success-fill/45 border-success-mint"
                          : "bg-surface-low border-surface-dim/60"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEvidence(item.id)}
                          className="w-4 h-4 accent-success-ink shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink truncate">
                            {item.original_filename}
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            {item.evidence_category.replace(/_/g, " ")} &middot;{" "}
                            {Math.max(1, Math.round(item.size_bytes / 1024))} KB
                          </div>
                        </div>
                      </div>
                      {checked && <CheckCircleIcon className="w-4 h-4 text-success-ink shrink-0" />}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </LilacCard>

        {/* Actions + Truthful Disclaimer */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="submit"
              data-testid="save-submission-record-btn"
              disabled={isDraft || submitting}
              className="flex-1 min-h-[52px] rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim px-6 py-3 text-sm font-bold text-white shadow-lilac-sm"
            >
              {submitting ? "Saving Submission Record..." : "Save Submission Record"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={onCancelToRouting}
              className="min-h-[48px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-5 py-2.5 text-sm font-semibold text-violet-label"
            >
              Back to Routing
            </button>
          </div>

          <div className="rounded-2xl bg-surface-low p-3 flex items-start gap-2 text-xs text-ink-muted">
            <LockIcon className="w-4 h-4 text-violet-deep shrink-0 mt-0.5" />
            <span>
              This creates an entry in your append-only timeline. It does not communicate with or
              guarantee receipt by any external platform.
            </span>
          </div>
        </div>
      </form>
    </div>
  );
}
