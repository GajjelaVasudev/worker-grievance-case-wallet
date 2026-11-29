import { ChangeEvent, forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  ApiError,
  CapabilitiesResponse,
  ClarificationPlan,
  ConflictSuggestion,
  fetchClarificationPlan,
  getVoiceRecordingAudioUrl,
  GrievanceCase,
  PlatformName,
  submitClarificationAnswer,
  transcribeVoiceRecording,
  updateVoiceTranscript,
  uploadVoiceRecording,
  VoiceRecording,
} from "../api/client";
import {
  addSkippedField,
  formatAnswerSourceLabel,
  hasUnsavedClarificationWork,
  necessityBadgeLabel,
  pickActiveClarificationQuestion,
  popLastAnsweredField,
  pushAnsweredField,
  removeSkippedField,
} from "../voice/clarificationHelpers";
import {
  DEFAULT_MAX_DURATION_SECONDS,
  DEFAULT_MAX_UPLOAD_MB,
  extensionForMimeType,
  formatDuration,
  formatFileSize,
  isBrowserRecordingSupported,
  pickSupportedAudioMimeType,
  validateAudioBeforeUpload,
} from "../voice/recordingHelpers";
import type { MicCoordinator, MicOwner } from "../voice/micCoordinator";
import { formatVoiceErrorMessage } from "../voice/voiceErrors";

export interface ClarificationPanelHandle {
  startAnswerRecording: () => Promise<boolean>;
  skipCurrentQuestion: (isUnknownAlias?: boolean) => void;
  changePreviousAnswer: () => void;
  finishAnswering: () => void;
  dismissUnsavedPrompt: () => boolean;
  getUnsavedReason: () => string | null;
  getRecordingEligibility: () => {
    open: boolean;
    hasQuestion: boolean;
    questionLabel: string | null;
    isConflict: boolean;
    busy: boolean;
  };
}

interface PendingAnswerClip {
  blob: Blob;
  url: string;
  filename: string;
  durationSec: number | null;
}

interface PendingDiscardConfirm {
  action: "skip" | "change_previous" | "finish" | "revisit" | "previous_nav";
  targetField?: string;
  isUnknownAlias?: boolean;
  reason: string;
}

interface ClarificationPanelProps {
  capabilities: CapabilitiesResponse | null;
  selectedCase: GrievanceCase;
  micCoordinator?: MicCoordinator;
  activeMicOwner?: MicOwner;
  repeatQuestionTrigger?: number;
  onCaseUpdated: (updated: GrievanceCase) => void;
  onProceedToReview?: () => void;
}

const PLATFORMS: Array<{ value: PlatformName; label: string }> = [
  { value: "swiggy", label: "Swiggy" },
  { value: "zomato", label: "Zomato" },
  { value: "rapido", label: "Rapido" },
  { value: "uber", label: "Uber" },
  { value: "other", label: "Other" },
];

export const ClarificationPanel = forwardRef<ClarificationPanelHandle, ClarificationPanelProps>(
  function ClarificationPanel(
    {
      capabilities,
      selectedCase,
      micCoordinator,
      activeMicOwner = "none",
      repeatQuestionTrigger = 0,
      onCaseUpdated,
      onProceedToReview,
    },
    ref
  ) {
    const maxUploadMb = capabilities?.max_upload_mb ?? DEFAULT_MAX_UPLOAD_MB;
    const maxDurationSeconds = capabilities?.max_audio_duration_seconds ?? DEFAULT_MAX_DURATION_SECONDS;
    const asrConfigured = Boolean(capabilities?.asr.configured);
    const micSupported = isBrowserRecordingSupported();

    const [plan, setPlan] = useState<ClarificationPlan | null>(null);
    const [loadingPlan, setLoadingPlan] = useState(false);
    const [wizardOpen, setWizardOpen] = useState(true);
    const [skippedFields, setSkippedFields] = useState<string[]>([]);
    const [focusedField, setFocusedField] = useState<string | null>(null);
    const [historyFields, setHistoryFields] = useState<string[]>([]);
    // Previously answered fields tracked strictly separately from skipped fields.
    const [answeredFieldsHistory, setAnsweredFieldsHistory] = useState<string[]>([]);
    const [pendingDiscardConfirm, setPendingDiscardConfirm] = useState<PendingDiscardConfirm | null>(null);
    const [answerMode, setAnswerMode] = useState<"manual" | "voice">("manual");
    const [manualInput, setManualInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelStatus, setPanelStatus] = useState<string | null>(null);
  const [repeatedAnnouncement, setRepeatedAnnouncement] = useState<string | null>(null);
  const [speakRepeatedAloud, setSpeakRepeatedAloud] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<{
    conflict: ConflictSuggestion;
    retryPayload: Parameters<typeof submitClarificationAnswer>[1];
  } | null>(null);

  // Per-question Voice Answer state (reuses existing /voice + /transcribe + /transcript endpoints safely)
  const [recState, setRecState] = useState<"idle" | "recording" | "stopped">("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [stoppedAtLimit, setStoppedAtLimit] = useState(false);
  const [pendingClip, setPendingClip] = useState<PendingAnswerClip | null>(null);
  const [uploadingAnswer, setUploadingAnswer] = useState(false);
  const [uploadedAnswerRecId, setUploadedAnswerRecId] = useState<string | null>(null);
  const [sarvamConsent, setSarvamConsent] = useState(false);
  const [transcribingAnswer, setTranscribingAnswer] = useState(false);
  const [voiceEditDraft, setVoiceEditDraft] = useState("");
  const [savingVoiceTranscript, setSavingVoiceTranscript] = useState(false);
  const [voiceConfirmedNumericOrPlatform, setVoiceConfirmedNumericOrPlatform] = useState("");
  const [selectedTranscriptLayer, setSelectedTranscriptLayer] = useState<
    "worker_edited_transcript" | "raw_transcript"
  >("worker_edited_transcript");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const uploadedAnswerRec: VoiceRecording | null =
    uploadedAnswerRecId
      ? selectedCase.voice_recordings.find((r) => r.id === uploadedAnswerRecId) ?? null
      : null;

  // Reset question/wizard local session state when switching cases
  useEffect(() => {
    setSkippedFields([]);
    setFocusedField(null);
    setHistoryFields([]);
    setAnsweredFieldsHistory([]);
    setPendingDiscardConfirm(null);
    setPendingConflict(null);
    setPanelError(null);
    setPanelStatus(null);
    setWizardOpen(selectedCase.status === "draft");
    resetVoiceAnswerState();
  }, [selectedCase.id]);

  // Fetch dynamic clarification plan whenever case updates or skipped list changes
  useEffect(() => {
    let active = true;
    setLoadingPlan(true);
    fetchClarificationPlan(selectedCase.id, skippedFields)
      .then((nextPlan) => {
        if (active) setPlan(nextPlan);
      })
      .catch((err: unknown) => {
        if (active) setPanelError(err instanceof Error ? err.message : "Failed to load clarification questions.");
      })
      .finally(() => {
        if (active) setLoadingPlan(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCase.id, selectedCase.updated_at, skippedFields.join(",")]);

  useEffect(() => {
    const url = pendingClip?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [pendingClip?.url]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      micCoordinator?.release("clarification_recorder");
    };
  }, [micCoordinator]);

  const activeQuestion = pickActiveClarificationQuestion(plan, focusedField);

  // Visual & ARIA live announcement for "Repeat the question" (optional TTS never touches mic ownership)
  useEffect(() => {
    if (!repeatQuestionTrigger || repeatQuestionTrigger <= 0) return;
    if (selectedCase.status === "draft" && activeQuestion) {
      setWizardOpen(true);
      setRepeatedAnnouncement(`Current question (${activeQuestion.label}): ${activeQuestion.prompt}`);
      if (
        speakRepeatedAloud &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window &&
        typeof SpeechSynthesisUtterance !== "undefined"
      ) {
        try {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(new SpeechSynthesisUtterance(activeQuestion.prompt));
        } catch {
          // visual/ARIA announcement remains primary
        }
      }
    } else {
      setRepeatedAnnouncement("No active clarification question to repeat.");
    }
  }, [repeatQuestionTrigger]);

  // Sync manual input default when active question changes
  useEffect(() => {
    setManualInput("");
    setPendingConflict(null);
    setVoiceConfirmedNumericOrPlatform("");
    if (activeQuestion?.question_type === "conflict") {
      setAnswerMode("manual");
    }
  }, [activeQuestion?.field]);

  function resetVoiceAnswerState() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    micCoordinator?.release("clarification_recorder");
    setRecState("idle");
    setElapsedSec(0);
    setStoppedAtLimit(false);
    setPendingClip(null);
    setUploadedAnswerRecId(null);
    setSarvamConsent(false);
    setVoiceEditDraft("");
    setVoiceConfirmedNumericOrPlatform("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function startVoiceAnswerRecording(): Promise<boolean> {
    setPanelError(null);
    setPanelStatus(null);
    setStoppedAtLimit(false);

    if (recState === "recording" || uploadingAnswer) {
      setPanelError("A clarification voice answer is already recording or uploading.");
      return false;
    }

    if (!micSupported) {
      setPanelError("Browser microphone recording is unsupported here. Attach an audio file or type a manual answer.");
      return false;
    }

    if (micCoordinator) {
      const lock = await micCoordinator.acquireForRecorder("clarification_recorder");
      if (!lock.ok) {
        setPanelError(lock.reason);
        return false;
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const picked = pickSupportedAudioMimeType((m) => MediaRecorder.isTypeSupported(m));
      const recorder = picked.mimeType
        ? new MediaRecorder(stream, { mimeType: picked.mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setPendingClip(null);
      setUploadedAnswerRecId(null);
      setSarvamConsent(false);
      setVoiceEditDraft("");

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const measuredSec = Math.max(0.1, (Date.now() - startedAtRef.current) / 1000);
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        micCoordinator?.release("clarification_recorder");

        const resolvedMime =
          recorder.mimeType || picked.mimeType || chunksRef.current[0]?.type || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        const ext = extensionForMimeType(resolvedMime);
        const filename = `clarification-answer-${Date.now()}${ext}`;
        const err = validateAudioBeforeUpload({
          sizeBytes: blob.size,
          durationSec: measuredSec,
          maxUploadMb,
          maxDurationSeconds,
          mimeType: resolvedMime,
        });
        const url = URL.createObjectURL(blob);
        setPendingClip({ blob, url, filename, durationSec: Number(measuredSec.toFixed(1)) });
        setRecState("stopped");
        if (err) {
          setPanelError(err);
        } else {
          setPanelStatus("Voice answer recorded. Review playback and upload before transcribing.");
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecState("recording");

      const threshold = Math.max(1, maxDurationSeconds - 0.25);
      timerRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - startedAtRef.current) / 1000;
        setElapsedSec(Math.min(maxDurationSeconds, elapsed));
        if (elapsed >= threshold && recorder.state === "recording") {
          setStoppedAtLimit(true);
          recorder.stop();
        }
      }, 200);
      return true;
    } catch (err: unknown) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      micCoordinator?.release("clarification_recorder");
      setRecState("idle");
      setPanelError(formatVoiceErrorMessage(err, "mic"));
      return false;
    }
  }

  function stopVoiceAnswerRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }

  function handleSelectAnswerAudioFile(e: ChangeEvent<HTMLInputElement>) {
    setPanelError(null);
    setPanelStatus(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateAudioBeforeUpload({
      sizeBytes: file.size,
      durationSec: null,
      maxUploadMb,
      maxDurationSeconds,
      mimeType: file.type,
    });
    if (err) {
      setPanelError(err);
      e.target.value = "";
      return;
    }
    const url = URL.createObjectURL(file);
    setPendingClip({ blob: file, url, filename: file.name || "answer.webm", durationSec: null });
    setUploadedAnswerRecId(null);
    setSarvamConsent(false);
    setVoiceEditDraft("");
    setRecState("stopped");
  }

  async function handleUploadVoiceAnswer() {
    if (!pendingClip || uploadingAnswer) return;
    setPanelError(null);
    setPanelStatus(null);
    setUploadingAnswer(true);
    try {
      const res = await uploadVoiceRecording(selectedCase.id, pendingClip.blob, pendingClip.filename);
      onCaseUpdated(res.case);
      setUploadedAnswerRecId(res.recording.id);
      setPendingClip(null);
      setRecState("idle");
      setElapsedSec(0);
      setPanelStatus(
        `Uploaded voice answer Recording #${res.recording.recording_order}. Grant Sarvam consent to transcribe, or type a manual transcript below.`
      );
    } catch (err: unknown) {
      setPanelError(formatVoiceErrorMessage(err, "upload"));
    } finally {
      setUploadingAnswer(false);
    }
  }

  async function handleTranscribeVoiceAnswer() {
    if (!uploadedAnswerRec || transcribingAnswer) return;
    if (!sarvamConsent) {
      setPanelError("Explicit consent is required before sending your voice answer to Sarvam.");
      return;
    }
    setPanelError(null);
    setPanelStatus(null);
    setTranscribingAnswer(true);
    try {
      const res = await transcribeVoiceRecording(selectedCase.id, uploadedAnswerRec.id, {
        consent_granted: true,
        language_code: null,
      });
      onCaseUpdated(res.case);
      if (res.recording.transcription_status === "key_not_set") {
        setPanelError(res.recording.error_message || "Sarvam API key is not set. Enter transcript manually below.");
      } else if (res.recording.raw_transcript) {
        setVoiceEditDraft(res.recording.raw_transcript);
        setSelectedTranscriptLayer("raw_transcript");
        setPanelStatus("Voice answer transcribed. Review or edit below, then apply it to the question.");
      }
    } catch (err: unknown) {
      setPanelError(formatVoiceErrorMessage(err, "transcribe"));
    } finally {
      setTranscribingAnswer(false);
    }
  }

  async function handleSaveVoiceAnswerTranscript() {
    if (!uploadedAnswerRec || savingVoiceTranscript || !voiceEditDraft.trim()) return;
    setPanelError(null);
    setPanelStatus(null);
    setSavingVoiceTranscript(true);
    try {
      const res = await updateVoiceTranscript(selectedCase.id, uploadedAnswerRec.id, voiceEditDraft.trim());
      onCaseUpdated(res.case);
      setSelectedTranscriptLayer("worker_edited_transcript");
      setPanelStatus(
        res.recording.raw_transcript
          ? "Saved worker-edited transcript separately (original Sarvam transcript preserved)."
          : "Saved manual transcript for this voice answer."
      );
    } catch (err: unknown) {
      setPanelError(formatVoiceErrorMessage(err, "transcript"));
    } finally {
      setSavingVoiceTranscript(false);
    }
  }

  async function executeAnswerSubmission(
    payload: Parameters<typeof submitClarificationAnswer>[1]
  ) {
    setPanelError(null);
    setPanelStatus(null);
    setSubmitting(true);
    try {
      const res = await submitClarificationAnswer(selectedCase.id, payload);
      if (res.status === "conflict_detected" && res.conflict) {
        setPendingConflict({
          conflict: res.conflict,
          retryPayload: { ...payload, resolve_conflict: true },
        });
        setPanelStatus("Existing supported value found — choose whether to keep it or replace it.");
        return;
      }

      onCaseUpdated(res.case);
      setPlan(res.clarification);
      setPendingConflict(null);
      setPendingDiscardConfirm(null);
      setHistoryFields((prev) => (prev.includes(payload.field_name) ? prev : [...prev, payload.field_name]));
      setAnsweredFieldsHistory((prev) => pushAnsweredField(prev, payload.field_name));
      setSkippedFields((prev) => removeSkippedField(prev, payload.field_name));
      setFocusedField(null);
      setManualInput("");
      resetVoiceAnswerState();
      setPanelStatus(`Saved answer for '${payload.field_name}' with provenance.`);
    } catch (err: unknown) {
      setPanelError(err instanceof Error ? err.message : "Failed to save clarification answer.");
    } finally {
      setSubmitting(false);
    }
  }

  function currentUnsavedCheck() {
    const savedTranscript =
      uploadedAnswerRec?.worker_edited_transcript ?? uploadedAnswerRec?.raw_transcript ?? "";
    return hasUnsavedClarificationWork({
      manualInput,
      recState,
      hasPendingClip: pendingClip !== null,
      hasUploadedUnappliedRecording: uploadedAnswerRec !== null,
      voiceEditDraft,
      savedVoiceTranscript: savedTranscript,
      hasPendingConflict: pendingConflict !== null,
    });
  }

  function executeSkipNow(isUnknownAlias = false) {
    if (!activeQuestion) return;
    setPanelError(null);
    setPendingConflict(null);
    setPendingDiscardConfirm(null);
    setHistoryFields((prev) => (prev.includes(activeQuestion.field) ? prev : [...prev, activeQuestion.field]));
    setSkippedFields((prev) => addSkippedField(prev, activeQuestion.field));
    setFocusedField(null);
    setManualInput("");
    resetVoiceAnswerState();
    setPanelStatus(
      isUnknownAlias
        ? `Marked '${activeQuestion.label}' as skipped for now. You can answer it later if needed.`
        : `Skipped '${activeQuestion.label}'. You can answer it later or proceed to confirmation.`
    );
  }

  function executePreviousNavNow() {
    if (historyFields.length === 0) return;
    const prevField = historyFields[historyFields.length - 1];
    setHistoryFields((prev) => prev.slice(0, -1));
    setSkippedFields((prev) => removeSkippedField(prev, prevField));
    setFocusedField(prevField);
    setWizardOpen(true);
    setPanelError(null);
    setPendingConflict(null);
    setPendingDiscardConfirm(null);
    setManualInput("");
    resetVoiceAnswerState();
  }

  function executeChangePreviousAnswerNow() {
    const popped = popLastAnsweredField(answeredFieldsHistory, plan?.completed_fields ?? []);
    if (!popped.targetField) {
      setPanelStatus("No previously answered question yet to change.");
      return;
    }
    setAnsweredFieldsHistory(popped.nextHistory);
    setSkippedFields((prev) => removeSkippedField(prev, popped.targetField!));
    setFocusedField(popped.targetField);
    setWizardOpen(true);
    setPanelError(null);
    setPendingConflict(null);
    setPendingDiscardConfirm(null);
    setManualInput("");
    resetVoiceAnswerState();
    setPanelStatus(`Opened previously answered field '${popped.targetField}' for review or editing.`);
  }

  function executeFinishAnsweringNow() {
    setPendingDiscardConfirm(null);
    setPendingConflict(null);
    setManualInput("");
    resetVoiceAnswerState();
    setWizardOpen(false);
    setPanelStatus("Clarification paused cleanly. Review your summary below before confirming.");
  }

  function executeRevisitFieldNow(field: string) {
    setPendingDiscardConfirm(null);
    setSkippedFields((prev) => removeSkippedField(prev, field));
    setFocusedField(field);
    setWizardOpen(true);
    setPanelError(null);
    setPendingConflict(null);
    setManualInput("");
    resetVoiceAnswerState();
  }

  function handleSkipCurrentQuestion(isUnknownAlias = false) {
    if (!activeQuestion) {
      setPanelStatus("No active clarification question to skip.");
      return;
    }
    const unsaved = currentUnsavedCheck();
    if (unsaved.hasUnsaved) {
      setPendingDiscardConfirm({
        action: "skip",
        isUnknownAlias,
        reason: unsaved.reason ?? "You have unsaved input on this question.",
      });
      return;
    }
    executeSkipNow(isUnknownAlias);
  }

  function handleReviewPreviousQuestion() {
    if (historyFields.length === 0) return;
    const unsaved = currentUnsavedCheck();
    if (unsaved.hasUnsaved) {
      setPendingDiscardConfirm({
        action: "previous_nav",
        reason: unsaved.reason ?? "You have unsaved input on this question.",
      });
      return;
    }
    executePreviousNavNow();
  }

  function handleChangePreviousAnswer() {
    const unsaved = currentUnsavedCheck();
    if (unsaved.hasUnsaved) {
      setPendingDiscardConfirm({
        action: "change_previous",
        reason: unsaved.reason ?? "You have unsaved input on this question.",
      });
      return;
    }
    executeChangePreviousAnswerNow();
  }

  function handleFinishAnswering() {
    const unsaved = currentUnsavedCheck();
    if (unsaved.hasUnsaved) {
      setPendingDiscardConfirm({
        action: "finish",
        reason: unsaved.reason ?? "You have unsaved input on this question.",
      });
      return;
    }
    executeFinishAnsweringNow();
  }

  function handleRevisitField(field: string) {
    const unsaved = currentUnsavedCheck();
    if (unsaved.hasUnsaved) {
      setPendingDiscardConfirm({
        action: "revisit",
        targetField: field,
        reason: unsaved.reason ?? "You have unsaved input on this question.",
      });
      return;
    }
    executeRevisitFieldNow(field);
  }

  function handleConfirmDiscardAndProceed() {
    if (!pendingDiscardConfirm) return;
    const pending = pendingDiscardConfirm;
    if (pending.action === "skip") executeSkipNow(Boolean(pending.isUnknownAlias));
    else if (pending.action === "previous_nav") executePreviousNavNow();
    else if (pending.action === "change_previous") executeChangePreviousAnswerNow();
    else if (pending.action === "finish") executeFinishAnsweringNow();
    else if (pending.action === "revisit" && pending.targetField) executeRevisitFieldNow(pending.targetField);
  }

  useImperativeHandle(ref, () => ({
    startAnswerRecording: async () => {
      if (selectedCase.status !== "draft" || !wizardOpen || !activeQuestion) {
        setPanelError("Open an active clarification question first before recording a clarification answer.");
        return false;
      }
      if (activeQuestion.question_type === "conflict") {
        setPanelError("Resolve the conflict below by clicking one of the option buttons.");
        return false;
      }
      setAnswerMode("voice");
      return startVoiceAnswerRecording();
    },
    skipCurrentQuestion: (isUnknownAlias = false) => handleSkipCurrentQuestion(isUnknownAlias),
    changePreviousAnswer: () => handleChangePreviousAnswer(),
    finishAnswering: () => handleFinishAnswering(),
    dismissUnsavedPrompt: () => {
      if (!pendingDiscardConfirm) return false;
      setPendingDiscardConfirm(null);
      return true;
    },
    getUnsavedReason: () => currentUnsavedCheck().reason,
    getRecordingEligibility: () => ({
      open: wizardOpen && selectedCase.status === "draft",
      hasQuestion: Boolean(activeQuestion),
      questionLabel: activeQuestion?.label ?? null,
      isConflict: activeQuestion?.question_type === "conflict",
      busy: recState === "recording" || uploadingAnswer,
    }),
  }));

  if (plan && !plan.supported) {
    return (
      <section className="rounded border border-slate-300 bg-white p-4 text-xs text-slate-700">
        <strong>Guided Clarification:</strong> {plan.message}
      </section>
    );
  }

  const totalRemaining = plan?.questions.length ?? 0;
  const completedCount = plan?.completed_fields.length ?? 0;
  const skippedCount = plan?.skipped_questions.length ?? 0;
  const optionalCount = plan?.optional_remaining.length ?? 0;
  const isDraft = selectedCase.status === "draft";

  return (
    <section
      id="clarification-section"
      tabIndex={-1}
      aria-label="Conversational Clarification Engine"
      data-testid="clarification-panel"
      className="rounded border border-indigo-300 bg-white p-4 space-y-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Guided Clarification Assistant ({selectedCase.case_code})
          </h3>
          <p className="text-xs text-slate-600">
            Completed: {completedCount} &middot; Remaining: {totalRemaining} ({optionalCount} optional) &middot; Skipped: {skippedCount}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {wizardOpen ? (
            <button
              type="button"
              onClick={handleFinishAnswering}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
            >
              Stop Clarification &amp; Review Case
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFocusedField(null);
                setWizardOpen(true);
              }}
              className="rounded bg-indigo-700 px-2.5 py-1 text-xs font-medium text-white"
            >
              {totalRemaining > 0 ? "Resume Clarification" : "Review Clarification Summary"}
            </button>
          )}
        </div>
      </div>

      {pendingDiscardConfirm && (
        <div
          role="alertdialog"
          aria-label="Unsaved Clarification Input Protection"
          data-testid="clarification-unsaved-warning"
          className="rounded border-2 border-amber-400 bg-amber-50 p-3 space-y-2 text-xs text-amber-950"
        >
          <div className="font-semibold">Unsaved clarification work on this question</div>
          <p>{pendingDiscardConfirm.reason}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPendingDiscardConfirm(null)}
              className="rounded bg-stone-900 px-3 py-1 font-medium text-white"
            >
              Keep Editing
            </button>
            <button
              type="button"
              onClick={handleConfirmDiscardAndProceed}
              className="rounded border border-amber-600 bg-white px-3 py-1 font-medium text-amber-950"
            >
              Discard Unsaved Answer &amp; Continue
            </button>
          </div>
        </div>
      )}

      {panelError && (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-xs text-red-900">
          {panelError}
        </div>
      )}

      {panelStatus && (
        <div role="status" className="rounded border border-emerald-300 bg-emerald-50 p-2 text-xs text-emerald-900">
          {panelStatus}
        </div>
      )}

      {repeatedAnnouncement && (
        <div
          role="status"
          aria-live="polite"
          data-testid="repeated-question-announcement"
          className="rounded border border-indigo-300 bg-indigo-50 p-2 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            <strong>Question Repeated:</strong> {repeatedAnnouncement}
          </span>
          <label className="inline-flex items-center gap-1 text-[11px] text-indigo-900 cursor-pointer">
            <input
              type="checkbox"
              checked={speakRepeatedAloud}
              onChange={(e) => setSpeakRepeatedAloud(e.target.checked)}
            />
            <span>Speak aloud (optional browser TTS)</span>
          </label>
        </div>
      )}

      {loadingPlan && !plan && (
        <div className="text-xs text-slate-600">Checking missing details and clarification questions...</div>
      )}

      {/* One-Question-at-a-Time Conversational Card */}
      {wizardOpen && activeQuestion && isDraft && (
        <div
          data-testid={`clarification-question-${activeQuestion.field}`}
          className="rounded border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                necessityBadgeLabel(activeQuestion.necessity).tone
              }`}
            >
              {necessityBadgeLabel(activeQuestion.necessity).text}
            </span>
            <span className="text-[11px] text-slate-600">
              Field: <code>{activeQuestion.field}</code>
            </span>
          </div>

          <div className="text-sm font-semibold text-slate-900">{activeQuestion.prompt}</div>

          {activeQuestion.reason && (
            <div className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
              {activeQuestion.reason}
            </div>
          )}

          {activeQuestion.question_type === "conflict" && activeQuestion.conflict ? (
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="rounded border border-slate-200 bg-white p-2">
                  <div className="font-semibold">
                    Current Value: <code>{String(activeQuestion.conflict.existing_value)}</code>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {formatAnswerSourceLabel(activeQuestion.conflict.existing_provenance)}
                  </div>
                </div>
                <div className="rounded border border-orange-200 bg-orange-50 p-2">
                  <div className="font-semibold">
                    Conflicting Value: <code>{String(activeQuestion.conflict.proposed_value)}</code>
                  </div>
                  <div className="text-[11px] text-orange-900">
                    {formatAnswerSourceLabel(activeQuestion.conflict.proposed_provenance)}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    executeAnswerSubmission({
                      field_name: activeQuestion.field,
                      answer_mode: activeQuestion.conflict?.proposed_provenance?.voice_recording_id
                        ? "voice"
                        : "manual",
                      manual_value: activeQuestion.conflict?.proposed_value as string | number,
                      voice_recording_id:
                        activeQuestion.conflict?.proposed_provenance?.voice_recording_id ?? null,
                      transcript_layer:
                        activeQuestion.conflict?.proposed_provenance?.transcript_layer ??
                        "worker_edited_transcript",
                      source_quote: activeQuestion.conflict?.proposed_provenance?.source_quote ?? null,
                      resolve_conflict: true,
                    })
                  }
                  className="rounded bg-orange-700 px-3 py-1.5 text-xs font-medium text-white"
                >
                  Use Conflicting Value ({String(activeQuestion.conflict.proposed_value)})
                </button>
                <button
                  type="button"
                  onClick={() => handleSkipCurrentQuestion(false)}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                >
                  Keep Current &amp; Next
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setAnswerMode("manual")}
                  className={`rounded px-2.5 py-1 font-medium border ${
                    answerMode === "manual"
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-800 border-slate-300"
                  }`}
                >
                  Type Answer (Manual)
                </button>
                <button
                  type="button"
                  onClick={() => setAnswerMode("voice")}
                  className={`rounded px-2.5 py-1 font-medium border ${
                    answerMode === "voice"
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-800 border-slate-300"
                  }`}
                >
                  Answer by Voice
                </button>
              </div>

              {answerMode === "manual" ? (
                <div className="space-y-2 text-xs">
                  {activeQuestion.input_type === "platform" ? (
                    <div className="flex flex-wrap gap-2">
                      {PLATFORMS.map((p) => (
                        <button
                          key={p.value}
                          type="button"
                          disabled={submitting}
                          onClick={() =>
                            executeAnswerSubmission({
                              field_name: activeQuestion.field,
                              answer_mode: "manual",
                              manual_value: p.value,
                            })
                          }
                          className="rounded border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 font-medium text-slate-900"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  ) : activeQuestion.input_type === "textarea" ? (
                    <textarea
                      rows={2}
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      placeholder="Type your answer..."
                      className="w-full rounded border border-slate-300 bg-white p-2 text-sm"
                    />
                  ) : (
                    <input
                      type={activeQuestion.input_type === "number" ? "number" : "text"}
                      min={activeQuestion.input_type === "number" ? "0" : undefined}
                      step={activeQuestion.input_type === "number" ? "any" : undefined}
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      placeholder={
                        activeQuestion.input_type === "number"
                          ? "Enter amount in INR"
                          : "Type your answer..."
                      }
                      className="w-full rounded border border-slate-300 bg-white p-2 text-sm"
                    />
                  )}

                  {activeQuestion.input_type !== "platform" && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-600">
                        Labelled as worker-provided information (not AI-generated).
                      </span>
                      <button
                        type="button"
                        disabled={submitting || !manualInput.trim()}
                        onClick={() =>
                          executeAnswerSubmission({
                            field_name: activeQuestion.field,
                            answer_mode: "manual",
                            manual_value: manualInput.trim(),
                          })
                        }
                        className="rounded bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 px-3 py-1.5 font-medium text-white"
                      >
                        {submitting ? "Saving..." : "Save Answer & Next"}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                /* Voice Answer Sub-Flow reusing /voice, /transcribe, /transcript safely */
                <div className="rounded border border-slate-200 bg-white p-3 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {recState !== "recording" ? (
                        <button
                          type="button"
                          onClick={startVoiceAnswerRecording}
                          disabled={!micSupported || uploadingAnswer || activeMicOwner === "case_recorder"}
                          className="rounded bg-rose-700 hover:bg-rose-800 disabled:bg-slate-300 px-3 py-1.5 font-medium text-white"
                        >
                          {activeMicOwner === "case_recorder"
                            ? "Mic Busy (Main Recorder)"
                            : "Record Voice Answer"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={stopVoiceAnswerRecording}
                          className="rounded bg-slate-900 px-3 py-1.5 font-medium text-white"
                        >
                          Stop Answer ({formatDuration(elapsedSec)} / {formatDuration(maxDurationSeconds)})
                        </button>
                      )}
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*,.webm,.ogg,.wav,.mp3,.m4a,.flac,.aac"
                      onChange={handleSelectAnswerAudioFile}
                      disabled={recState === "recording" || uploadingAnswer}
                      className="text-[11px]"
                    />
                  </div>

                  {stoppedAtLimit && (
                    <div className="text-[11px] text-amber-800">
                      Stopped automatically at the {maxDurationSeconds}-second maximum limit.
                    </div>
                  )}

                  {pendingClip && (
                    <div className="rounded border border-blue-200 bg-blue-50 p-2 space-y-2">
                      <div className="font-medium text-blue-950">
                        Preview Voice Answer ({pendingClip.filename} &middot;{" "}
                        {formatFileSize(pendingClip.blob.size)})
                      </div>
                      <audio controls src={pendingClip.url} className="w-full" />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleUploadVoiceAnswer}
                          disabled={uploadingAnswer}
                          className="rounded bg-slate-900 px-2.5 py-1 text-white"
                        >
                          {uploadingAnswer ? "Uploading..." : "Upload Answer Recording"}
                        </button>
                        <button
                          type="button"
                          onClick={resetVoiceAnswerState}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1"
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                  )}

                  {uploadedAnswerRec && (
                    <div className="rounded border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                      <div className="font-medium">
                        Uploaded Answer Recording #{uploadedAnswerRec.recording_order}
                      </div>
                      <audio
                        controls
                        preload="metadata"
                        src={getVoiceRecordingAudioUrl(selectedCase.id, uploadedAnswerRec.id)}
                        className="w-full"
                      />

                      {uploadedAnswerRec.raw_transcript === null && (
                        <div className="space-y-1.5">
                          <label className="flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={sarvamConsent}
                              onChange={(e) => setSarvamConsent(e.target.checked)}
                              className="mt-0.5"
                            />
                            <span>
                              I consent to send this voice answer to Sarvam AI (
                              {capabilities?.asr.model ?? "saaras:v4"}) for transcription.
                            </span>
                          </label>
                          <button
                            type="button"
                            disabled={!sarvamConsent || transcribingAnswer || !asrConfigured}
                            onClick={handleTranscribeVoiceAnswer}
                            className="rounded bg-indigo-700 disabled:bg-slate-300 px-2.5 py-1 text-white"
                          >
                            {transcribingAnswer ? "Transcribing..." : "Transcribe Voice Answer"}
                          </button>
                          {!asrConfigured && (
                            <span className="block text-[11px] text-amber-800">
                              Sarvam API key not set — type your transcript below manually.
                            </span>
                          )}
                        </div>
                      )}

                      {uploadedAnswerRec.raw_transcript !== null && (
                        <div className="rounded border border-emerald-200 bg-emerald-50 p-2 text-[11px]">
                          <div className="font-semibold text-emerald-950">
                            Original Sarvam Transcript (Immutable):
                          </div>
                          <div>{uploadedAnswerRec.raw_transcript}</div>
                        </div>
                      )}

                      <div className="space-y-1">
                        <label className="block font-medium">
                          {uploadedAnswerRec.raw_transcript
                            ? "Worker-Edited Transcript (Separate Version):"
                            : "Manual Transcript for Voice Answer:"}
                        </label>
                        <textarea
                          rows={2}
                          value={voiceEditDraft}
                          onChange={(e) => setVoiceEditDraft(e.target.value)}
                          placeholder="Review or type transcript of your voice answer..."
                          className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={savingVoiceTranscript || !voiceEditDraft.trim()}
                          onClick={handleSaveVoiceAnswerTranscript}
                          className="rounded border border-slate-400 bg-white px-2.5 py-1 text-[11px]"
                        >
                          {savingVoiceTranscript ? "Saving..." : "Save Transcript Version"}
                        </button>
                      </div>

                      {(uploadedAnswerRec.raw_transcript || uploadedAnswerRec.worker_edited_transcript) && (
                        <div className="border-t pt-2 space-y-1.5">
                          <div className="flex flex-wrap gap-3 text-[11px]">
                            <label className="inline-flex items-center gap-1">
                              <input
                                type="radio"
                                name="voice-ans-layer"
                                checked={selectedTranscriptLayer === "worker_edited_transcript"}
                                disabled={!uploadedAnswerRec.worker_edited_transcript}
                                onChange={() => setSelectedTranscriptLayer("worker_edited_transcript")}
                              />
                              <span>Use worker-edited transcript</span>
                            </label>
                            <label className="inline-flex items-center gap-1">
                              <input
                                type="radio"
                                name="voice-ans-layer"
                                checked={selectedTranscriptLayer === "raw_transcript"}
                                disabled={!uploadedAnswerRec.raw_transcript}
                                onChange={() => setSelectedTranscriptLayer("raw_transcript")}
                              />
                              <span>Use original Sarvam transcript</span>
                            </label>
                          </div>

                          {(activeQuestion.input_type === "number" || activeQuestion.input_type === "platform") && (
                            <input
                              type={activeQuestion.input_type === "number" ? "number" : "text"}
                              value={voiceConfirmedNumericOrPlatform}
                              onChange={(e) => setVoiceConfirmedNumericOrPlatform(e.target.value)}
                              placeholder={
                                activeQuestion.input_type === "number"
                                  ? "Confirm number if multiple amounts were spoken (optional)"
                                  : "Confirm platform name if needed (optional)"
                              }
                              className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs"
                            />
                          )}

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                              const layerText =
                                selectedTranscriptLayer === "worker_edited_transcript"
                                  ? uploadedAnswerRec.worker_edited_transcript
                                  : uploadedAnswerRec.raw_transcript;
                              if (!layerText) {
                                setPanelError("Save or select a non-empty transcript version first.");
                                return;
                              }
                              executeAnswerSubmission({
                                field_name: activeQuestion.field,
                                answer_mode: "voice",
                                manual_value: voiceConfirmedNumericOrPlatform.trim() || null,
                                voice_recording_id: uploadedAnswerRec.id,
                                transcript_layer: selectedTranscriptLayer,
                                source_quote: layerText,
                              });
                            }}
                            className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white"
                          >
                            Apply Voice Answer to Question (No Gemini Call)
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {pendingConflict && (
                <div
                  data-testid="clarification-conflict-prompt"
                  className="rounded border border-orange-300 bg-orange-50 p-2.5 text-xs space-y-2"
                >
                  <div className="font-semibold text-orange-950">
                    Answer Conflicts with Existing Value for <code>{pendingConflict.conflict.field}</code>
                  </div>
                  <div className="text-orange-900">
                    Existing: <code>{String(pendingConflict.conflict.existing_value)}</code> (
                    {formatAnswerSourceLabel(pendingConflict.conflict.existing_provenance)}) vs New:{" "}
                    <code>{String(pendingConflict.conflict.proposed_value)}</code> (
                    {formatAnswerSourceLabel(pendingConflict.conflict.proposed_provenance)})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => executeAnswerSubmission(pendingConflict.retryPayload)}
                      className="rounded bg-orange-700 px-2.5 py-1 font-medium text-white"
                    >
                      Replace with New Answer
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingConflict(null);
                        setPanelStatus("Kept existing supported value without overwriting.");
                      }}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1"
                    >
                      Keep Existing Value
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-indigo-200 pt-2 text-xs">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={historyFields.length === 0 || submitting}
                onClick={handleReviewPreviousQuestion}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50"
              >
                Previous Question
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSkipCurrentQuestion(false)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1"
              >
                Skip Question
              </button>
            </div>
            <span className="text-[11px] text-slate-500">
              One question at a time &middot; Stop anytime to confirm with current details.
            </span>
          </div>
        </div>
      )}

      {/* Completion & Clarification Summary (always helpful when stopped, confirmed, or done) */}
      {plan && (!wizardOpen || !activeQuestion || !isDraft) && (
        <div
          data-testid="clarification-summary"
          className="rounded border border-slate-200 bg-slate-50 p-3 space-y-2.5 text-xs"
        >
          <div className="font-semibold text-slate-900">
            {totalRemaining === 0
              ? "Clarification Complete — Review Summary Before Confirmation"
              : "Clarification Paused / Summary"}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div className="rounded border border-emerald-200 bg-white p-2 space-y-1">
              <div className="font-semibold text-emerald-900">
                Complete Fields ({plan.completed_fields.length})
              </div>
              {plan.completed_fields.length === 0 ? (
                <div className="text-slate-500">None populated yet.</div>
              ) : (
                <ul className="space-y-1">
                  {plan.completed_fields.map((item) => (
                    <li key={item.field} className="border-b border-slate-100 pb-1 last:border-0">
                      <div className="flex justify-between gap-1">
                        <span className="font-medium">{item.label}:</span>
                        {isDraft && (
                          <button
                            type="button"
                            onClick={() => handleRevisitField(item.field)}
                            className="text-indigo-700 underline text-[11px]"
                          >
                            Review
                          </button>
                        )}
                      </div>
                      <div className="text-slate-900 break-words">{String(item.value)}</div>
                      <div className="text-[10px] text-slate-500">
                        {formatAnswerSourceLabel(item.provenance)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded border border-amber-200 bg-white p-2 space-y-1">
              <div className="font-semibold text-amber-900">
                Skipped Questions ({plan.skipped_questions.length})
              </div>
              {plan.skipped_questions.length === 0 ? (
                <div className="text-slate-500">No skipped questions.</div>
              ) : (
                <ul className="space-y-1">
                  {plan.skipped_questions.map((q) => (
                    <li key={q.field} className="flex justify-between items-center gap-2">
                      <span>{q.label}</span>
                      {isDraft && (
                        <button
                          type="button"
                          onClick={() => handleRevisitField(q.field)}
                          className="text-indigo-700 underline text-[11px]"
                        >
                          Answer Now
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded border border-slate-200 bg-white p-2 space-y-1">
              <div className="font-semibold text-slate-800">
                Remaining Unknown / Optional ({plan.questions.length})
              </div>
              {plan.questions.length === 0 ? (
                <div className="text-emerald-700">No remaining questions.</div>
              ) : (
                <ul className="space-y-1">
                  {plan.questions.map((q) => (
                    <li key={q.field} className="flex justify-between items-center gap-2">
                      <span>
                        {q.label}{" "}
                        <span className="text-[10px] text-slate-500">
                          ({q.optional ? "optional" : q.necessity})
                        </span>
                      </span>
                      {isDraft && (
                        <button
                          type="button"
                          onClick={() => handleRevisitField(q.field)}
                          className="text-indigo-700 underline text-[11px]"
                        >
                          Answer
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="text-[10px] text-slate-500 pt-1">
                Optional missing details never block worker confirmation below.
              </div>
            </div>
          </div>

          {plan.unresolved_conflicts.length > 0 && (
            <div className="rounded border border-orange-300 bg-orange-50 p-2 text-orange-950">
              <strong>Unresolved Conflicts ({plan.unresolved_conflicts.length}):</strong>{" "}
              {plan.unresolved_conflicts.map((c) => c.field).join(", ")} — review in the Conflict
              panel below before confirming.
            </div>
          )}

          {isDraft && onProceedToReview && (
            <div>
              <button
                type="button"
                onClick={onProceedToReview}
                className="rounded bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-medium text-white"
              >
                Review Final Summary &amp; Confirm Case Details
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
});
