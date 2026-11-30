import { FormEvent } from "react";
import type { EvidenceCategory, EvidenceItem, GrievanceCase } from "../api/client";
import { CheckCircleIcon, DownloadIcon, LockIcon, ShieldIcon, TrashIcon, UploadIcon } from "./ui/Icons";
import { LilacCard, StatusPill } from "./ui/LilacPrimitives";

interface EvidenceWalletViewProps {
  selectedCase: GrievanceCase;
  highlightMissingEvidence: boolean;
  evidenceCategory: EvidenceCategory;
  setEvidenceCategory: (cat: EvidenceCategory) => void;
  evidenceNote: string;
  setEvidenceNote: (note: string) => void;
  evidenceFile: File | null;
  setEvidenceFile: (file: File | null) => void;
  onUploadEvidence: (e: FormEvent) => Promise<void>;
  onRequestDeleteEvidence: (item: EvidenceItem) => void;
  onOpenRouting?: () => void;
  onOpenTimeline: () => void;
}

export function EvidenceWalletView({
  selectedCase,
  highlightMissingEvidence,
  evidenceCategory,
  setEvidenceCategory,
  evidenceNote,
  setEvidenceNote,
  evidenceFile,
  setEvidenceFile,
  onUploadEvidence,
  onRequestDeleteEvidence,
  onOpenRouting,
  onOpenTimeline,
}: EvidenceWalletViewProps) {
  const details = selectedCase.confirmed_details ?? selectedCase.draft_details;
  const checklist = selectedCase.evidence_checklist;
  const essentialRatio =
    checklist.essential_total > 0
      ? Math.round((checklist.essential_uploaded / checklist.essential_total) * 100)
      : 0;

  return (
    <div
      id="evidence-checklist-section"
      tabIndex={-1}
      className="space-y-5 focus:outline-none focus:ring-2 focus:ring-violet-action rounded-2xl"
    >
      {/* Context Pills & Heading (Stitch 05-evidence-wallet) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone="lilac" dot>
            {selectedCase.case_code}
          </StatusPill>
          <StatusPill tone="neutral" className="capitalize">
            {selectedCase.platform}
          </StatusPill>
          {details?.discrepancy_amount_inr !== null &&
            details?.discrepancy_amount_inr !== undefined && (
              <StatusPill tone="warning">₹{details.discrepancy_amount_inr} Disputed</StatusPill>
            )}
        </div>

        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
          Supporting Evidence
        </h2>
        <p className="text-sm text-ink-muted leading-relaxed">
          Attach payout screenshots, incentive offer details, or trip logs to back up your case.
          Only files you actually upload are counted.
        </p>
      </div>

      {/* Checklist Progress Card */}
      <LilacCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-lilac-tint text-violet-deep flex items-center justify-center shrink-0">
              <ShieldIcon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-base font-bold text-ink">
                Essential Proof: {checklist.essential_uploaded}/{checklist.essential_total} uploaded
              </div>
              <div className="text-xs text-ink-muted">
                Helpful proof: {checklist.helpful_uploaded}/{checklist.helpful_total} uploaded
              </div>
            </div>
          </div>

          <StatusPill tone={checklist.ready_for_escalation ? "success" : "lilac"}>
            {checklist.ready_for_escalation ? "Essential Checklist Complete" : "Evidence Needed"}
          </StatusPill>
        </div>

        <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
          <div
            className="h-full rounded-full bg-violet-action transition-all duration-500"
            style={{ width: `${essentialRatio}%` }}
          />
        </div>
      </LilacCard>

      {/* Payment Discrepancy Evidence Checklist Items */}
      <LilacCard className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-ink">Payment Discrepancy Evidence Checklist</h3>
          {details?.payout_cycle_raw && (
            <span className="text-xs text-ink-muted">Period: {details.payout_cycle_raw}</span>
          )}
        </div>

        <ul className="space-y-2.5">
          {checklist.items.map((item) => {
            const isMissing = item.status === "missing";
            const isEssential = item.priority === "essential";
            return (
              <li
                key={item.key}
                className={`rounded-2xl border p-4 space-y-2 transition-colors ${
                  highlightMissingEvidence && isMissing
                    ? "border-warning-ink/40 bg-warning-fill/35"
                    : "border-surface-dim/70 bg-surface-low/50"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{item.label}</span>
                      <StatusPill
                        tone={
                          !isMissing ? "success" : isEssential ? "warning" : "neutral"
                        }
                      >
                        {!isMissing
                          ? `Uploaded (${item.uploaded_count})`
                          : isEssential
                          ? "Required · Missing"
                          : "Helpful · Missing"}
                      </StatusPill>
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed">{item.guidance}</p>
                  </div>

                  {isMissing && (
                    <button
                      type="button"
                      onClick={() => {
                        setEvidenceCategory(item.key);
                        document.getElementById("evidence-upload-form")?.scrollIntoView({
                          behavior: "smooth",
                          block: "nearest",
                        });
                      }}
                      className="rounded-full bg-lilac-tint hover:bg-lilac-fixed px-3 py-1.5 text-xs font-semibold text-violet-label shrink-0"
                    >
                      Select to Upload
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </LilacCard>

      {/* Manual Upload Form */}
      <LilacCard className="space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-full bg-lilac-tint text-violet-deep flex items-center justify-center">
            <UploadIcon className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-base font-bold text-ink">Upload Evidence File</h3>
            <p className="text-xs text-ink-muted">
              Accepted formats: PNG, JPG, WEBP screenshot or PDF document.
            </p>
          </div>
        </div>

        <form
          id="evidence-upload-form"
          tabIndex={-1}
          onSubmit={onUploadEvidence}
          className="space-y-3 text-xs focus:outline-none focus:ring-2 focus:ring-violet-action rounded-2xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block font-semibold text-ink">
              Evidence Category
              <select
                id="evidence-category-select"
                value={evidenceCategory}
                onChange={(e) => setEvidenceCategory(e.target.value as EvidenceCategory)}
                className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
              >
                <option value="payout_summary">Payout summary</option>
                <option value="incentive_offer">Incentive scheme / offer details</option>
                <option value="order_or_trip_records">Relevant order or trip records</option>
                <option value="support_communication">Previous support communication</option>
                <option value="other">Other</option>
              </select>
            </label>

            <label className="block font-semibold text-ink">
              Note (optional)
              <input
                type="text"
                placeholder="e.g. Weekly payout screenshot"
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
              />
            </label>
          </div>

          <label className="block rounded-2xl border-2 border-dashed border-lilac-ring bg-surface-low/60 p-4 cursor-pointer">
            <div className="text-xs font-semibold text-ink mb-1.5">
              Choose File (.png, .jpg, .jpeg, .webp, .pdf)
            </div>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf"
              onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs text-ink-muted"
            />
          </label>

          <button
            type="submit"
            disabled={!evidenceFile}
            className="w-full min-h-[48px] rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim px-5 py-3 text-sm font-semibold text-white inline-flex items-center justify-center gap-2 shadow-lilac-sm"
          >
            <UploadIcon className="w-4 h-4" />
            <span>Upload Evidence</span>
          </button>

          <div className="flex items-center justify-center gap-1.5 text-xs text-ink-muted">
            <LockIcon className="w-3.5 h-3.5 text-violet-deep" />
            <span>Stored privately in your Case Wallet; never auto-shared externally.</span>
          </div>
        </form>
      </LilacCard>

      {/* Uploaded Files */}
      {selectedCase.evidence_items.length > 0 && (
        <LilacCard className="space-y-3">
          <h3 className="text-base font-bold text-ink">
            Uploaded Evidence Files ({selectedCase.evidence_items.length})
          </h3>
          <ul className="space-y-2 text-xs">
            {selectedCase.evidence_items.map((ev) => (
              <li
                key={ev.id}
                className="rounded-2xl border border-surface-dim/70 bg-surface-low/40 p-3 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-success-fill text-success-ink flex items-center justify-center shrink-0">
                    <CheckCircleIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-ink truncate">{ev.original_filename}</div>
                    <div className="text-ink-muted">
                      [{ev.evidence_category}] &middot; {Math.round(ev.size_bytes / 1024) || 1} KB
                      {ev.worker_note ? ` · ${ev.worker_note}` : ""}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={`/api/cases/${selectedCase.id}/evidence/${ev.id}/file`}
                    className="rounded-full bg-surface border border-surface-dim px-3 py-1.5 font-semibold text-ink inline-flex items-center gap-1 hover:bg-surface-low"
                  >
                    <DownloadIcon className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteEvidence(ev)}
                    className="rounded-full bg-warning-fill/60 hover:bg-warning-fill px-3 py-1.5 font-semibold text-warning-ink inline-flex items-center gap-1"
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </LilacCard>
      )}

      <div className="flex flex-wrap gap-2.5">
        {onOpenRouting && (
          <button
            type="button"
            data-testid="evidence-open-routing-btn"
            onClick={onOpenRouting}
            className="min-h-[44px] rounded-full bg-ink hover:bg-ink/90 px-5 py-2 text-xs font-semibold text-white shadow-lilac-sm"
          >
            Next: Grievance Routing &amp; Submit &rarr;
          </button>
        )}
        <button
          type="button"
          onClick={onOpenTimeline}
          className="min-h-[42px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-4 py-2 text-xs font-semibold text-violet-label"
        >
          View Progress Timeline &rarr;
        </button>
      </div>
    </div>
  );
}
