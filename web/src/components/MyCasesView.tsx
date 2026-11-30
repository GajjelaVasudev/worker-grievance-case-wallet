import { FormEvent, useState } from "react";
import type { GrievanceCase, PlatformName } from "../api/client";
import { ChevronRightIcon, FolderIcon, MicIcon, PlusIcon } from "./ui/Icons";
import { CaseStatusBadge, LilacCard } from "./ui/LilacPrimitives";

interface MyCasesViewProps {
  cases: GrievanceCase[];
  selectedCaseId: string | null;
  loading: boolean;
  error: string | null;
  newPlatform: PlatformName;
  setNewPlatform: (p: PlatformName) => void;
  newTitle: string;
  setNewTitle: (v: string) => void;
  newCity: string;
  setNewCity: (v: string) => void;
  newCycleRaw: string;
  setNewCycleRaw: (v: string) => void;
  newExpected: string;
  setNewExpected: (v: string) => void;
  newReceived: string;
  setNewReceived: (v: string) => void;
  newScheme: string;
  setNewScheme: (v: string) => void;
  newDescription: string;
  setNewDescription: (v: string) => void;
  onCreateDraft: (e: FormEvent) => Promise<void>;
  onSelectCase: (caseId: string) => void;
  onStartVoiceComplaint: () => void;
  onRetryLoad: () => void;
}

export function MyCasesView({
  cases,
  selectedCaseId,
  loading,
  error,
  newPlatform,
  setNewPlatform,
  newTitle,
  setNewTitle,
  newCity,
  setNewCity,
  newCycleRaw,
  setNewCycleRaw,
  newExpected,
  setNewExpected,
  newReceived,
  setNewReceived,
  newScheme,
  setNewScheme,
  newDescription,
  setNewDescription,
  onCreateDraft,
  onSelectCase,
  onStartVoiceComplaint,
  onRetryLoad,
}: MyCasesViewProps) {
  const [showManualForm, setShowManualForm] = useState(cases.length === 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-ink">My Cases</h2>
          <p className="text-sm text-ink-muted">
            Open any case to continue clarification, review facts, upload proof, or log timeline milestones.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartVoiceComplaint}
          className="min-h-[44px] rounded-full bg-ink hover:bg-ink/90 px-4 py-2 text-xs font-semibold text-white inline-flex items-center gap-2 shadow-lilac-sm"
        >
          <MicIcon className="w-4 h-4 text-lilac-ring" />
          <span>New Voice Complaint</span>
        </button>
      </div>

      {/* Cases List */}
      <LilacCard id="cases-list-section" tabIndex={-1} className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-ink">Local Wallet Cases ({cases.length})</h3>
        </div>

        {loading && cases.length === 0 ? (
          <div className="space-y-2.5 animate-pulse">
            <div className="h-20 rounded-2xl bg-surface-low" />
            <div className="h-20 rounded-2xl bg-surface-low" />
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-warning-fill/60 p-4 space-y-2 text-sm text-warning-ink">
            <div className="font-semibold">Could not load your cases</div>
            <p className="text-xs text-ink">{error}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="rounded-full bg-ink px-4 py-1.5 text-xs font-semibold text-white"
            >
              Try Again
            </button>
          </div>
        ) : cases.length === 0 ? (
          <div
            data-testid="my-cases-empty"
            className="rounded-2xl bg-surface-low p-6 text-center space-y-2"
          >
            <div className="w-12 h-12 rounded-full bg-lilac-tint text-violet-deep mx-auto flex items-center justify-center">
              <FolderIcon className="w-6 h-6" />
            </div>
            <div className="text-base font-semibold text-ink">Your case wallet is empty</div>
            <p className="text-xs text-ink-muted max-w-md mx-auto leading-relaxed">
              Record a new voice complaint or create a manual payment discrepancy draft below.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {cases.map((c) => {
              const details = c.confirmed_details ?? c.draft_details;
              const isSelected = selectedCaseId === c.id;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onSelectCase(c.id)}
                    className={`w-full text-left rounded-2xl border p-4 transition-all flex items-start justify-between gap-3 ${
                      isSelected
                        ? "border-violet-deep bg-lilac-tint/35 shadow-lilac-sm"
                        : "border-surface-dim/80 bg-surface hover:bg-surface-low/60"
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink">{c.case_code}</span>
                        <CaseStatusBadge status={c.status} />
                      </div>
                      <div className="text-sm font-semibold text-ink capitalize truncate">
                        {c.platform} &middot; {c.summary_title ?? "Payment Discrepancy"}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {details?.payout_cycle_raw
                          ? `Period: ${details.payout_cycle_raw}`
                          : "Period not recorded"}{" "}
                        &middot; {c.voice_recordings.length} audio &middot; {c.evidence_items.length}{" "}
                        evidence
                      </div>
                    </div>

                    <div className="flex flex-col items-end shrink-0">
                      <span className="text-base font-extrabold text-ink tabular-nums">
                        {details?.discrepancy_amount_inr !== null &&
                        details?.discrepancy_amount_inr !== undefined
                          ? `₹${details.discrepancy_amount_inr}`
                          : "Amount pending"}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-violet-deep mt-1">
                        <span>Review</span>
                        <ChevronRightIcon className="w-4 h-4" />
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </LilacCard>

      {/* Collapsible Manual Draft Creation Form */}
      <LilacCard className="space-y-3">
        <button
          type="button"
          onClick={() => setShowManualForm((prev) => !prev)}
          className="w-full flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-lilac-tint text-violet-deep flex items-center justify-center">
              <PlusIcon className="w-5 h-5" />
            </span>
            <div>
              <div className="text-base font-bold text-ink">Create Payment Discrepancy Draft</div>
              <div className="text-xs text-ink-muted">
                Prefer typing instead of voice? Leave unknown fields blank — they stay null.
              </div>
            </div>
          </div>
          <span className="rounded-full bg-surface-low px-3 py-1 text-xs font-semibold text-ink">
            {showManualForm ? "Hide" : "Open Form"}
          </span>
        </button>

        {showManualForm && (
          <form onSubmit={onCreateDraft} className="pt-2 space-y-3 border-t border-surface-low text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-ink">
                Platform
                <select
                  value={newPlatform}
                  onChange={(e) => setNewPlatform(e.target.value as PlatformName)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/20"
                >
                  <option value="swiggy">Swiggy</option>
                  <option value="zomato">Zomato</option>
                  <option value="rapido">Rapido</option>
                  <option value="uber">Uber</option>
                  <option value="other">Other</option>
                </select>
              </label>

              <label className="block text-xs font-semibold text-ink">
                Summary title (optional)
                <input
                  type="text"
                  placeholder="e.g. Weekly bonus shortfall"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/20"
                />
              </label>

              <label className="block text-xs font-semibold text-ink">
                City (optional)
                <input
                  type="text"
                  placeholder="e.g. Bengaluru"
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/20"
                />
              </label>

              <label className="block text-xs font-semibold text-ink">
                Payout cycle (optional)
                <input
                  type="text"
                  placeholder="e.g. 10–16 Nov"
                  value={newCycleRaw}
                  onChange={(e) => setNewCycleRaw(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/20"
                />
              </label>

              <label className="block text-xs font-semibold text-ink">
                Expected INR (optional)
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Unknown"
                  value={newExpected}
                  onChange={(e) => setNewExpected(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/20"
                />
              </label>

              <label className="block text-xs font-semibold text-ink">
                Received INR (optional)
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Unknown"
                  value={newReceived}
                  onChange={(e) => setNewReceived(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/20"
                />
              </label>
            </div>

            <label className="block text-xs font-semibold text-ink">
              Incentive scheme name (optional)
              <input
                type="text"
                placeholder="e.g. Rain Surge / Weekend Guarantee"
                value={newScheme}
                onChange={(e) => setNewScheme(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/20"
              />
            </label>

            <label className="block text-xs font-semibold text-ink">
              Describe the payment or incentive issue
              <textarea
                placeholder="What payment or incentive amount is missing?"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/20"
              />
            </label>

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-full bg-ink hover:bg-ink/90 px-5 py-2.5 text-sm font-semibold text-white shadow-lilac-sm"
            >
              Create Draft Case
            </button>
          </form>
        )}
      </LilacCard>
    </div>
  );
}
