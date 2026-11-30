import type { FieldProvenanceEntry } from "../api/client";
import type { RejectedClaimSummary } from "../voice/extractionHelpers";

interface FieldProvenanceHintProps {
  fieldName: string;
  isEmpty: boolean;
  provenance?: FieldProvenanceEntry;
  rejectedClaim?: RejectedClaimSummary;
  recordingOrderById: Map<string, number>;
}

export function FieldProvenanceHint({
  fieldName,
  isEmpty,
  provenance,
  rejectedClaim,
  recordingOrderById,
}: FieldProvenanceHintProps) {
  if (isEmpty && rejectedClaim) {
    return (
      <div
        data-testid={`provenance-rejected-${fieldName}`}
        className="mt-1.5 rounded-xl border border-warning-ink/25 bg-warning-fill px-3 py-1.5 text-[11px] text-warning-ink font-normal"
      >
        <span className="font-semibold">Rejected by grounding check:</span>{" "}
        {rejectedClaim.claim.reason}
        {rejectedClaim.claim.rejected_value !== null &&
          rejectedClaim.claim.rejected_value !== undefined && (
            <span className="block text-warning-ink mt-0.5">
              Rejected AI value: <code>{String(rejectedClaim.claim.rejected_value)}</code>
              {rejectedClaim.claim.rejected_quote
                ? ` (quote: "${rejectedClaim.claim.rejected_quote}")`
                : ""}
            </span>
          )}
      </div>
    );
  }

  if (provenance?.origin === "llm_extracted" && provenance.source_quote) {
    const recOrder = provenance.voice_recording_id
      ? recordingOrderById.get(provenance.voice_recording_id)
      : undefined;
    const layerText =
      provenance.transcript_layer === "raw_transcript"
        ? "original ASR transcript"
        : provenance.transcript_layer === "worker_edited_transcript"
        ? "worker-edited transcript"
        : "transcript";
    return (
      <div
        data-testid={`provenance-supported-${fieldName}`}
        className="mt-1.5 rounded-xl border border-lilac-ring/60 bg-lilac-tint/50 px-3 py-1.5 text-[11px] text-violet-label font-normal"
      >
        <span className="font-semibold">AI draft quote:</span> &ldquo;{provenance.source_quote}
        &rdquo;
        <span className="text-ink-muted">
          {" "}
          ({recOrder ? `Recording #${recOrder}, ` : ""}
          {layerText} &mdash; confirm below)
        </span>
      </div>
    );
  }

  if (provenance?.origin === "worker_edited" || provenance?.origin === "worker_input") {
    return (
      <div
        data-testid={`provenance-worker-${fieldName}`}
        className="mt-1.5 rounded-xl border border-success-mint bg-success-fill/70 px-3 py-1.5 text-[11px] text-success-ink font-normal"
      >
        <span className="font-semibold">Worker entered / edited</span> (supersedes AI draft)
      </div>
    );
  }

  if (provenance?.origin === "transcript_quote" && provenance.source_quote) {
    return (
      <div className="mt-1.5 rounded-xl border border-lilac-ring/60 bg-lilac-tint/50 px-3 py-1.5 text-[11px] text-violet-label font-normal">
        <span className="font-semibold">Voice answer quote:</span> &ldquo;{provenance.source_quote}
        &rdquo;
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="mt-1 text-[11px] text-ink-muted font-normal">
        Currently unknown / blank (not inferred)
      </div>
    );
  }

  return null;
}
