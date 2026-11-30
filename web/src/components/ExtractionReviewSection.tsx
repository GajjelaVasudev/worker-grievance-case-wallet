import type {
  CapabilitiesResponse,
  ConflictSuggestion,
  FieldProvenanceEntry,
  GrievanceCase,
} from "../api/client";
import {
  collectLatestRejectedClaims,
  collectUnresolvedConflicts,
  formatHumanFieldLabel,
  formatMissingFieldQuestion,
  groupMissingAndFollowupItems,
  recordingOrderMap,
} from "../voice/extractionHelpers";
import { StatusPill } from "./ui/LilacPrimitives";

interface ExtractionReviewSectionProps {
  capabilities: CapabilitiesResponse | null;
  selectedCase: GrievanceCase;
  dismissedConflictKeys: Record<string, boolean>;
  onDismissConflict: (key: string) => void;
  onApplyConflict: (conflict: ConflictSuggestion) => void;
}

function formatProvenanceSource(
  prov: FieldProvenanceEntry | null,
  orderById: Map<string, number>
): string {
  if (!prov) return "Initial / manual value";
  const recOrder = prov.voice_recording_id ? orderById.get(prov.voice_recording_id) : undefined;
  const quotePart = prov.source_quote ? `quote: "${prov.source_quote}"` : prov.origin;
  return recOrder ? `Recording #${recOrder} (${quotePart})` : quotePart;
}

export function ExtractionReviewSection({
  capabilities,
  selectedCase,
  dismissedConflictKeys,
  onDismissConflict,
  onApplyConflict,
}: ExtractionReviewSectionProps) {
  const llmConfigured = Boolean(capabilities?.llm.configured);
  const orderById = recordingOrderMap(selectedCase.voice_recordings);
  const activeDetails = selectedCase.confirmed_details ?? selectedCase.draft_details;

  const rejectedClaims = Object.values(
    collectLatestRejectedClaims(
      selectedCase.extraction_drafts ?? [],
      selectedCase.voice_recordings ?? []
    )
  );
  const unresolvedConflicts = collectUnresolvedConflicts(
    selectedCase.extraction_drafts ?? [],
    activeDetails,
    selectedCase.voice_recordings ?? []
  ).filter((item) => !dismissedConflictKeys[`${item.draftId}:${item.field}`]);

  const { clarifications, missingFacts, followupQuestions } = groupMissingAndFollowupItems(
    selectedCase.missing_fields ?? []
  );

  const drafts = selectedCase.extraction_drafts ?? [];

  return (
    <div className="space-y-3">
      {capabilities && !llmConfigured && (
        <div
          role="status"
          className="rounded-2xl border border-lilac-ring/60 bg-lilac-tint/50 p-3.5 text-xs text-ink leading-relaxed"
        >
          <strong>Gemini AI extraction unavailable ({capabilities.llm.status_message}):</strong>{" "}
          Structured fields are never fabricated or filled with sample data. Review and enter all
          case details manually below before confirming.
        </div>
      )}

      {unresolvedConflicts.length > 0 && (
        <div
          data-testid="conflict-suggestions-panel"
          className="rounded-2xl border border-warning-ink/30 bg-warning-fill/40 p-4 space-y-3 text-xs text-ink"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-sm text-warning-ink">
              Conflicting Values Across Recordings ({unresolvedConflicts.length})
            </div>
            <StatusPill tone="warning">Worker Review Required</StatusPill>
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            {selectedCase.status === "draft"
              ? "Previous values were NOT overwritten automatically. Choose which value to keep in your draft."
              : "This case is already confirmed; confirmed details remain locked. Use 'Amend Confirmed Case' below with a reason if you want to update confirmed facts."}
          </p>
          <ul className="space-y-2.5">
            {unresolvedConflicts.map((item) => {
              const key = `${item.draftId}:${item.field}`;
              return (
                <li
                  key={key}
                  className="rounded-2xl border border-surface-dim bg-surface p-3.5 space-y-2"
                >
                  <div className="font-bold text-ink">
                    {formatHumanFieldLabel(item.field)}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="rounded-xl bg-surface-low p-2.5 border border-surface-dim/60">
                      <div className="font-semibold text-ink">
                        Current value: <code>{String(item.conflict.existing_value)}</code>
                      </div>
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        Source: {formatProvenanceSource(item.conflict.existing_provenance, orderById)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-lilac-tint/50 p-2.5 border border-lilac-ring/60">
                      <div className="font-semibold text-violet-label">
                        New extraction
                        {item.proposedRecordingOrder ? ` (#${item.proposedRecordingOrder})` : ""}:{" "}
                        <code>{String(item.conflict.proposed_value)}</code>
                      </div>
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        Source: {formatProvenanceSource(item.conflict.proposed_provenance, orderById)}
                      </div>
                    </div>
                  </div>
                  {selectedCase.status === "draft" && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onApplyConflict(item.conflict)}
                        className="rounded-full bg-ink hover:bg-ink/90 px-4 py-1.5 text-xs font-semibold text-white"
                      >
                        Use Proposed Value ({String(item.conflict.proposed_value)})
                      </button>
                      <button
                        type="button"
                        onClick={() => onDismissConflict(key)}
                        className="rounded-full bg-lilac-tint hover:bg-lilac-fixed px-4 py-1.5 text-xs font-semibold text-violet-label"
                      >
                        Keep Current Value
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {rejectedClaims.length > 0 && (
        <div
          data-testid="rejected-claims-panel"
          className="rounded-2xl border border-warning-ink/30 bg-warning-fill/60 p-4 text-xs text-warning-ink space-y-1.5"
        >
          <div className="font-bold text-sm">
            Claims Rejected by Grounding Validation ({rejectedClaims.length})
          </div>
          <p className="text-xs leading-relaxed">
            Unsupported or mismatched AI outputs were stripped and left empty until verified by you:
          </p>
          <ul className="list-disc pl-4 space-y-1">
            {rejectedClaims.map((rc) => (
              <li key={rc.field}>
                <strong>{formatHumanFieldLabel(rc.field)}</strong>
                {rc.recordingOrder ? ` (Recording #${rc.recordingOrder})` : ""}: {rc.claim.reason}
                {rc.claim.rejected_value !== null && rc.claim.rejected_value !== undefined
                  ? ` — rejected "${String(rc.claim.rejected_value)}"`
                  : ""}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(clarifications.length > 0 || missingFacts.length > 0 || followupQuestions.length > 0) && (
        <div className="rounded-2xl border border-lilac-ring/50 bg-lilac-tint/35 p-4 text-xs text-ink space-y-2.5">
          {clarifications.length > 0 && (
            <div>
              <div className="font-bold text-violet-label">
                Clarification Required ({clarifications.length})
              </div>
              <ul className="list-disc pl-4 mt-1 space-y-0.5 text-ink-muted">
                {clarifications.map((m, idx) => (
                  <li key={`${m.field}-${idx}`}>
                    <span className="font-semibold text-ink">
                      {formatHumanFieldLabel(m.field)}:
                    </span>{" "}
                    {m.prompt || formatMissingFieldQuestion(m)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {missingFacts.length > 0 && (
            <div data-testid="missing-case-details-panel">
              <div className="font-bold text-ink">
                Missing / Unknown Case Details ({missingFacts.length})
              </div>
              <ul className="list-disc pl-4 mt-1 space-y-1 text-ink-muted">
                {missingFacts.map((m, idx) => (
                  <li key={`${m.field}-${idx}`}>{formatMissingFieldQuestion(m)}</li>
                ))}
              </ul>
            </div>
          )}

          {followupQuestions.length > 0 && (
            <div>
              <div className="font-bold text-ink">
                Suggested Follow-up Questions ({followupQuestions.length})
              </div>
              <ul className="list-disc pl-4 mt-1 space-y-0.5 text-ink-muted">
                {followupQuestions.map((q, idx) => (
                  <li key={`followup-${idx}`}>{q.prompt}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {drafts.length > 0 && (
        <details className="rounded-2xl border border-surface-dim/70 bg-surface-low p-3.5 text-xs">
          <summary className="cursor-pointer font-bold text-ink">
            Extraction History ({drafts.length} {drafts.length === 1 ? "run" : "runs"} preserved)
          </summary>
          <ul className="mt-2.5 space-y-2">
            {drafts.map((d, index) => {
              const recOrder = orderById.get(d.voice_recording_id);
              const groundedCount = Object.keys(d.field_provenance ?? {}).length;
              const rejectedCount = Object.keys(d.stripped_ungrounded_fields ?? {}).length;
              const conflictCount = Object.keys(d.conflict_suggestions ?? {}).length;
              return (
                <li
                  key={d.id}
                  className="rounded-xl border border-surface-dim/60 bg-surface p-2.5 text-[11px] space-y-0.5"
                >
                  <div className="font-semibold flex flex-wrap justify-between gap-2 text-ink">
                    <span>
                      Run #{index + 1} &middot; {recOrder ? `Recording #${recOrder}` : "Recording"}{" "}
                      (
                      {d.source_transcript_layer === "worker_edited_transcript"
                        ? "Worker-edited transcript"
                        : d.source_transcript_layer === "raw_transcript"
                        ? "Original transcript"
                        : d.source_transcript_layer}
                      )
                    </span>
                    <span className="uppercase text-violet-label">{d.extraction_status}</span>
                  </div>
                  <div className="text-ink-muted">
                    Model: {d.llm_model ?? d.llm_provider} &middot; Grounded: {groundedCount} &middot;
                    Rejected: {rejectedCount} &middot; Conflicts: {conflictCount} &middot;{" "}
                    {new Date(d.created_at).toLocaleString()}
                  </div>
                  {d.error_message && <div className="text-warning-ink">{d.error_message}</div>}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
