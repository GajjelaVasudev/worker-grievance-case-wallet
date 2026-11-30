import { ChangeEvent, forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  ApiError,
  CapabilitiesResponse,
  deleteVoiceRecording,
  extractVoiceCaseDraft,
  getVoiceRecordingAudioUrl,
  GrievanceCase,
  transcribeVoiceRecording,
  updateVoiceTranscript,
  uploadVoiceRecording,
  VoiceRecording,
} from "../api/client";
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
import {
  createSingleFlightLock,
  shouldNavigateAfterExtraction,
} from "../voice/workflowNavigation";
import { LockIcon, MicIcon, StopCircleIcon, TrashIcon, UploadIcon } from "./ui/Icons";
import { LilacCard, NoticeBanner, StatusPill } from "./ui/LilacPrimitives";

export interface VoiceRecorderPanelHandle {
  startRecording: () => Promise<boolean>;
  isBusy: () => boolean;
  hasPendingUnsavedClip: () => boolean;
}

interface PendingClip {
  blob: Blob;
  url: string;
  filename: string;
  durationSec: number | null;
  source: "mic" | "file";
}

interface VoiceRecorderPanelProps {
  capabilities: CapabilitiesResponse | null;
  selectedCase: GrievanceCase | null;
  micCoordinator?: MicCoordinator;
  activeMicOwner?: MicOwner;
  topicPrompt?: string | null;
  autoStartRequestId?: number;
  onEnsureDraftCase: () => Promise<GrievanceCase>;
  onCaseUpdated: (updated: GrievanceCase) => void;
  onClearGlobalMessages?: () => void;
  onRequestDeleteRecording?: (rec: VoiceRecording) => void;
  onProceedToClarification?: () => void;
  onProceedToReview?: (updatedCase?: GrievanceCase) => void;
}

const LANGUAGE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Auto-detect (Recommended / Code-mix)" },
  { value: "en-IN", label: "English (India)" },
  { value: "hi-IN", label: "Hindi / Hinglish (hi-IN)" },
  { value: "ta-IN", label: "Tamil (ta-IN)" },
  { value: "te-IN", label: "Telugu (te-IN)" },
  { value: "kn-IN", label: "Kannada (kn-IN)" },
  { value: "ml-IN", label: "Malayalam (ml-IN)" },
  { value: "mr-IN", label: "Marathi (mr-IN)" },
  { value: "bn-IN", label: "Bengali (bn-IN)" },
  { value: "gu-IN", label: "Gujarati (gu-IN)" },
];

function originLabel(origin: string): string {
  switch (origin) {
    case "sarvam_asr":
      return "Sarvam AI Transcript";
    case "sarvam_asr_with_worker_edits":
      return "Sarvam AI + Worker Edits";
    case "manual_worker_entry":
      return "Manual Worker Text (Not AI)";
    case "demo_sample":
      return "Demo Sample";
    default:
      return "Not Transcribed";
  }
}

function measureLocalAudioDuration(objectUrl: string): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    const cleanup = () => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.src = "";
    };
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      cleanup();
      resolve(null);
    };
    audio.src = objectUrl;
  });
}

export const VoiceRecorderPanel = forwardRef<VoiceRecorderPanelHandle, VoiceRecorderPanelProps>(
  function VoiceRecorderPanel(
    {
      capabilities,
      selectedCase,
      micCoordinator,
      activeMicOwner = "none",
      topicPrompt = null,
      autoStartRequestId = 0,
      onEnsureDraftCase,
      onCaseUpdated,
      onClearGlobalMessages,
      onRequestDeleteRecording,
      onProceedToClarification,
      onProceedToReview,
    },
    ref
  ) {
  const maxUploadMb = capabilities?.max_upload_mb ?? DEFAULT_MAX_UPLOAD_MB;
  const maxDurationSeconds = capabilities?.max_audio_duration_seconds ?? DEFAULT_MAX_DURATION_SECONDS;
  const asrConfigured = Boolean(capabilities?.asr.configured);
  const llmConfigured = Boolean(capabilities?.llm.configured);
  const micSupported = isBrowserRecordingSupported();

  const [recorderState, setRecorderState] = useState<"idle" | "recording" | "stopped">("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [stoppedAtLimit, setStoppedAtLimit] = useState(false);
  const [pendingClip, setPendingClip] = useState<PendingClip | null>(null);
  const [uploading, setUploading] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  const [consentByRec, setConsentByRec] = useState<Record<string, boolean>>({});
  const [languageByRec, setLanguageByRec] = useState<Record<string, string>>({});
  const [transcribingIds, setTranscribingIds] = useState<Record<string, boolean>>({});
  const [deletingIds, setDeletingIds] = useState<Record<string, boolean>>({});
  const [savingTranscriptIds, setSavingTranscriptIds] = useState<Record<string, boolean>>({});
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [extractLayerByRec, setExtractLayerByRec] = useState<
    Record<string, "worker_edited_transcript" | "raw_transcript">
  >({});
  const [extractConsentByRec, setExtractConsentByRec] = useState<Record<string, boolean>>({});
  const [extractApprovedByRec, setExtractApprovedByRec] = useState<Record<string, boolean>>({});
  const [extractingIds, setExtractingIds] = useState<Record<string, boolean>>({});
  const [recordingErrors, setRecordingErrors] = useState<Record<string, string>>({});

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extractSingleFlightRef = useRef(createSingleFlightLock());

  const recordings: VoiceRecording[] = [...(selectedCase?.voice_recordings ?? [])].sort(
    (a, b) => a.recording_order - b.recording_order
  );

  // Clean up pending object URL on replace/unmount
  useEffect(() => {
    const currentUrl = pendingClip?.url;
    return () => {
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
      }
    };
  }, [pendingClip?.url]);

  // Stop active recording streams/timers cleanly on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      micCoordinator?.release("case_recorder");
    };
  }, [micCoordinator]);

  // Initialize transcript editor text when new transcripts arrive
  useEffect(() => {
    setDraftEdits((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const rec of recordings) {
        if (next[rec.id] === undefined) {
          const initialText = rec.worker_edited_transcript ?? rec.raw_transcript ?? "";
          if (initialText) {
            next[rec.id] = initialText;
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [selectedCase?.id, recordings.length, recordings.map((r) => `${r.id}:${r.raw_transcript ?? ""}:${r.worker_edited_transcript ?? ""}`).join("|")]);

  function stopTracksAndTimer() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    micCoordinator?.release("case_recorder");
  }

  async function startRecording(): Promise<boolean> {
    onClearGlobalMessages?.();
    setVoiceError(null);
    setVoiceStatus(null);
    setStoppedAtLimit(false);

    if (recorderState === "recording" || uploading) {
      setVoiceError("A recording or upload is already in progress. Finish it before starting a new one.");
      return false;
    }

    if (!micSupported) {
      setVoiceError(
        "Microphone recording is not supported in this browser or context. You can attach a supported audio file (<=10 MB, <=30s) below."
      );
      return false;
    }

    if (micCoordinator) {
      const lock = await micCoordinator.acquireForRecorder("case_recorder");
      if (!lock.ok) {
        setVoiceError(lock.reason);
        return false;
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const picked = pickSupportedAudioMimeType((mime) => MediaRecorder.isTypeSupported(mime));
      const recorder = picked.mimeType
        ? new MediaRecorder(stream, { mimeType: picked.mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      startedAtRef.current = Date.now();
      setElapsedSeconds(0);
      setPendingClip(null);

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        stopTracksAndTimer();
        setRecorderState("idle");
        setVoiceError("An error occurred while capturing audio from your microphone.");
      };

      recorder.onstop = () => {
        const measuredSec = Math.max(0.1, (Date.now() - startedAtRef.current) / 1000);
        stopTracksAndTimer();

        const resolvedMime =
          recorder.mimeType || picked.mimeType || chunksRef.current[0]?.type || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        const ext = extensionForMimeType(resolvedMime);
        const filename = `voice-grievance-${Date.now()}${ext}`;
        const validationError = validateAudioBeforeUpload({
          sizeBytes: blob.size,
          durationSec: measuredSec,
          maxUploadMb,
          maxDurationSeconds,
          mimeType: blob.type || resolvedMime,
        });

        const url = URL.createObjectURL(blob);
        setPendingClip({
          blob,
          url,
          filename,
          durationSec: Number(measuredSec.toFixed(1)),
          source: "mic",
        });
        setRecorderState("stopped");
        if (validationError) {
          setVoiceError(validationError);
        } else {
          setVoiceStatus(
            "Recording stopped. Review audio playback below, then upload it to your case. Nothing is sent to Sarvam without your explicit consent."
          );
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecorderState("recording");

      // Stop right before crossing the strict 30s backend cutoff and notify explicitly (never silently truncate)
      const autoStopThreshold = Math.max(1, maxDurationSeconds - 0.25);
      timerRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - startedAtRef.current) / 1000;
        setElapsedSeconds(Math.min(maxDurationSeconds, elapsed));
        if (elapsed >= autoStopThreshold && recorder.state === "recording") {
          setStoppedAtLimit(true);
          recorder.stop();
        }
      }, 200);
      return true;
    } catch (err: unknown) {
      stopTracksAndTimer();
      setRecorderState("idle");
      setVoiceError(formatVoiceErrorMessage(err, "mic"));
      return false;
    }
  }

  useImperativeHandle(ref, () => ({
    startRecording,
    isBusy: () => recorderState === "recording" || uploading,
    hasPendingUnsavedClip: () => pendingClip !== null,
  }));

  const handledAutoStartRef = useRef(0);
  useEffect(() => {
    if (autoStartRequestId > 0 && autoStartRequestId !== handledAutoStartRef.current) {
      handledAutoStartRef.current = autoStartRequestId;
      void startRecording();
    }
  }, [autoStartRequestId]);

  function stopRecording() {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      stopTracksAndTimer();
      setRecorderState("idle");
    }
  }

  function discardPendingClip() {
    setPendingClip(null);
    setStoppedAtLimit(false);
    setElapsedSeconds(0);
    setRecorderState("idle");
    setVoiceError(null);
    setVoiceStatus(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleSelectAudioFile(e: ChangeEvent<HTMLInputElement>) {
    onClearGlobalMessages?.();
    setVoiceError(null);
    setVoiceStatus(null);
    setStoppedAtLimit(false);

    const file = e.target.files?.[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    const measuredDuration = await measureLocalAudioDuration(url);
    const validationErr = validateAudioBeforeUpload({
      sizeBytes: file.size,
      durationSec: measuredDuration,
      maxUploadMb,
      maxDurationSeconds,
      mimeType: file.type,
    });

    if (validationErr) {
      URL.revokeObjectURL(url);
      setVoiceError(validationErr);
      e.target.value = "";
      return;
    }

    setPendingClip({
      blob: file,
      url,
      filename: file.name || `voice-upload${extensionForMimeType(file.type)}`,
      durationSec: measuredDuration !== null ? Number(measuredDuration.toFixed(1)) : null,
      source: "file",
    });
    setRecorderState("stopped");
    setVoiceStatus("Audio clip ready for playback review. Upload it to your case when ready.");
  }

  async function handleUploadPendingClip() {
    if (!pendingClip || uploading) return;
    onClearGlobalMessages?.();
    setVoiceError(null);
    setVoiceStatus(null);

    const clientCheck = validateAudioBeforeUpload({
      sizeBytes: pendingClip.blob.size,
      durationSec: pendingClip.durationSec,
      maxUploadMb,
      maxDurationSeconds,
      mimeType: pendingClip.blob.type,
    });
    if (clientCheck) {
      setVoiceError(clientCheck);
      return;
    }

    setUploading(true);
    try {
      const targetCase = selectedCase ?? (await onEnsureDraftCase());
      const res = await uploadVoiceRecording(targetCase.id, pendingClip.blob, pendingClip.filename);
      onCaseUpdated(res.case);
      setPendingClip(null);
      setStoppedAtLimit(false);
      setElapsedSeconds(0);
      setRecorderState("idle");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setVoiceStatus(
        `Saved Recording #${res.recording.recording_order} (${res.recording.measured_duration_sec.toFixed(1)}s) privately to ${res.case.case_code}. Review playback and grant consent below if you want Sarvam transcription.`
      );
    } catch (err: unknown) {
      setVoiceError(formatVoiceErrorMessage(err, "upload"));
    } finally {
      setUploading(false);
    }
  }

  async function handleTranscribe(rec: VoiceRecording) {
    if (!selectedCase || transcribingIds[rec.id]) return;
    onClearGlobalMessages?.();
    setVoiceError(null);
    setVoiceStatus(null);
    setRecordingErrors((prev) => {
      const next = { ...prev };
      delete next[rec.id];
      return next;
    });

    if (!consentByRec[rec.id]) {
      setRecordingErrors((prev) => ({
        ...prev,
        [rec.id]: "Please check the consent box before sending audio to Sarvam.",
      }));
      return;
    }

    setTranscribingIds((prev) => ({ ...prev, [rec.id]: true }));
    try {
      const lang = languageByRec[rec.id]?.trim() || null;
      const res = await transcribeVoiceRecording(selectedCase.id, rec.id, {
        consent_granted: true,
        language_code: lang,
      });
      onCaseUpdated(res.case);

      if (res.recording.transcription_status === "key_not_set") {
        setRecordingErrors((prev) => ({
          ...prev,
          [rec.id]:
            res.recording.error_message ||
            "Sarvam API key is not configured. Audio remains saved; enter a manual transcript below.",
        }));
      } else if (res.recording.raw_transcript) {
        setDraftEdits((prev) => ({
          ...prev,
          [rec.id]: res.recording.worker_edited_transcript ?? res.recording.raw_transcript ?? "",
        }));
        setVoiceStatus(
          `Transcribed Recording #${rec.recording_order} via Sarvam (${res.recording.asr_model ?? "saaras:v4"}). Original transcript is locked read-only; edit separately below if needed.`
        );
      }
    } catch (err: unknown) {
      const friendly = formatVoiceErrorMessage(err, "transcribe");
      setRecordingErrors((prev) => ({ ...prev, [rec.id]: friendly }));
      if (err instanceof ApiError && err.recording && selectedCase) {
        const updatedRecs = selectedCase.voice_recordings.map((item) =>
          item.id === err.recording!.id ? err.recording! : item
        );
        onCaseUpdated({ ...selectedCase, voice_recordings: updatedRecs });
      }
    } finally {
      setTranscribingIds((prev) => ({ ...prev, [rec.id]: false }));
    }
  }

  async function handleSaveTranscript(rec: VoiceRecording) {
    if (!selectedCase || savingTranscriptIds[rec.id]) return;
    onClearGlobalMessages?.();
    setVoiceError(null);
    setVoiceStatus(null);
    setRecordingErrors((prev) => {
      const next = { ...prev };
      delete next[rec.id];
      return next;
    });

    const text = (draftEdits[rec.id] ?? "").trim();
    if (!text) {
      setRecordingErrors((prev) => ({
        ...prev,
        [rec.id]: "Transcript text cannot be empty before saving.",
      }));
      return;
    }

    setSavingTranscriptIds((prev) => ({ ...prev, [rec.id]: true }));
    try {
      const res = await updateVoiceTranscript(selectedCase.id, rec.id, text);
      onCaseUpdated(res.case);
      setDraftEdits((prev) => ({
        ...prev,
        [rec.id]: res.recording.worker_edited_transcript ?? text,
      }));
      setVoiceStatus(
        res.recording.raw_transcript
          ? `Saved your edited transcript for Recording #${rec.recording_order}. Original Sarvam transcript remains unchanged.`
          : `Saved manual worker transcript for Recording #${rec.recording_order}.`
      );
    } catch (err: unknown) {
      setRecordingErrors((prev) => ({
        ...prev,
        [rec.id]: formatVoiceErrorMessage(err, "transcript"),
      }));
    } finally {
      setSavingTranscriptIds((prev) => ({ ...prev, [rec.id]: false }));
    }
  }

  async function handleDeleteRecording(rec: VoiceRecording) {
    if (!selectedCase || deletingIds[rec.id]) return;
    onClearGlobalMessages?.();
    setVoiceError(null);
    setVoiceStatus(null);
    setDeletingIds((prev) => ({ ...prev, [rec.id]: true }));
    try {
      const res = await deleteVoiceRecording(selectedCase.id, rec.id);
      onCaseUpdated(res.case);
      setVoiceStatus(`Deleted Recording #${rec.recording_order} and its stored audio file.`);
    } catch (err: unknown) {
      setRecordingErrors((prev) => ({
        ...prev,
        [rec.id]: formatVoiceErrorMessage(err, "delete"),
      }));
    } finally {
      setDeletingIds((prev) => ({ ...prev, [rec.id]: false }));
    }
  }

  async function handleExtractDetails(
    rec: VoiceRecording,
    selectedLayer: "worker_edited_transcript" | "raw_transcript"
  ) {
    if (!selectedCase || extractingIds[rec.id] || extractSingleFlightRef.current.isRunning()) {
      return;
    }
    onClearGlobalMessages?.();
    setVoiceError(null);
    setVoiceStatus(null);
    setRecordingErrors((prev) => {
      const next = { ...prev };
      delete next[rec.id];
      return next;
    });

    if (!extractApprovedByRec[rec.id]) {
      setRecordingErrors((prev) => ({
        ...prev,
        [rec.id]: "Please confirm that you reviewed and approved the selected transcript version.",
      }));
      return;
    }

    if (!extractConsentByRec[rec.id]) {
      setRecordingErrors((prev) => ({
        ...prev,
        [rec.id]: "Explicit consent is required before sending transcript text to Gemini.",
      }));
      return;
    }

    const targetCaseId = selectedCase.id;
    setExtractingIds((prev) => ({ ...prev, [rec.id]: true }));
    try {
      await extractSingleFlightRef.current.run(async () => {
        const res = await extractVoiceCaseDraft(targetCaseId, rec.id, {
          consent_granted: true,
          transcript_approved_by_worker: true,
          transcript_layer: selectedLayer,
        });
        onCaseUpdated(res.case);
        if (res.draft.extraction_status === "key_not_set") {
          setRecordingErrors((prev) => ({
            ...prev,
            [rec.id]:
              res.draft.error_message ||
              "Gemini API key is not configured. Complete or edit fields manually in the review panel below.",
          }));
          return;
        }

        const navDecision = shouldNavigateAfterExtraction({
          response: res,
          expectedCaseId: targetCaseId,
        });
        if (!navDecision.navigate) {
          setRecordingErrors((prev) => ({
            ...prev,
            [rec.id]:
              res.draft.error_message ||
              "Gemini extraction did not return a saved completed draft. Review or edit details manually.",
          }));
          return;
        }

        const groundedCount = Object.keys(res.draft.field_provenance ?? {}).length;
        const rejectedCount = Object.keys(res.draft.stripped_ungrounded_fields ?? {}).length;
        const conflictCount = Object.keys(res.draft.conflict_suggestions ?? {}).length;
        setVoiceStatus(
          `Extracted case draft from Recording #${rec.recording_order} via ${res.draft.llm_model ?? "gemini-3.6-flash"} ` +
            `(Supported fields: ${groundedCount}, Rejected unsupported claims: ${rejectedCount}, Conflicts: ${conflictCount}).`
        );
        onProceedToReview?.(res.case);
      });
    } catch (err: unknown) {
      setRecordingErrors((prev) => ({
        ...prev,
        [rec.id]: formatVoiceErrorMessage(err, "extract"),
      }));
      if (err instanceof ApiError && err.caseData) {
        onCaseUpdated(err.caseData);
      }
    } finally {
      setExtractingIds((prev) => ({ ...prev, [rec.id]: false }));
    }
  }

  return (
    <section
      id="voice-recorder-section"
      tabIndex={-1}
      aria-label="Voice Grievance Recording and Transcription"
      className="space-y-5 focus:outline-none focus:ring-2 focus:ring-violet-action rounded-2xl"
    >
      {/* Stitch 02 Voice Recorder Header + Hero */}
      <LilacCard className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusPill tone={recorderState === "recording" ? "lilac" : "neutral"} dot>
            {recorderState === "recording" ? "Voice Statement · Recording" : "Voice Statement"}
          </StatusPill>

          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={asrConfigured ? "success" : "lilac"}>
              {asrConfigured
                ? `Sarvam Ready (${capabilities?.asr.model ?? "saaras:v4"})`
                : "Sarvam API Key Not Set"}
            </StatusPill>
            <span className="text-xs text-ink-muted">
              {selectedCase ? `${selectedCase.case_code} (${selectedCase.status})` : "New draft on upload"}
            </span>
          </div>
        </div>

        <div className="text-center space-y-2 max-w-md mx-auto">
          {topicPrompt && (
            <div>
              <StatusPill tone="lilac">Topic hint: {topicPrompt}</StatusPill>
            </div>
          )}
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Speak naturally in Hindi, English, or your local language
          </h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Take your time (up to {maxDurationSeconds}s, {maxUploadMb} MB max). Review audio playback first &mdash;
            nothing is sent to Sarvam without your explicit consent.
          </p>
        </div>

        {capabilities && !asrConfigured && (
          <NoticeBanner tone="lilac">
            <strong>Missing Sarvam API key ({capabilities.asr.status_message}):</strong> AI
            transcription requires a configured Sarvam key. You can still record, replay, upload, and
            delete audio clips, or write a manual worker transcript (never labeled as AI-generated).
          </NoticeBanner>
        )}

        {!micSupported && (
          <NoticeBanner tone="warning">
            Browser microphone recording is unavailable here (requires HTTPS or localhost with
            MediaRecorder support). Attach an audio file (&le;{maxDurationSeconds}s, &le;{maxUploadMb} MB) below.
          </NoticeBanner>
        )}

        {voiceError && (
          <NoticeBanner tone="warning" role="alert">
            {voiceError}
          </NoticeBanner>
        )}

        {voiceStatus && <NoticeBanner tone="success">{voiceStatus}</NoticeBanner>}

        {/* Concentric Lilac Aura Rings & Primary Mic Button */}
        <div className="flex flex-col items-center justify-center py-3 space-y-4">
          <div className="relative flex items-center justify-center w-56 h-56">
            <div
              aria-hidden="true"
              className={`absolute inset-0 rounded-full bg-lilac-fixed/40 ${
                recorderState === "recording" ? "animate-ping opacity-40" : "opacity-60"
              }`}
            />
            <div
              aria-hidden="true"
              className="absolute inset-4 rounded-full bg-lilac-tint/80 border border-lilac-ring/40"
            />
            <div
              aria-hidden="true"
              className="absolute inset-8 rounded-full bg-surface-low shadow-inner"
            />

            {recorderState !== "recording" ? (
              <button
                type="button"
                data-testid="voice-start-recording-btn"
                onClick={() => void startRecording()}
                disabled={!micSupported || uploading || activeMicOwner === "clarification_recorder"}
                className="relative z-10 w-28 h-28 rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim text-lilac-ring shadow-lilac-hub flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform focus:outline-none focus:ring-4 focus:ring-violet-action/40"
              >
                <MicIcon className="w-10 h-10" />
                <span className="text-[11px] font-semibold tracking-wider uppercase text-white px-2 text-center leading-tight">
                  {activeMicOwner === "clarification_recorder"
                    ? "Mic Busy"
                    : activeMicOwner === "voice_nav"
                    ? "Start (Hand Off)"
                    : "Start Recording"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                aria-label="Stop recording"
                className="relative z-10 w-28 h-28 rounded-full bg-ink text-lilac-fixed shadow-lilac-hub flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform focus:outline-none focus:ring-4 focus:ring-violet-action/40"
              >
                <StopCircleIcon className="w-10 h-10 text-warning-fill" />
                <span className="text-[11px] font-semibold tracking-wider uppercase text-white">
                  Recording
                </span>
              </button>
            )}
          </div>

          <div className="text-center space-y-2">
            <div className="text-4xl font-extrabold text-ink tabular-nums tracking-tight" data-testid="recording-timer">
              {formatDuration(elapsedSeconds)}{" "}
              <span className="text-base font-semibold text-ink-muted">
                / {formatDuration(maxDurationSeconds)}
              </span>
            </div>

            {recorderState === "recording" && (
              <div
                aria-hidden="true"
                className="w-64 h-12 rounded-2xl bg-surface-low border border-surface-dim/70 px-4 flex items-center justify-between gap-1 mx-auto"
              >
                {[35, 65, 45, 85, 95, 70, 90, 60, 80, 50, 65, 40].map((h, i) => (
                  <span
                    key={i}
                    className={`w-1.5 rounded-full animate-pulse ${
                      i % 3 === 0 ? "bg-ink" : i % 3 === 1 ? "bg-violet-action" : "bg-lilac-ring"
                    }`}
                    style={{ height: `${h}%`, animationDuration: `${0.7 + (i % 4) * 0.2}s` }}
                  />
                ))}
              </div>
            )}

            <div className="text-xs font-semibold text-ink-muted">
              {recorderState === "recording"
                ? "Listening to your voice..."
                : recorderState === "stopped"
                ? "Clip ready for review below"
                : "Microphone idle"}
            </div>
          </div>
        </div>

        {/* Mint Reassurance Card */}
        <div className="rounded-2xl bg-success-fill/70 border border-success-mint/60 p-3.5 text-xs text-success-ink leading-relaxed">
          Take a quiet breath. After stopping, you can replay your voice, re-record, or edit the
          transcript before extracting details.
        </div>

        {/* Thumb-friendly Primary Pill Actions + Audio Upload */}
        <div className="flex flex-col gap-2.5">
          {recorderState === "recording" && (
            <button
              type="button"
              onClick={stopRecording}
              className="w-full min-h-[52px] rounded-full bg-ink hover:bg-ink/90 px-5 py-3 text-sm font-semibold text-white inline-flex items-center justify-center gap-2 shadow-lilac-sm"
            >
              <StopCircleIcon className="w-5 h-5" />
              <span>Stop &amp; Review</span>
            </button>
          )}

          <label className="w-full min-h-[48px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-5 py-2.5 text-xs font-semibold text-violet-label flex flex-wrap items-center justify-center gap-2 cursor-pointer transition-colors">
            <UploadIcon className="w-4 h-4 shrink-0" />
            <span>Attach audio file (&le;{maxDurationSeconds}s, &le;{maxUploadMb} MB):</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.webm,.ogg,.wav,.mp3,.m4a,.flac,.aac"
              onChange={handleSelectAudioFile}
              disabled={recorderState === "recording" || uploading}
              className="text-xs max-w-[210px]"
            />
          </label>
        </div>

        <div className="flex items-center justify-center gap-1.5 text-xs text-ink-muted">
          <LockIcon className="w-3.5 h-3.5 text-violet-deep shrink-0" />
          <span>Saved privately in your local Case Wallet; consent required for Sarvam &amp; Gemini.</span>
        </div>
      </LilacCard>

      {stoppedAtLimit && (
        <NoticeBanner tone="warning">
          Recording reached the {maxDurationSeconds}-second maximum limit and stopped automatically
          (recordings are never silently truncated). Listen below before uploading or re-record a
          shorter clip.
        </NoticeBanner>
      )}

      {/* Unsaved Recording Preview */}
      {pendingClip && (
        <LilacCard className="border-violet-action/40 bg-lilac-tint/35 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-bold text-ink text-sm">
              Preview Clip ({pendingClip.source === "mic" ? "Microphone" : "Selected File"} &mdash;
              Not Uploaded Yet)
            </div>
            <div className="text-ink-muted font-medium">
              {pendingClip.filename} &middot;{" "}
              {pendingClip.durationSec !== null
                ? `${pendingClip.durationSec.toFixed(1)}s`
                : "duration checked on upload"}{" "}
              &middot; {formatFileSize(pendingClip.blob.size)}
            </div>
          </div>

          <audio controls src={pendingClip.url} className="w-full" />

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleUploadPendingClip}
              disabled={uploading}
              className="flex-1 min-h-[48px] rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim px-5 py-2.5 text-xs font-semibold text-white"
            >
              {uploading
                ? "Validating & Uploading..."
                : selectedCase
                ? `Upload Recording to ${selectedCase.case_code}`
                : "Create Draft Case & Upload Recording"}
            </button>
            <button
              type="button"
              onClick={discardPendingClip}
              disabled={uploading}
              className="min-h-[48px] rounded-full bg-surface border border-surface-dim px-4 py-2 text-xs font-semibold text-ink"
            >
              Discard Clip
            </button>
          </div>
        </LilacCard>
      )}

      {/* Stored Case Recordings & Sarvam Transcription Workflow */}
      {selectedCase && (
        <LilacCard id="saved-recordings-section" tabIndex={-1} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-ink">
              Saved Recordings for {selectedCase.case_code} ({recordings.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              {onProceedToClarification && selectedCase.status === "draft" && (
                <button
                  type="button"
                  onClick={onProceedToClarification}
                  className="rounded-full bg-lilac-tint hover:bg-lilac-fixed px-3.5 py-1.5 text-xs font-semibold text-violet-label"
                >
                  Guided Questions &rarr;
                </button>
              )}
              {onProceedToReview && (
                <button
                  type="button"
                  onClick={() => onProceedToReview()}
                  className="rounded-full bg-surface-low hover:bg-surface-container px-3.5 py-1.5 text-xs font-semibold text-ink"
                >
                  Review Details &rarr;
                </button>
              )}
            </div>
          </div>

          {recordings.length === 0 ? (
            <p className="text-xs text-ink-muted">
              No voice recordings saved on this case yet. Tap Start Recording above to speak your
              grievance.
            </p>
          ) : (
            <ul className="space-y-4">
              {recordings.map((rec) => {
                const isTranscribing = Boolean(transcribingIds[rec.id]);
                const isDeleting = Boolean(deletingIds[rec.id]);
                const isSavingTranscript = Boolean(savingTranscriptIds[rec.id]);
                const isExtracting = Boolean(extractingIds[rec.id]);
                const consentChecked = Boolean(consentByRec[rec.id]);
                const recError =
                  recordingErrors[rec.id] ||
                  (rec.transcription_status === "failed" ? rec.error_message : null);
                const draftText =
                  draftEdits[rec.id] ?? rec.worker_edited_transcript ?? rec.raw_transcript ?? "";
                const hasUnsavedTranscriptChanges =
                  draftEdits[rec.id] !== undefined &&
                  draftText.trim() !== (rec.worker_edited_transcript ?? "").trim();
                const canSaveEdit =
                  draftText.trim().length > 0 &&
                  draftText.trim() !== (rec.worker_edited_transcript ?? "").trim();
                const hasSavedEdited = Boolean(
                  rec.worker_edited_transcript && rec.worker_edited_transcript.trim()
                );
                const hasRawTranscript = Boolean(rec.raw_transcript && rec.raw_transcript.trim());
                const selectedExtractLayer: "worker_edited_transcript" | "raw_transcript" =
                  extractLayerByRec[rec.id] === "raw_transcript" && hasRawTranscript
                    ? "raw_transcript"
                    : extractLayerByRec[rec.id] === "worker_edited_transcript" && hasSavedEdited
                    ? "worker_edited_transcript"
                    : hasSavedEdited
                    ? "worker_edited_transcript"
                    : "raw_transcript";
                const extractSelectedText =
                  selectedExtractLayer === "worker_edited_transcript"
                    ? rec.worker_edited_transcript ?? ""
                    : rec.raw_transcript ?? "";
                const canExtractFromLayer = Boolean(extractSelectedText.trim());
                const extractApproved = Boolean(extractApprovedByRec[rec.id]);
                const extractConsent = Boolean(extractConsentByRec[rec.id]);

                return (
                  <li
                    key={rec.id}
                    className="rounded-2xl border border-surface-dim/80 bg-surface-low/60 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs space-y-0.5">
                        <div className="font-bold text-ink text-sm">
                          Recording #{rec.recording_order} &middot; {rec.original_filename}
                        </div>
                        <div className="text-ink-muted">
                          {rec.measured_duration_sec.toFixed(1)}s &middot;{" "}
                          {formatFileSize(rec.size_bytes)} &middot; {rec.mime_type}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <StatusPill
                          tone={rec.transcription_status === "completed" ? "success" : "neutral"}
                        >
                          {rec.transcription_status}
                        </StatusPill>
                        <StatusPill tone="lilac">{originLabel(rec.transcript_origin)}</StatusPill>
                        <button
                          type="button"
                          onClick={() =>
                            onRequestDeleteRecording
                              ? onRequestDeleteRecording(rec)
                              : handleDeleteRecording(rec)
                          }
                          disabled={isDeleting || isTranscribing}
                          className="rounded-full border border-warning-ink/30 bg-surface px-3 py-1 font-semibold text-warning-ink hover:bg-warning-fill disabled:opacity-50 inline-flex items-center gap-1"
                        >
                          <TrashIcon className="w-3 h-3" />
                          <span>{isDeleting ? "Deleting..." : "Delete"}</span>
                        </button>
                      </div>
                    </div>

                    <audio
                      controls
                      preload="metadata"
                      src={getVoiceRecordingAudioUrl(selectedCase.id, rec.id)}
                      className="w-full"
                    />

                    {recError && (
                      <NoticeBanner tone="warning" role="alert">
                        {recError}
                      </NoticeBanner>
                    )}

                    {/* Consent-Gated Sarvam Transcription */}
                    {rec.raw_transcript === null && (
                      <div className="rounded-2xl border border-surface-dim/70 bg-surface p-3.5 space-y-2.5 text-xs">
                        <div className="font-bold text-ink text-sm">
                          Step 3: Approve &amp; Transcribe via Sarvam AI
                        </div>
                        <label className="flex items-start gap-2 text-ink cursor-pointer">
                          <input
                            type="checkbox"
                            checked={consentChecked}
                            disabled={isTranscribing}
                            onChange={(e) =>
                              setConsentByRec((prev) => ({
                                ...prev,
                                [rec.id]: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded"
                          />
                          <span>
                            I explicitly consent to sending Recording #{rec.recording_order} to Sarvam AI (
                            {capabilities?.asr.model ?? "saaras:v4"}) for speech-to-text transcription.
                          </span>
                        </label>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <label className="flex items-center gap-1.5 text-ink-muted font-medium">
                            <span>Language:</span>
                            <select
                              value={languageByRec[rec.id] ?? ""}
                              disabled={isTranscribing}
                              onChange={(e) =>
                                setLanguageByRec((prev) => ({
                                  ...prev,
                                  [rec.id]: e.target.value,
                                }))
                              }
                              className="rounded-full border border-surface-dim bg-surface px-3 py-1.5 text-xs text-ink"
                            >
                              {LANGUAGE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </label>

                          <button
                            type="button"
                            onClick={() => handleTranscribe(rec)}
                            disabled={!consentChecked || isTranscribing || !asrConfigured}
                            className="min-h-[40px] rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim px-4 py-1.5 font-semibold text-white"
                          >
                            {isTranscribing ? "Transcribing via Sarvam..." : "Transcribe with Sarvam"}
                          </button>
                        </div>

                        {!asrConfigured && (
                          <p className="text-[11px] text-ink-muted">
                            Sarvam transcription is unavailable until a Sarvam API key is configured on
                            the server.
                          </p>
                        )}
                      </div>
                    )}

                    {/* Immutable Original Sarvam Transcript */}
                    {rec.raw_transcript !== null && (
                      <div className="rounded-2xl border border-success-mint bg-success-fill/60 p-3.5 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-success-ink">
                          <span>Original Sarvam Transcript (Immutable &mdash; Read-Only)</span>
                          <span className="font-medium text-[11px]">
                            {rec.asr_model ?? "saaras:v4"}
                            {rec.detected_language ? ` · Lang: ${rec.detected_language}` : ""}
                            {rec.asr_transcribed_at
                              ? ` · ${new Date(rec.asr_transcribed_at).toLocaleString()}`
                              : ""}
                          </span>
                        </div>
                        <p
                          data-testid={`raw-transcript-${rec.id}`}
                          className="whitespace-pre-wrap rounded-xl bg-surface p-3 text-ink border border-success-mint/50 leading-relaxed"
                        >
                          {rec.raw_transcript}
                        </p>
                      </div>
                    )}

                    {/* Separate Worker-Edited / Manual Transcript */}
                    <div className="rounded-2xl border border-surface-dim/70 bg-surface p-3.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor={`transcript-edit-${rec.id}`}
                          className="font-bold text-ink text-sm"
                        >
                          {rec.raw_transcript !== null
                            ? "Worker-Edited Transcript (Separate Version)"
                            : "Manual Worker Transcript (Not AI-Generated)"}
                        </label>
                        {rec.worker_edited_at && (
                          <span className="text-[11px] text-ink-muted">
                            Saved {new Date(rec.worker_edited_at).toLocaleString()}
                          </span>
                        )}
                      </div>

                      <textarea
                        id={`transcript-edit-${rec.id}`}
                        rows={3}
                        value={draftText}
                        onChange={(e) =>
                          setDraftEdits((prev) => ({ ...prev, [rec.id]: e.target.value }))
                        }
                        placeholder={
                          rec.raw_transcript !== null
                            ? "Edit or clarify the transcript if needed. Saving creates a separate worker-edited version and leaves the original Sarvam transcript intact."
                            : "Optional: enter a manual transcript (labeled as manual worker entry, never as an AI transcript)."
                        }
                        className="w-full rounded-2xl border border-surface-dim bg-surface p-3 text-sm text-ink focus:border-violet-action focus:outline-none focus:ring-2 focus:ring-violet-action/25"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-ink-muted">
                          {rec.raw_transcript !== null
                            ? "Original Sarvam transcript is never overwritten."
                            : "Manual text is never labeled as Sarvam AI output."}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSaveTranscript(rec)}
                          disabled={!canSaveEdit || isSavingTranscript}
                          className="min-h-[40px] rounded-full bg-lilac-tint hover:bg-lilac-fixed disabled:bg-surface-low disabled:text-ink-muted px-4 py-1.5 font-semibold text-violet-label"
                        >
                          {isSavingTranscript
                            ? "Saving..."
                            : rec.raw_transcript !== null
                            ? "Save Edited Transcript"
                            : "Save Manual Transcript"}
                        </button>
                      </div>
                    </div>

                    {/* Step 4: Consent & Approval-Gated Gemini Extraction */}
                    {(hasRawTranscript || hasSavedEdited) && (
                      <div className="rounded-2xl border border-lilac-ring/60 bg-surface p-3.5 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-ink text-sm">
                            Step 4: Extract Structured Case Details (
                            {capabilities?.llm.model ?? "gemini-3.6-flash"})
                          </span>
                          <StatusPill tone={llmConfigured ? "success" : "lilac"}>
                            {llmConfigured ? "Gemini Ready" : "Gemini API Key Not Set"}
                          </StatusPill>
                        </div>

                        {!llmConfigured && (
                          <NoticeBanner tone="lilac">
                            AI extraction is unavailable without a configured Gemini API key. Results
                            are never fabricated; complete or edit case fields manually in Review.
                          </NoticeBanner>
                        )}

                        <div className="space-y-1.5">
                          <div className="font-semibold text-ink">
                            Select transcript version to extract from:
                          </div>
                          <div className="flex flex-wrap gap-3">
                            <label
                              className={`inline-flex items-center gap-1.5 ${
                                hasSavedEdited ? "cursor-pointer text-ink" : "text-ink-muted opacity-60"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`extract-layer-${rec.id}`}
                                value="worker_edited_transcript"
                                checked={selectedExtractLayer === "worker_edited_transcript"}
                                disabled={!hasSavedEdited || isExtracting}
                                onChange={() =>
                                  setExtractLayerByRec((prev) => ({
                                    ...prev,
                                    [rec.id]: "worker_edited_transcript",
                                  }))
                                }
                              />
                              <span>
                                {hasRawTranscript ? "Worker-Edited Transcript" : "Manual Worker Transcript"}
                                {!hasSavedEdited ? " (save above first)" : ""}
                              </span>
                            </label>

                            <label
                              className={`inline-flex items-center gap-1.5 ${
                                hasRawTranscript ? "cursor-pointer text-ink" : "text-ink-muted opacity-60"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`extract-layer-${rec.id}`}
                                value="raw_transcript"
                                checked={selectedExtractLayer === "raw_transcript"}
                                disabled={!hasRawTranscript || isExtracting}
                                onChange={() =>
                                  setExtractLayerByRec((prev) => ({
                                    ...prev,
                                    [rec.id]: "raw_transcript",
                                  }))
                                }
                              />
                              <span>Original Sarvam Transcript (Read-Only)</span>
                            </label>
                          </div>
                        </div>

                        {hasUnsavedTranscriptChanges && (
                          <div className="text-[11px] font-medium text-warning-ink">
                            Note: You have unsaved text above. Click &ldquo;Save Edited
                            Transcript&rdquo; first if you want extraction to use those edits.
                          </div>
                        )}

                        {canExtractFromLayer && (
                          <div className="rounded-xl bg-surface-low border border-surface-dim/60 p-2.5 text-[11px] text-ink-muted">
                            <span className="font-semibold text-ink">Approved text preview:</span>{" "}
                            {extractSelectedText}
                          </div>
                        )}

                        <label className="flex items-start gap-2 text-ink cursor-pointer">
                          <input
                            type="checkbox"
                            checked={extractApproved}
                            disabled={isExtracting}
                            onChange={(e) =>
                              setExtractApprovedByRec((prev) => ({
                                ...prev,
                                [rec.id]: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded"
                          />
                          <span>
                            I have reviewed the selected transcript version and approve it for
                            structured case extraction.
                          </span>
                        </label>

                        <label className="flex items-start gap-2 text-ink cursor-pointer">
                          <input
                            type="checkbox"
                            checked={extractConsent}
                            disabled={isExtracting}
                            onChange={(e) =>
                              setExtractConsentByRec((prev) => ({
                                ...prev,
                                [rec.id]: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded"
                          />
                          <span>
                            I explicitly consent to send this approved transcript to Google Gemini (
                            {capabilities?.llm.model ?? "gemini-3.6-flash"}) to draft case fields.
                          </span>
                        </label>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-ink-muted">
                            Extraction drafts fields for review only &mdash; it never auto-confirms.
                          </span>
                          <button
                            type="button"
                            onClick={() => handleExtractDetails(rec, selectedExtractLayer)}
                            disabled={
                              !llmConfigured ||
                              !canExtractFromLayer ||
                              !extractApproved ||
                              !extractConsent ||
                              isExtracting
                            }
                            className="min-h-[44px] rounded-full bg-ink hover:bg-ink/90 disabled:bg-surface-dim px-5 py-2 font-semibold text-white"
                          >
                            {isExtracting ? "Extracting Case Details..." : "Extract Case Details"}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </LilacCard>
      )}
    </section>
  );
});
