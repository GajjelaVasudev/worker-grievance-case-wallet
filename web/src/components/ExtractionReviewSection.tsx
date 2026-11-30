import { useEffect, useMemo, useRef, useState } from "react";
import type {
  CapabilitiesResponse,
  ConflictSuggestion,
  FieldProvenanceEntry,
  GrievanceCase,
  MissingFieldItem,
} from "../api/client";
import {
  collectLatestRejectedClaims,
  collectUnresolvedConflicts,
  formatHumanFieldLabel,
  formatMissingFieldQuestion,
  groupMissingAndFollowupItems,
  recordingOrderMap,
} from "../voice/extractionHelpers";
import {
  computeMissingDetailsProgress,
  createFieldDictationController,
  type FieldDictationController,
  formatFieldValueForInput,
  getMissingFieldInputKind,
  isCaseFieldFilled,
  mergeTrackedMissingFields,
} from "../voice/fieldDictation";
import type { MicCoordinator, MicOwner } from "../voice/micCoordinator";
import { isVoiceNavigationSupported } from "../voice/voiceCommands";
import { AlertIcon, CheckCircleIcon, MicIcon, StopCircleIcon } from "./ui/Icons";
import { StatusPill } from "./ui/LilacPrimitives";

interface ExtractionReviewSectionProps {
  capabilities: CapabilitiesResponse | null;
  selectedCase: GrievanceCase;
  dismissedConflictKeys: Record<string, boolean>;
  onDismissConflict: (key: string) => void;
  onApplyConflict: (conflict: ConflictSuggestion) => void;
  micCoordinator?: MicCoordinator;
  activeMicOwner?: MicOwner;
  onSaveMissingDetail?: (
    fieldName: string,
    rawInput: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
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
  micCoordinator,
  activeMicOwner = "none",
  onSaveMissingDetail,
}: ExtractionReviewSectionProps) {
  const llmConfigured = Boolean(capabilities?.llm.configured);
  const orderById = recordingOrderMap(selectedCase.voice_recordings);
  const activeDetails = selectedCase.confirmed_details ?? selectedCase.draft_details;
  const isDraft = selectedCase.status === "draft";
  const speechSupported = isVoiceNavigationSupported();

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

  // Preserve missing-question items for the current case session so answered questions stay visible as Completed
  const [trackedCaseId, setTrackedCaseId] = useState<string>(selectedCase.id);
  const [trackedMissing, setTrackedMissing] = useState<MissingFieldItem[]>(missingFacts);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [dictatedPendingReview, setDictatedPendingReview] = useState<Record<string, boolean>>({});
  const [savingFields, setSavingFields] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [fieldNotices, setFieldNotices] = useState<Record<string, string>>({});
  const [listeningField, setListeningField] = useState<string | null>(null);

  const dictationControllerRef = useRef<FieldDictationController | null>(null);

  // Sync missing checklist & saved field values cleanly across case changes or backend updates
  const missingKey = missingFacts.map((m) => m.field).join(",");
  useEffect(() => {
    if (trackedCaseId !== selectedCase.id) {
      dictationControllerRef.current?.dispose();
      setTrackedCaseId(selectedCase.id);
      setTrackedMissing(missingFacts);
      const initialVals: Record<string, string> = {};
      for (const item of missingFacts) {
        initialVals[item.field] = formatFieldValueForInput(
          activeDetails,
          selectedCase.platform,
          item.field
        );
      }
      setDraftValues(initialVals);
      setDictatedPendingReview({});
      setSavingFields({});
      setFieldErrors({});
      setFieldNotices({});
      setListeningField(null);
      return;
    }

    const merged = mergeTrackedMissingFields(trackedMissing, missingFacts);
    setTrackedMissing(merged);
    setDraftValues((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const item of merged) {
        if (next[item.field] === undefined) {
          next[item.field] = formatFieldValueForInput(
            activeDetails,
            selectedCase.platform,
            item.field
          );
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [selectedCase.id, selectedCase.updated_at, missingKey]);

  // Attach shared Web Speech + MicCoordinator field dictation controller
  useEffect(() => {
    if (!micCoordinator) {
      dictationControllerRef.current = null;
      return;
    }
    const controller = createFieldDictationController({
      micCoordinator,
      onEvent: (ev) => {
        if (ev.type === "listening_started") {
          setListeningField(ev.fieldName);
          setFieldErrors((prev) => {
            const next = { ...prev };
            delete next[ev.fieldName];
            return next;
          });
          setFieldNotices((prev) => ({
            ...prev,
            [ev.fieldName]:
              "Listening via browser speech recognition... Speak clearly or tap Stop.",
          }));
          return;
        }

        if (ev.type === "recognized") {
          setDraftValues((prev) => {
            const existing = (prev[ev.fieldName] ?? "").trim();
            const isPlatform = getMissingFieldInputKind(ev.fieldName) === "platform";
            const nextValue = isPlatform
              ? ev.text.trim().toLowerCase()
              : existing
              ? `${existing} ${ev.text}`.trim()
              : ev.text.trim();
            return { ...prev, [ev.fieldName]: nextValue };
          });
          setDictatedPendingReview((prev) => ({ ...prev, [ev.fieldName]: true }));
          setFieldErrors((prev) => {
            const next = { ...prev };
            delete next[ev.fieldName];
            return next;
          });
          setFieldNotices((prev) => ({
            ...prev,
            [ev.fieldName]:
              "Speech captured (not saved or confirmed yet). Review or edit above, then click Confirm & Save Answer.",
          }));
          return;
        }

        if (ev.type === "empty_result") {
          setListeningField(null);
          setFieldNotices((prev) => ({
            ...prev,
            [ev.fieldName]: ev.message,
          }));
          return;
        }

        if (ev.type === "error") {
          setListeningField((curr) => (curr === ev.fieldName ? null : curr));
          setFieldErrors((prev) => ({
            ...prev,
            [ev.fieldName]: ev.message,
          }));
          return;
        }

        if (ev.type === "stopped") {
          setListeningField((curr) => (curr === ev.fieldName ? null : curr));
          setFieldNotices((prev) => {
            const currentNotice = prev[ev.fieldName] ?? "";
            if (currentNotice.startsWith("Listening")) {
              const next = { ...prev };
              delete next[ev.fieldName];
              return next;
            }
            return prev;
          });
        }
      },
    });
    dictationControllerRef.current = controller;
    return () => {
      controller.dispose();
      dictationControllerRef.current = null;
    };
  }, [micCoordinator]);

  const effectiveTracked =
    trackedCaseId === selectedCase.id ? trackedMissing : missingFacts;

  const progress = useMemo(
    () =>
      computeMissingDetailsProgress({
        trackedItems: effectiveTracked,
        details: activeDetails,
        platform: selectedCase.platform,
        provenance: selectedCase.field_provenance,
      }),
    [effectiveTracked, activeDetails, selectedCase.platform, selectedCase.field_provenance]
  );

  async function handleToggleDictation(fieldName: string) {
    const controller = dictationControllerRef.current;
    if (!controller) {
      setFieldErrors((prev) => ({
        ...prev,
        [fieldName]:
          "Voice dictation requires browser speech support. Type your answer directly in the box.",
      }));
      return;
    }

    if (listeningField === fieldName) {
      await controller.stop();
      return;
    }

    await controller.startForField(fieldName);
  }

  async function handleSaveField(fieldName: string) {
    if (!onSaveMissingDetail || savingFields[fieldName]) return;
    if (listeningField === fieldName) {
      await dictationControllerRef.current?.stop();
    }

    const rawVal = draftValues[fieldName] ?? "";
    setSavingFields((prev) => ({ ...prev, [fieldName]: true }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[fieldName];
      return next;
    });

    try {
      const result = await onSaveMissingDetail(fieldName, rawVal);
      if (!result.ok) {
        setFieldErrors((prev) => ({ ...prev, [fieldName]: result.error }));
        return;
      }
      setDictatedPendingReview((prev) => ({ ...prev, [fieldName]: false }));
      setFieldNotices((prev) => {
        const next = { ...prev };
        delete next[fieldName];
        return next;
      });
    } finally {
      setSavingFields((prev) => ({ ...prev, [fieldName]: false }));
    }
  }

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

      {(clarifications.length > 0 || effectiveTracked.length > 0 || followupQuestions.length > 0) && (
        <div className="rounded-2xl border border-lilac-ring/50 bg-surface p-4 sm:p-5 text-xs text-ink space-y-4 shadow-lilac-sm">
          {clarifications.length > 0 && (
            <div className="rounded-2xl border border-lilac-ring/50 bg-lilac-tint/35 p-3.5">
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

          {effectiveTracked.length > 0 && (
            <div data-testid="missing-case-details-panel" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-ink">
                    Missing / Unknown Case Details
                  </h3>
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    Optional missing details do not block confirming your case. Answer any details you know below.
                  </p>
                </div>
                <StatusPill
                  tone={progress.completed === progress.total ? "success" : "warning"}
                  dot
                  testId="missing-details-progress"
                >
                  {progress.label}
                </StatusPill>
              </div>

              {/* Simple Progress Bar */}
              <div
                className="w-full h-2 rounded-full bg-surface-container overflow-hidden"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.completed}
                aria-label="Missing case details completion progress"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    progress.completed === progress.total ? "bg-success-ink" : "bg-violet-action"
                  }`}
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              <div className="rounded-xl bg-surface-low border border-surface-dim/60 px-3 py-2 text-[11px] text-ink-muted leading-relaxed">
                Voice input beside a question uses your browser&rsquo;s speech recognition service
                (internet &amp; microphone permission required; never uploads audio or calls Sarvam)
                and is <strong>never saved or confirmed</strong> until you review and save your answer.
              </div>

              {!speechSupported && (
                <div
                  data-testid="missing-details-speech-unsupported"
                  className="rounded-xl bg-lilac-tint/45 border border-lilac-ring/50 px-3 py-2 text-[11px] text-violet-label"
                >
                  Browser speech recognition is unavailable in this browser. Type your answers manually in the fields below.
                </div>
              )}

              <ul className="space-y-3">
                {effectiveTracked.map((item) => {
                  const isCompleted = isCaseFieldFilled(
                    activeDetails,
                    selectedCase.platform,
                    item.field,
                    selectedCase.field_provenance
                  );
                  const savedValue = formatFieldValueForInput(
                    activeDetails,
                    selectedCase.platform,
                    item.field
                  );
                  const currentInputValue =
                    draftValues[item.field] !== undefined ? draftValues[item.field] : savedValue;
                  const inputKind = getMissingFieldInputKind(item.field);
                  const isListeningThis = listeningField === item.field;
                  const isSavingThis = Boolean(savingFields[item.field]);
                  const pendingReview = Boolean(dictatedPendingReview[item.field]);
                  const errMsg = fieldErrors[item.field];
                  const noticeMsg = fieldNotices[item.field];
                  const recorderHoldingMic =
                    activeMicOwner === "case_recorder" ||
                    activeMicOwner === "clarification_recorder";
                  const isDirty = currentInputValue.trim() !== savedValue.trim();

                  return (
                    <li
                      key={item.field}
                      data-testid={`missing-detail-card-${item.field}`}
                      className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                        isCompleted
                          ? "border-success-mint bg-success-fill/35"
                          : "border-warning-ink/30 bg-warning-fill/20"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <span
                            className={`mt-0.5 shrink-0 ${
                              isCompleted ? "text-success-ink" : "text-warning-ink"
                            }`}
                          >
                            {isCompleted ? (
                              <CheckCircleIcon className="w-4 h-4" />
                            ) : (
                              <AlertIcon className="w-4 h-4" />
                            )}
                          </span>
                          <span className="font-semibold text-sm text-ink leading-snug">
                            {formatMissingFieldQuestion(item)}
                          </span>
                        </div>

                        <StatusPill
                          tone={isCompleted ? "success" : "warning"}
                          testId={`missing-detail-status-${item.field}`}
                        >
                          {isCompleted ? "Completed" : "Missing / Unknown"}
                        </StatusPill>
                      </div>

                      {isCompleted && savedValue && (
                        <div className="text-[11px] text-success-ink font-medium pl-6">
                          Saved answer: <span className="font-bold">{savedValue}</span>
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        {inputKind === "platform" ? (
                          <select
                            aria-label={formatMissingFieldQuestion(item)}
                            value={currentInputValue}
                            disabled={!isDraft || isSavingThis}
                            onChange={(e) => {
                              setDraftValues((prev) => ({
                                ...prev,
                                [item.field]: e.target.value,
                              }));
                              setDictatedPendingReview((prev) => ({
                                ...prev,
                                [item.field]: false,
                              }));
                            }}
                            className="flex-1 min-h-[42px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25 disabled:bg-surface-low"
                          >
                            <option value="">Select platform...</option>
                            <option value="swiggy">Swiggy</option>
                            <option value="zomato">Zomato</option>
                            <option value="rapido">Rapido</option>
                            <option value="uber">Uber</option>
                            <option value="other">Other</option>
                          </select>
                        ) : inputKind === "textarea" ? (
                          <textarea
                            rows={2}
                            aria-label={formatMissingFieldQuestion(item)}
                            placeholder="Type your answer or tap the microphone to speak..."
                            value={currentInputValue}
                            disabled={!isDraft || isSavingThis}
                            onChange={(e) => {
                              setDraftValues((prev) => ({
                                ...prev,
                                [item.field]: e.target.value,
                              }));
                              setDictatedPendingReview((prev) => ({
                                ...prev,
                                [item.field]: false,
                              }));
                            }}
                            className="flex-1 rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25 disabled:bg-surface-low"
                          />
                        ) : (
                          <input
                            type={inputKind === "number" ? "number" : "text"}
                            min={inputKind === "number" ? "0" : undefined}
                            step={inputKind === "number" ? "any" : undefined}
                            aria-label={formatMissingFieldQuestion(item)}
                            placeholder={
                              item.field === "affected_order_or_trip_ids"
                                ? "e.g. ORD-101, ORD-102 (or tap mic)"
                                : "Type your answer or tap the microphone to speak..."
                            }
                            value={currentInputValue}
                            disabled={!isDraft || isSavingThis}
                            onChange={(e) => {
                              setDraftValues((prev) => ({
                                ...prev,
                                [item.field]: e.target.value,
                              }));
                              setDictatedPendingReview((prev) => ({
                                ...prev,
                                [item.field]: false,
                              }));
                            }}
                            className="flex-1 min-h-[42px] rounded-2xl border border-surface-dim bg-surface px-3 py-2 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25 disabled:bg-surface-low"
                          />
                        )}

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            data-testid={`dictate-btn-${item.field}`}
                            disabled={!speechSupported || !isDraft || isSavingThis || recorderHoldingMic}
                            onClick={() => void handleToggleDictation(item.field)}
                            aria-label={
                              isListeningThis
                                ? `Stop speaking answer for ${formatMissingFieldQuestion(item)}`
                                : `Speak answer for ${formatMissingFieldQuestion(item)}`
                            }
                            className={`min-h-[42px] min-w-[44px] rounded-full px-3.5 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                              isListeningThis
                                ? "bg-warning-ink text-white animate-pulse"
                                : "bg-lilac-tint hover:bg-lilac-fixed text-violet-label disabled:bg-surface-container disabled:text-ink-muted"
                            }`}
                          >
                            {isListeningThis ? (
                              <>
                                <StopCircleIcon className="w-4 h-4" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <MicIcon className="w-4 h-4" />
                                <span>Speak</span>
                              </>
                            )}
                          </button>

                          {onSaveMissingDetail && isDraft && (
                            <button
                              type="button"
                              data-testid={`save-missing-btn-${item.field}`}
                              disabled={
                                isSavingThis ||
                                (!currentInputValue.trim() && !isCompleted && !isDirty)
                              }
                              onClick={() => void handleSaveField(item.field)}
                              className="min-h-[42px] rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim px-4 py-2 text-xs font-semibold text-white whitespace-nowrap"
                            >
                              {isSavingThis
                                ? "Saving..."
                                : pendingReview
                                ? "Confirm & Save Answer"
                                : isCompleted
                                ? "Update Answer"
                                : "Save Answer"}
                            </button>
                          )}
                        </div>
                      </div>

                      {pendingReview && !errMsg && (
                        <div
                          data-testid={`dictation-review-warning-${item.field}`}
                          className="rounded-xl border border-lilac-ring/70 bg-lilac-tint/55 px-3 py-1.5 text-[11px] font-medium text-violet-label"
                        >
                          {noticeMsg ||
                            "Voice answer added (not confirmed or saved yet). Check the wording above and click Confirm & Save Answer."}
                        </div>
                      )}

                      {!pendingReview && noticeMsg && !errMsg && (
                        <div className="rounded-xl border border-lilac-ring/50 bg-lilac-tint/35 px-3 py-1.5 text-[11px] text-ink">
                          {noticeMsg}
                        </div>
                      )}

                      {errMsg && (
                        <div
                          role="alert"
                          data-testid={`dictation-error-${item.field}`}
                          className="rounded-xl border border-warning-ink/30 bg-warning-fill px-3 py-1.5 text-[11px] text-warning-ink"
                        >
                          {errMsg}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {followupQuestions.length > 0 && (
            <div className="rounded-2xl border border-surface-dim/60 bg-surface-low p-3.5">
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
