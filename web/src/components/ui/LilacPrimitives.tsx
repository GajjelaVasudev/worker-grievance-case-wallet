import type { ReactNode } from "react";
import { AlertIcon, ArrowForwardIcon, LockIcon, ShieldIcon } from "./Icons";

export type PillTone = "neutral" | "lilac" | "success" | "warning" | "ink";

const PILL_STYLES: Record<PillTone, string> = {
  neutral: "bg-surface-low text-ink-muted border-surface-dim/80",
  lilac: "bg-lilac-tint text-violet-label border-lilac-ring/50",
  success: "bg-success-fill text-success-ink border-success-mint/60",
  warning: "bg-warning-fill text-warning-ink border-warning-ink/20",
  ink: "bg-ink text-white border-ink",
};

export function StatusPill({
  tone = "neutral",
  dot = false,
  children,
  className = "",
  testId,
}: {
  tone?: PillTone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold leading-none ${PILL_STYLES[tone]} ${className}`}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full ${
            tone === "success"
              ? "bg-success-ink"
              : tone === "warning"
              ? "bg-warning-ink"
              : tone === "lilac"
              ? "bg-violet-deep"
              : "bg-ink-muted"
          }`}
        />
      )}
      <span>{children}</span>
    </span>
  );
}

export function formatCaseStatusMeta(status: string): { label: string; tone: PillTone } {
  switch (status) {
    case "draft":
      return { label: "Draft (Needs Review)", tone: "lilac" };
    case "confirmed":
      return { label: "Confirmed Locally", tone: "success" };
    case "submission_reported":
      return { label: "Submission Reported (Unverified)", tone: "lilac" };
    case "submission_with_evidence":
      return { label: "Submission With Evidence", tone: "lilac" };
    case "acknowledgement_reported":
      return { label: "Acknowledgement Reported", tone: "lilac" };
    case "response_reported":
      return { label: "Response Reported", tone: "lilac" };
    case "escalation_reported":
      return { label: "Escalation Reported", tone: "lilac" };
    case "follow_up_reported":
      return { label: "Follow-Up Sent", tone: "lilac" };
    case "resolved":
      return { label: "Resolved (Worker-Recorded)", tone: "success" };
    case "partially_resolved":
      return { label: "Partially Resolved", tone: "lilac" };
    case "rejected":
      return { label: "Rejected by Platform", tone: "warning" };
    case "unresolved":
      return { label: "Unresolved · Open for Escalation", tone: "warning" };
    case "closed":
      return { label: "Closed", tone: "neutral" };
    default:
      return { label: status.replace(/_/g, " "), tone: "neutral" };
  }
}

export function CaseStatusBadge({
  status,
  testId,
}: {
  status: string;
  testId?: string;
}) {
  const meta = formatCaseStatusMeta(status);
  return (
    <StatusPill tone={meta.tone} dot testId={testId}>
      {meta.label}
    </StatusPill>
  );
}

export function LilacCard({
  children,
  className = "",
  id,
  tabIndex,
  testId,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
  tabIndex?: number;
  testId?: string;
}) {
  return (
    <section
      id={id}
      tabIndex={tabIndex}
      data-testid={testId}
      className={`rounded-2xl bg-surface border border-surface-dim/70 shadow-lilac-card p-5 focus:outline-none focus:ring-2 focus:ring-violet-action ${className}`}
    >
      {children}
    </section>
  );
}

export function NoticeBanner({
  tone = "lilac",
  role = "status",
  children,
  className = "",
  testId,
}: {
  tone?: "lilac" | "success" | "warning" | "neutral";
  role?: "status" | "alert";
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  const styles =
    tone === "success"
      ? "bg-success-fill border-success-mint/60 text-success-ink"
      : tone === "warning"
      ? "bg-warning-fill border-warning-ink/20 text-warning-ink"
      : tone === "neutral"
      ? "bg-surface-low border-surface-dim text-ink"
      : "bg-lilac-tint/70 border-lilac-ring/50 text-ink";

  return (
    <div
      role={role}
      aria-live={role === "alert" ? "assertive" : "polite"}
      data-testid={testId}
      className={`rounded-2xl border p-4 text-sm leading-relaxed flex items-start gap-3 ${styles} ${className}`}
    >
      <span className="mt-0.5 shrink-0">
        {tone === "warning" ? <AlertIcon className="w-5 h-5" /> : <ShieldIcon className="w-5 h-5" />}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export interface ConfirmationSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  summaryPill?: string;
  bullets?: Array<{ text: string; tone?: "lilac" | "success" | "warning" }>;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testId?: string;
}

/**
 * Stitch 07 Escalation/Confirmation Bottom-Sheet Dialog (Lilac Meadow).
 */
export function ConfirmationSheet({
  open,
  title,
  subtitle,
  summaryPill,
  bullets = [],
  confirmLabel,
  cancelLabel = "Cancel, Go Back",
  danger = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
  testId = "sensitive-voice-action-dialog",
}: ConfirmationSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-sheet-title"
        data-testid={testId}
        className="w-full max-w-md rounded-3xl bg-surface p-6 shadow-2xl border border-surface-dim/80 space-y-4 text-ink"
      >
        <div className="w-10 h-1 rounded-full bg-surface-dim mx-auto sm:hidden" aria-hidden="true" />

        <div className="flex flex-col items-center text-center gap-2.5">
          <div
            className={`w-14 h-14 rounded-full flex items-center justify-center ${
              danger ? "bg-warning-fill text-warning-ink" : "bg-lilac-tint text-violet-label"
            }`}
          >
            {danger ? <AlertIcon className="w-7 h-7" /> : <ShieldIcon className="w-7 h-7" />}
          </div>
          <h2 id="confirm-sheet-title" className="text-xl font-bold tracking-tight text-ink">
            {title}
          </h2>
          {subtitle && <p className="text-sm text-ink-muted leading-relaxed">{subtitle}</p>}
        </div>

        {summaryPill && (
          <div className="rounded-2xl bg-surface-low px-4 py-2.5 text-center text-xs font-semibold text-violet-label">
            {summaryPill}
          </div>
        )}

        {bullets.length > 0 && (
          <ul className="space-y-2 text-xs">
            {bullets.map((b, idx) => (
              <li
                key={idx}
                className={`rounded-2xl p-3 leading-relaxed ${
                  b.tone === "success"
                    ? "bg-success-fill text-success-ink"
                    : b.tone === "warning"
                    ? "bg-warning-fill text-warning-ink"
                    : "bg-surface-low text-ink"
                }`}
              >
                {b.text}
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-center gap-1.5 text-xs text-ink-muted">
          <LockIcon className="w-3.5 h-3.5 text-violet-deep" />
          <span>Explicit manual click confirmation required.</span>
        </div>

        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            disabled={confirmDisabled}
            onClick={onConfirm}
            className={`w-full min-h-[52px] rounded-full px-6 py-3 text-sm font-semibold text-white flex items-center justify-center gap-2 shadow-lilac-sm active:scale-[0.99] transition-transform disabled:opacity-60 disabled:cursor-not-allowed ${
              danger ? "bg-warning-ink hover:opacity-95" : "bg-ink hover:bg-ink/90"
            }`}
          >
            <span>{confirmLabel}</span>
            <ArrowForwardIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={confirmDisabled}
            onClick={onCancel}
            className="w-full min-h-[48px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-6 py-3 text-sm font-semibold text-violet-label active:scale-[0.99] transition-transform disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
