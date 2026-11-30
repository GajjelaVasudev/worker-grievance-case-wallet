import { FormEvent, useState } from "react";
import type {
  AppendMilestonePayload,
  GrievanceCase,
  GrievanceOutcomeType,
} from "../api/client";
import {
  buildOutcomeMilestonePayload,
  formatPlatformDisplayName,
  OUTCOME_OPTIONS,
} from "../voice/postSubmissionHelpers";
import { CheckCircleIcon, FolderIcon, ShieldIcon } from "./ui/Icons";
import { LilacCard, NoticeBanner, StatusPill } from "./ui/LilacPrimitives";

interface RecordOutcomeViewProps {
  selectedCase: GrievanceCase;
  submitting: boolean;
  onSaveOutcome: (payload: AppendMilestonePayload) => Promise<boolean>;
  onCancelToTimeline: () => void;
  onManageEvidence: () => void;
}

/**
 * Stitch 11 Record Grievance Outcome (Lilac Meadow).
 * Strictly enforces the 4 approved outcomes: Resolved, Partially resolved, Rejected, Unresolved.
 * Unresolved/rejected/partially resolved cases remain open for follow-ups and escalation.
 */
export function RecordOutcomeView({
  selectedCase,
  submitting,
  onSaveOutcome,
  onCancelToTimeline,
  onManageEvidence,
}: RecordOutcomeViewProps) {
  const activeDetails = selectedCase.confirmed_details ?? selectedCase.draft_details;
  const claimedAmount = activeDetails?.discrepancy_amount_inr ?? null;
  const isDraft = selectedCase.status === "draft";

  const [outcome, setOutcome] = useState<GrievanceOutcomeType>("partially_resolved");
  const [amountRecoveredRaw, setAmountRecoveredRaw] = useState<string>("");
  const [whatHappened, setWhatHappened] = useState<string>("");
  const [unresolvedSummary, setUnresolvedSummary] = useState<string>("");
  const [referenceId, setReferenceId] = useState<string>("");
  const [selectedEvidenceIds, setSelectedEvidenceIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const showAmountSection = outcome === "resolved" || outcome === "partially_resolved";
  const showUnresolvedSection =
    outcome === "partially_resolved" || outcome === "rejected" || outcome === "unresolved";

  const parsedRecovered = Number(amountRecoveredRaw);
  const displayRecovered =
    amountRecoveredRaw.trim() && Number.isFinite(parsedRecovered) && parsedRecovered >= 0
      ? parsedRecovered
      : outcome === "resolved" && claimedAmount !== null
      ? claimedAmount
      : 0;
  const displayShortfall =
    claimedAmount !== null
      ? Math.max(0, Number((claimedAmount - displayRecovered).toFixed(2)))
      : null;

  function toggleEvidence(id: string) {
    setSelectedEvidenceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (submitting) return;
    setFormError(null);

    const built = buildOutcomeMilestonePayload({
      selectedCase,
      outcome,
      amountRecoveredRaw,
      whatHappened,
      unresolvedSummary,
      referenceId,
      linkedEvidenceIds: selectedEvidenceIds,
    });
    if (!built.ok) {
      setFormError(built.error);
      return;
    }

    const ok = await onSaveOutcome(built.payload);
    if (!ok) {
      setFormError("Could not record outcome. Please review the details and try again.");
    }
  }

  return (
    <div
      id="record-outcome-section"
      tabIndex={-1}
      data-testid="record-grievance-outcome-view"
      className="space-y-5 focus:outline-none focus:ring-2 focus:ring-violet-action rounded-2xl"
    >
      {/* Case Brief Card */}
      <LilacCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusPill tone="lilac" dot>
            {selectedCase.case_code}
          </StatusPill>
          <StatusPill tone="neutral">
            Claimed: {claimedAmount !== null ? `₹${claimedAmount}` : "Unknown"}
          </StatusPill>
        </div>

        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
          Record Grievance Outcome
        </h2>
        <p className="text-sm text-ink-muted leading-relaxed">
          Document the current outcome with{" "}
          <strong className="text-ink">{formatPlatformDisplayName(selectedCase.platform)}</strong> or
          the external portal. If the case remains unresolved or rejected, you can continue logging
          follow-ups or escalations later.
        </p>
      </LilacCard>

      {isDraft && (
        <NoticeBanner tone="warning">
          Confirm your case details locally on Case Review before recording a grievance outcome.
        </NoticeBanner>
      )}

      {formError && (
        <NoticeBanner tone="warning" role="alert">
          {formError}
        </NoticeBanner>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Step 1: Select Status (Strictly the 4 approved outcomes — never "No Response") */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold uppercase tracking-wider text-ink">
              Step 1: Select Outcome Status
            </span>
            <span className="text-xs font-semibold text-violet-deep">4 options</span>
          </div>

          <div
            role="radiogroup"
            aria-label="Grievance Outcome Status"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            {OUTCOME_OPTIONS.map((opt) => {
              const selected = outcome === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`outcome-option-${opt.value}`}
                  onClick={() => setOutcome(opt.value)}
                  className={`text-left rounded-2xl border p-4 transition-all flex items-start justify-between gap-3 ${
                    selected
                      ? "bg-surface border-violet-deep shadow-lilac-card ring-2 ring-violet-action/20"
                      : "bg-surface-low border-surface-dim/70 hover:bg-surface"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-ink">{opt.label}</div>
                    <p className="text-xs text-ink-muted leading-relaxed">{opt.description}</p>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                      selected
                        ? "bg-violet-deep text-white"
                        : "bg-surface-container text-transparent"
                    }`}
                  >
                    <CheckCircleIcon className="w-3.5 h-3.5" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Detailed Outcome Fields */}
        <LilacCard className="space-y-4 text-xs">
          {showAmountSection && (
            <div className="space-y-3">
              <label className="block font-semibold text-ink">
                <div className="flex items-center justify-between">
                  <span>Amount Recovered / Received (INR, optional)</span>
                  <span className="text-violet-deep font-bold">
                    {outcome === "resolved" ? "Full Settlement" : "Partial Payment"}
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  data-testid="outcome-amount-input"
                  placeholder={claimedAmount !== null ? String(claimedAmount) : "0"}
                  value={amountRecoveredRaw}
                  onChange={(e) => setAmountRecoveredRaw(e.target.value)}
                  className="mt-1.5 w-full min-h-[46px] rounded-2xl border border-surface-dim bg-surface-low px-4 py-2 text-base font-bold text-ink tabular-nums focus:bg-surface focus:border-violet-action focus:outline-none"
                />
              </label>

              {claimedAmount !== null && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl bg-success-fill/55 p-3">
                    <div className="text-[11px] text-success-ink font-medium">Recorded Received</div>
                    <div className="text-base font-extrabold text-ink tabular-nums">
                      ₹{displayRecovered}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-lilac-tint/55 p-3">
                    <div className="text-[11px] text-violet-label font-medium">
                      Remaining Shortfall
                    </div>
                    <div className="text-base font-extrabold text-ink tabular-nums">
                      {displayShortfall !== null ? `₹${displayShortfall}` : "—"}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <label className="block font-semibold text-ink">
            What happened? (Required, factual summary)
            <textarea
              rows={3}
              required
              data-testid="outcome-happened-input"
              placeholder="Summarize what the platform or portal paid, wrote, or decided..."
              value={whatHappened}
              onChange={(e) => setWhatHappened(e.target.value)}
              className="mt-1.5 w-full rounded-2xl border border-surface-dim bg-surface-low p-3 text-sm text-ink focus:bg-surface focus:border-violet-action focus:outline-none"
            />
          </label>

          {showUnresolvedSection && (
            <label className="block font-semibold text-ink">
              What remains unresolved? (Optional)
              <textarea
                rows={2}
                data-testid="outcome-unresolved-input"
                placeholder="Note any unpaid balance, rejected orders, or next escalation step..."
                value={unresolvedSummary}
                onChange={(e) => setUnresolvedSummary(e.target.value)}
                className="mt-1.5 w-full rounded-2xl border border-surface-dim bg-surface-low p-3 text-sm text-ink focus:bg-surface focus:border-violet-action focus:outline-none"
              />
            </label>
          )}

          <label className="block font-semibold text-ink">
            Reference / Settlement ID (Optional)
            <input
              type="text"
              placeholder="e.g. UTR or settlement ticket number"
              value={referenceId}
              onChange={(e) => setReferenceId(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface-low px-3.5 py-2 text-sm text-ink focus:bg-surface focus:border-violet-action focus:outline-none"
            />
          </label>

          {/* Supporting Evidence */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink">Supporting Proof</span>
              <button
                type="button"
                onClick={onManageEvidence}
                className="text-xs font-semibold text-violet-deep underline inline-flex items-center gap-1"
              >
                <FolderIcon className="w-3.5 h-3.5" />
                <span>Manage Evidence ({selectedCase.evidence_items.length})</span>
              </button>
            </div>

            {selectedCase.evidence_items.length === 0 ? (
              <p className="text-ink-muted text-[11px]">
                No evidence uploaded yet. Upload payout/reply screenshots in Evidence Wallet to link
                them here.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {selectedCase.evidence_items.map((item) => {
                  const checked = selectedEvidenceIds.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 cursor-pointer border text-xs ${
                        checked
                          ? "bg-lilac-fixed border-violet-deep text-violet-label font-semibold"
                          : "bg-surface-low border-surface-dim/70 text-ink"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEvidence(item.id)}
                      />
                      <span>{item.original_filename}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </LilacCard>

        {/* Worker Rights Preservation Notice */}
        <div className="rounded-2xl bg-ink text-white p-4 flex items-start gap-3 shadow-lilac-sm">
          <span className="w-8 h-8 rounded-full bg-violet-action/80 flex items-center justify-center shrink-0 mt-0.5">
            <ShieldIcon className="w-4 h-4 text-white" />
          </span>
          <div className="space-y-1 text-xs">
            <div className="font-bold flex items-center gap-2">
              <span>Worker-Recorded Outcome</span>
              <StatusPill tone="lilac">Non-Binding Wallet Log</StatusPill>
            </div>
            <p className="text-white/85 leading-relaxed">
              Recording an outcome does not waive your rights or close off further action. Unresolved
              or rejected cases remain open for continued follow-ups, evidence uploads, and statutory
              escalation.
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          <button
            type="submit"
            data-testid="submit-outcome-btn"
            disabled={isDraft || submitting}
            className="w-full min-h-[52px] rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim px-6 py-3.5 text-sm font-bold text-white shadow-lilac-sm"
          >
            {submitting ? "Recording Outcome..." : "Record Outcome"}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancelToTimeline}
            className="min-h-[44px] rounded-full text-sm font-semibold text-violet-deep hover:bg-lilac-tint/50 px-5 py-2"
          >
            Cancel and keep case active
          </button>
        </div>
      </form>
    </div>
  );
}
