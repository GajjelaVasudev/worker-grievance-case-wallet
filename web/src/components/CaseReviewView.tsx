import {
  ConflictSuggestion,
  FieldProvenanceEntry,
  getVoiceRecordingAudioUrl,
  GrievanceCase,
  PlatformName,
} from "../api/client";
import { ExtractionReviewSection } from "./ExtractionReviewSection";
import { FieldProvenanceHint } from "./FieldProvenanceHint";
import {
  collectLatestRejectedClaims,
  markFieldAsWorkerEdited,
  recordingOrderMap,
} from "../voice/extractionHelpers";
import type { MicCoordinator, MicOwner } from "../voice/micCoordinator";
import { CheckCircleIcon, LockIcon, MicIcon, ShieldIcon, TrashIcon } from "./ui/Icons";
import { CaseStatusBadge, LilacCard, StatusPill } from "./ui/LilacPrimitives";

interface CaseReviewViewProps {
  selectedCase: GrievanceCase;
  capabilities: Parameters<typeof ExtractionReviewSection>[0]["capabilities"];
  editPlatform: PlatformName;
  setEditPlatform: (v: PlatformName) => void;
  editJurisdiction: string;
  setEditJurisdiction: (v: string) => void;
  editTitle: string;
  setEditTitle: (v: string) => void;
  editCity: string;
  setEditCity: (v: string) => void;
  editCycleRaw: string;
  setEditCycleRaw: (v: string) => void;
  editScheme: string;
  setEditScheme: (v: string) => void;
  editExpected: string;
  setEditExpected: (v: string) => void;
  editReceived: string;
  setEditReceived: (v: string) => void;
  editDiscrepancy: string;
  setEditDiscrepancy: (v: string) => void;
  editCurrency: string;
  setEditCurrency: (v: string) => void;
  editWorkCompleted: string;
  setEditWorkCompleted: (v: string) => void;
  editSupportContact: string;
  setEditSupportContact: (v: string) => void;
  editTicketId: string;
  setEditTicketId: (v: string) => void;
  editSupportResponse: string;
  setEditSupportResponse: (v: string) => void;
  editDescription: string;
  setEditDescription: (v: string) => void;
  draftProvenance: Record<string, FieldProvenanceEntry>;
  setDraftProvenance: React.Dispatch<React.SetStateAction<Record<string, FieldProvenanceEntry>>>;
  dismissedConflicts: Record<string, boolean>;
  onDismissConflict: (key: string) => void;
  onApplyConflict: (conflict: ConflictSuggestion) => void;
  micCoordinator?: MicCoordinator;
  activeMicOwner?: MicOwner;
  onSaveMissingDetail?: (
    fieldName: string,
    rawInput: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  confirmNote: string;
  setConfirmNote: (v: string) => void;
  amendReason: string;
  setAmendReason: (v: string) => void;
  onSaveDraft: () => void;
  onRequestConfirmCase: () => void;
  isConfirmingCase?: boolean;
  onAmendConfirmed: () => void;
  onRequestDeleteCase: () => void;
  onOpenRecorder: () => void;
  onOpenClarification: () => void;
  onOpenEvidence: () => void;
  onOpenRouting?: () => void;
}

export function CaseReviewView({
  selectedCase,
  capabilities,
  editPlatform,
  setEditPlatform,
  editJurisdiction,
  setEditJurisdiction,
  editTitle,
  setEditTitle,
  editCity,
  setEditCity,
  editCycleRaw,
  setEditCycleRaw,
  editScheme,
  setEditScheme,
  editExpected,
  setEditExpected,
  editReceived,
  setEditReceived,
  editDiscrepancy,
  setEditDiscrepancy,
  editCurrency,
  setEditCurrency,
  editWorkCompleted,
  setEditWorkCompleted,
  editSupportContact,
  setEditSupportContact,
  editTicketId,
  setEditTicketId,
  editSupportResponse,
  setEditSupportResponse,
  editDescription,
  setEditDescription,
  draftProvenance,
  setDraftProvenance,
  dismissedConflicts,
  onDismissConflict,
  onApplyConflict,
  micCoordinator,
  activeMicOwner = "none",
  onSaveMissingDetail,
  confirmNote,
  setConfirmNote,
  amendReason,
  setAmendReason,
  onSaveDraft,
  onRequestConfirmCase,
  isConfirmingCase = false,
  onAmendConfirmed,
  onRequestDeleteCase,
  onOpenRecorder,
  onOpenClarification,
  onOpenEvidence,
  onOpenRouting,
}: CaseReviewViewProps) {
  function editFieldWithProvenance(fieldName: string, setter: (v: string) => void, value: string) {
    setter(value);
    setDraftProvenance((prev) => markFieldAsWorkerEdited(prev, fieldName));
  }

  const recOrderById = recordingOrderMap(selectedCase.voice_recordings ?? []);
  const rejectedByField = collectLatestRejectedClaims(
    selectedCase.extraction_drafts ?? [],
    selectedCase.voice_recordings ?? []
  );
  const latestRecording = [...(selectedCase.voice_recordings ?? [])].sort(
    (a, b) => b.recording_order - a.recording_order
  )[0];
  const isDraft = selectedCase.status === "draft";

  return (
    <div
      id="case-review-section"
      tabIndex={-1}
      className="space-y-5 focus:outline-none focus:ring-2 focus:ring-violet-action rounded-2xl"
    >
      {/* Top Status Strip (Stitch 04-case-review) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={isDraft ? "lilac" : "success"} dot>
              {isDraft ? "Extracted & Draft Review" : "Worker Confirmed Locally"}
            </StatusPill>
            <CaseStatusBadge status={selectedCase.status} testId="case-status-badge" />
          </div>

          <button
            type="button"
            onClick={onRequestDeleteCase}
            className="min-h-[38px] rounded-full border border-warning-ink/30 bg-warning-fill/50 hover:bg-warning-fill px-3.5 py-1.5 text-xs font-semibold text-warning-ink inline-flex items-center gap-1.5"
          >
            <TrashIcon className="w-3.5 h-3.5" />
            <span>Delete Case</span>
          </button>
        </div>

        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
          {isDraft ? "Does this match what happened?" : `Reviewed Case ${selectedCase.case_code}`}
        </h2>
        <p className="text-sm text-ink-muted leading-relaxed">
          {isDraft
            ? "Check extracted or typed claim details below. AI outputs stay unverified until you confirm them locally."
            : `Worker confirmed locally on ${
                selectedCase.confirmed_at
                  ? new Date(selectedCase.confirmed_at).toLocaleString()
                  : "record"
              }. Confirmed facts are protected against silent AI overwrites.`}
        </p>
      </div>

      {/* Confirmed Case Protection Banner */}
      {!isDraft && (
        <div
          data-testid="confirmed-case-banner"
          className="rounded-2xl border border-success-mint bg-success-fill/80 p-4 text-xs sm:text-sm text-success-ink space-y-1"
        >
          <div className="font-bold flex items-center gap-1.5">
            <CheckCircleIcon className="w-4 h-4 shrink-0" />
            <span>Case Details Confirmed Locally ({selectedCase.status})</span>
          </div>
          <p className="leading-relaxed">
            Confirmed facts remain locked against automatic extraction overwrites. Updating facts
            requires an explicit amendment reason below.
            {selectedCase.worker_confirmation_note
              ? ` Note: "${selectedCase.worker_confirmation_note}"`
              : ""}
          </p>
        </div>
      )}

      {/* Audio Playback & Transcript Snapshot Capsule (when voice recording exists) */}
      {latestRecording && (
        <LilacCard className="bg-lilac-tint/35 border-lilac-ring/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-lilac-tint text-violet-deep flex items-center justify-center">
                <MicIcon className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-ink">
                Latest Recording #{latestRecording.recording_order}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {latestRecording.detected_language && (
                <StatusPill tone="lilac">{latestRecording.detected_language}</StatusPill>
              )}
              <button
                type="button"
                onClick={onOpenRecorder}
                className="text-xs font-semibold text-violet-deep underline"
              >
                Manage audio &amp; transcripts
              </button>
            </div>
          </div>

          <audio
            controls
            preload="metadata"
            src={getVoiceRecordingAudioUrl(selectedCase.id, latestRecording.id)}
            className="w-full"
          />

          {latestRecording.effective_transcript && (
            <blockquote className="rounded-2xl bg-surface p-3.5 text-sm italic text-ink border border-surface-dim/60 leading-relaxed">
              &ldquo;{latestRecording.effective_transcript}&rdquo;
            </blockquote>
          )}
        </LilacCard>
      )}

      {/* Grounding Rejections, Multi-Recording Conflicts, Missing Info & History */}
      <ExtractionReviewSection
        capabilities={capabilities}
        selectedCase={selectedCase}
        dismissedConflictKeys={dismissedConflicts}
        onDismissConflict={onDismissConflict}
        onApplyConflict={onApplyConflict}
        micCoordinator={micCoordinator}
        activeMicOwner={activeMicOwner}
        onSaveMissingDetail={onSaveMissingDetail}
      />

      {/* Editable Structured Case Details Card */}
      <LilacCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-surface-low">
          <div>
            <h3 className="text-base font-bold text-ink">Structured Claim Details</h3>
            <p className="text-xs text-ink-muted">
              Leave unknown fields blank &mdash; blanks remain null cleanly.
            </p>
          </div>
          <StatusPill tone={isDraft ? "lilac" : "success"}>
            {isDraft ? "Needs Your OK" : "Confirmed Facts"}
          </StatusPill>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <label className="block font-semibold text-ink">
            Platform
            <select
              id="field-platform"
              value={editPlatform}
              onChange={(e) => {
                const next = e.target.value as PlatformName;
                setEditPlatform(next);
                setDraftProvenance((prev) => markFieldAsWorkerEdited(prev, "platform"));
              }}
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            >
              <option value="swiggy">Swiggy</option>
              <option value="zomato">Zomato</option>
              <option value="rapido">Rapido</option>
              <option value="uber">Uber</option>
              <option value="other">Other</option>
            </select>
            <FieldProvenanceHint
              fieldName="platform"
              isEmpty={!editPlatform || editPlatform === "other"}
              provenance={draftProvenance.platform}
              rejectedClaim={rejectedByField.platform}
              recordingOrderById={recOrderById}
            />
          </label>

          <div className="block font-semibold text-ink">
            <span>Grievance Category</span>
            <div className="mt-1 w-full min-h-[44px] flex items-center rounded-2xl border border-surface-dim/70 bg-surface-low px-3 py-2 text-sm text-ink">
              {selectedCase.category} (Payment / Incentive Discrepancy)
            </div>
            <FieldProvenanceHint
              fieldName="grievance_category"
              isEmpty={!selectedCase.category}
              provenance={draftProvenance.grievance_category}
              rejectedClaim={rejectedByField.grievance_category}
              recordingOrderById={recOrderById}
            />
          </div>

          <label className="block font-semibold text-ink">
            Disputed Amount
            <input
              id="field-discrepancy_amount_inr"
              type="number"
              min="0"
              step="any"
              value={editDiscrepancy}
              onChange={(e) =>
                editFieldWithProvenance("discrepancy_amount_inr", setEditDiscrepancy, e.target.value)
              }
              placeholder="Unknown"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="discrepancy_amount_inr"
              isEmpty={!editDiscrepancy.trim()}
              provenance={draftProvenance.discrepancy_amount_inr}
              rejectedClaim={rejectedByField.discrepancy_amount_inr}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block font-semibold text-ink">
            Currency
            <input
              type="text"
              value={editCurrency}
              onChange={(e) =>
                editFieldWithProvenance("currency", setEditCurrency, e.target.value)
              }
              placeholder="e.g. INR, rupees (unknown if blank)"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="currency"
              isEmpty={!editCurrency.trim()}
              provenance={draftProvenance.currency}
              rejectedClaim={rejectedByField.currency}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block font-semibold text-ink">
            Payout Period
            <input
              id="field-payout_cycle_raw"
              type="text"
              value={editCycleRaw}
              onChange={(e) =>
                editFieldWithProvenance("payout_cycle_raw", setEditCycleRaw, e.target.value)
              }
              placeholder="Unknown"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="payout_cycle_raw"
              isEmpty={!editCycleRaw.trim()}
              provenance={draftProvenance.payout_cycle_raw}
              rejectedClaim={rejectedByField.payout_cycle_raw}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block font-semibold text-ink">
            Incentive Scheme
            <input
              type="text"
              value={editScheme}
              onChange={(e) =>
                editFieldWithProvenance("incentive_scheme_name", setEditScheme, e.target.value)
              }
              placeholder="Unknown"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="incentive_scheme_name"
              isEmpty={!editScheme.trim()}
              provenance={draftProvenance.incentive_scheme_name}
              rejectedClaim={rejectedByField.incentive_scheme_name}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block font-semibold text-ink">
            Expected Payment (INR)
            <input
              type="number"
              min="0"
              step="any"
              value={editExpected}
              onChange={(e) =>
                editFieldWithProvenance("expected_amount_inr", setEditExpected, e.target.value)
              }
              placeholder="Unknown"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="expected_amount_inr"
              isEmpty={!editExpected.trim()}
              provenance={draftProvenance.expected_amount_inr}
              rejectedClaim={rejectedByField.expected_amount_inr}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block font-semibold text-ink">
            Actual Payment Received (INR)
            <input
              type="number"
              min="0"
              step="any"
              value={editReceived}
              onChange={(e) =>
                editFieldWithProvenance("received_amount_inr", setEditReceived, e.target.value)
              }
              placeholder="Unknown"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="received_amount_inr"
              isEmpty={!editReceived.trim()}
              provenance={draftProvenance.received_amount_inr}
              rejectedClaim={rejectedByField.received_amount_inr}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block font-semibold text-ink">
            Work Completed Summary
            <input
              type="text"
              value={editWorkCompleted}
              onChange={(e) =>
                editFieldWithProvenance(
                  "work_completed_summary",
                  setEditWorkCompleted,
                  e.target.value
                )
              }
              placeholder="Unknown"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="work_completed_summary"
              isEmpty={!editWorkCompleted.trim()}
              provenance={draftProvenance.work_completed_summary}
              rejectedClaim={rejectedByField.work_completed_summary}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block font-semibold text-ink">
            City / Work Zone
            <input
              type="text"
              value={editCity}
              onChange={(e) => editFieldWithProvenance("work_city", setEditCity, e.target.value)}
              placeholder="Unknown"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="work_city"
              isEmpty={!editCity.trim()}
              provenance={draftProvenance.work_city}
              rejectedClaim={rejectedByField.work_city}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block font-semibold text-ink">
            Previous Support Contacts
            <input
              type="text"
              value={editSupportContact}
              onChange={(e) =>
                editFieldWithProvenance(
                  "support_contact_summary",
                  setEditSupportContact,
                  e.target.value
                )
              }
              placeholder="Unknown"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="support_contact_summary"
              isEmpty={!editSupportContact.trim()}
              provenance={draftProvenance.support_contact_summary}
              rejectedClaim={rejectedByField.support_contact_summary}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block font-semibold text-ink">
            Previous Ticket ID
            <input
              type="text"
              value={editTicketId}
              onChange={(e) =>
                editFieldWithProvenance("prior_ticket_id", setEditTicketId, e.target.value)
              }
              placeholder="Unknown"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="prior_ticket_id"
              isEmpty={!editTicketId.trim()}
              provenance={draftProvenance.prior_ticket_id}
              rejectedClaim={rejectedByField.prior_ticket_id}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block sm:col-span-2 font-semibold text-ink">
            Support Response Summary
            <input
              type="text"
              value={editSupportResponse}
              onChange={(e) =>
                editFieldWithProvenance(
                  "support_response_summary",
                  setEditSupportResponse,
                  e.target.value
                )
              }
              placeholder="Unknown"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
            <FieldProvenanceHint
              fieldName="support_response_summary"
              isEmpty={!editSupportResponse.trim()}
              provenance={draftProvenance.support_response_summary}
              rejectedClaim={rejectedByField.support_response_summary}
              recordingOrderById={recOrderById}
            />
          </label>

          <label className="block font-semibold text-ink">
            Jurisdiction (blank = national)
            <input
              type="text"
              value={editJurisdiction}
              onChange={(e) => setEditJurisdiction(e.target.value)}
              placeholder="national (or state name)"
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
          </label>

          <label className="block font-semibold text-ink">
            Summary Title (optional)
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />
          </label>
        </div>

        <label className="block text-xs font-semibold text-ink">
          Issue Description
          <textarea
            rows={3}
            value={editDescription}
            onChange={(e) =>
              editFieldWithProvenance("issue_description", setEditDescription, e.target.value)
            }
            placeholder="Describe the payment or incentive discrepancy"
            className="mt-1 w-full rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
          />
          <FieldProvenanceHint
            fieldName="issue_description"
            isEmpty={!editDescription.trim()}
            provenance={draftProvenance.issue_description}
            rejectedClaim={rejectedByField.issue_description}
            recordingOrderById={recOrderById}
          />
        </label>

        {/* Pre-Confirmation Summary & Explicit Confirmation / Amendment Actions */}
        {isDraft ? (
          <div className="space-y-3 pt-3 border-t border-surface-low">
            <div
              id="pre-confirmation-summary"
              tabIndex={-1}
              data-testid="pre-confirmation-summary"
              className="rounded-2xl border border-lilac-ring/60 bg-lilac-tint/35 p-4 text-xs space-y-2 focus:outline-none focus:ring-2 focus:ring-violet-action"
            >
              <div className="font-bold text-ink text-sm">
                Case Summary Before Confirmation ({selectedCase.case_code})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-ink">
                <div>
                  Platform: <strong>{editPlatform}</strong>
                </div>
                <div>
                  Category: <strong>{selectedCase.category}</strong>
                </div>
                <div>
                  Disputed amount:{" "}
                  <strong>
                    {editDiscrepancy.trim()
                      ? `${editDiscrepancy} ${editCurrency || "INR"}`
                      : "Unknown / null"}
                  </strong>
                </div>
                <div>
                  Payout period: <strong>{editCycleRaw.trim() || "Unknown / null"}</strong>
                </div>
                <div>
                  Expected / Received:{" "}
                  <strong>
                    {editExpected.trim() || "Unknown"} / {editReceived.trim() || "Unknown"}
                  </strong>
                </div>
                <div>
                  Incentive scheme: <strong>{editScheme.trim() || "Unknown / null"}</strong>
                </div>
              </div>
              <div className="text-ink">
                Issue:{" "}
                <strong>{editDescription.trim() || "Missing (required before confirmation)"}</strong>
              </div>
              <div className="flex items-center gap-1.5 text-ink-muted pt-1">
                <LockIcon className="w-3.5 h-3.5 text-violet-deep shrink-0" />
                <span>
                  Confirming approves these details inside your local Case Wallet only &mdash; it
                  does NOT submit a complaint to any platform.
                </span>
              </div>
            </div>

            <input
              type="text"
              placeholder="Optional worker confirmation note"
              value={confirmNote}
              onChange={(e) => setConfirmNote(e.target.value)}
              className="w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
            />

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={isConfirmingCase}
                onClick={onRequestConfirmCase}
                className="flex-1 min-h-[50px] rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim px-5 py-3 text-sm font-semibold text-white shadow-lilac-sm"
              >
                {isConfirmingCase ? "Confirming Case..." : "Confirm Case Details"}
              </button>
              <button
                type="button"
                onClick={onSaveDraft}
                className="min-h-[48px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-5 py-2.5 text-sm font-semibold text-violet-label"
              >
                Save Draft
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 pt-3 border-t border-surface-low">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <ShieldIcon className="w-4 h-4 text-success-ink shrink-0" />
              <span>
                To update confirmed facts, provide an explicit amendment reason (recorded in your
                append-only timeline).
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="case-amend-reason"
                type="text"
                placeholder="Amendment reason (required, min 3 characters)"
                value={amendReason}
                onChange={(e) => setAmendReason(e.target.value)}
                className="flex-1 min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
              />
              <button
                type="button"
                onClick={onAmendConfirmed}
                className="min-h-[44px] rounded-full bg-ink hover:bg-ink/90 px-5 py-2 text-sm font-semibold text-white"
              >
                Amend Confirmed Case
              </button>
            </div>
          </div>
        )}
      </LilacCard>

      {/* Quick Next-Step Navigation Strip */}
      <div className="flex flex-wrap gap-2.5">
        {isDraft && (
          <button
            type="button"
            onClick={onOpenClarification}
            className="min-h-[42px] rounded-full bg-surface border border-surface-dim hover:bg-surface-low px-4 py-2 text-xs font-semibold text-ink"
          >
            &larr; Answer Missing Questions
          </button>
        )}
        <button
          type="button"
          onClick={onOpenEvidence}
          className="min-h-[42px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-4 py-2 text-xs font-semibold text-violet-label"
        >
          Manage Evidence Checklist &rarr;
        </button>
        {onOpenRouting && (
          <button
            type="button"
            onClick={onOpenRouting}
            className="min-h-[42px] rounded-full bg-surface border border-surface-dim hover:bg-surface-low px-4 py-2 text-xs font-semibold text-ink"
          >
            Grievance Routing &amp; Timeline &rarr;
          </button>
        )}
      </div>
    </div>
  );
}
