import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  amendConfirmedCase,
  appendMilestone,
  CapabilitiesResponse,
  confirmCase,
  ConflictSuggestion,
  createPaymentCase,
  deleteCase,
  deleteEvidenceFile,
  deleteVoiceRecording,
  EvidenceCategory,
  fetchCapabilities,
  fetchHealth,
  FieldProvenanceEntry,
  GrievanceCase,
  HealthResponse,
  listCases,
  PaymentDiscrepancyDetails,
  PlatformName,
  updateDraftCase,
  uploadEvidenceFile,
  VoiceRecording,
} from "./api/client";
import { ExtractionReviewSection } from "./components/ExtractionReviewSection";
import { FieldProvenanceHint } from "./components/FieldProvenanceHint";
import { ClarificationPanel, type ClarificationPanelHandle } from "./components/ClarificationPanel";
import { VoiceNavigationBar, type VoiceNavigationBarHandle } from "./components/VoiceNavigationBar";
import { VoiceRecorderPanel, type VoiceRecorderPanelHandle } from "./components/VoiceRecorderPanel";
import {
  collectLatestRejectedClaims,
  markFieldAsWorkerEdited,
  recordingOrderMap,
  resolveConflictIntoDetails,
  sanitizeProvenanceMap,
} from "./voice/extractionHelpers";
import { createMicCoordinator, type MicOwner } from "./voice/micCoordinator";
import { normalizeSpeechCommand, type VoiceCommandDefinition } from "./voice/voiceCommands";
import { deriveOnboardingScreenContext } from "./voice/voiceOnboarding";
import {
  selectRecordingContext,
  summarizeMissingCaseInformation,
  summarizeMissingEvidence,
} from "./voice/voiceWorkflowHelpers";

function emptyDetails(platform: PlatformName): PaymentDiscrepancyDetails {
  return {
    platform,
    work_city: null,
    payout_cycle_raw: null,
    payout_cycle_start: null,
    payout_cycle_end: null,
    incentive_scheme_name: null,
    expected_amount_inr: null,
    received_amount_inr: null,
    discrepancy_amount_inr: null,
    currency: null,
    work_completed_summary: null,
    affected_order_or_trip_ids: null,
    prior_ticket_id: null,
    support_contact_summary: null,
    support_response_summary: null,
    issue_description: null,
  };
}

function toNullableNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [cases, setCases] = useState<GrievanceCase[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // New Draft Form
  const [newPlatform, setNewPlatform] = useState<PlatformName>("swiggy");
  const [newTitle, setNewTitle] = useState("");
  const [newCity, setNewCity] = useState("");
  const [newCycleRaw, setNewCycleRaw] = useState("");
  const [newExpected, setNewExpected] = useState("");
  const [newReceived, setNewReceived] = useState("");
  const [newScheme, setNewScheme] = useState("");
  const [newDescription, setNewDescription] = useState("");

  // Selected Case Edit / Confirm / Amend State
  const [editPlatform, setEditPlatform] = useState<PlatformName>("swiggy");
  const [editJurisdiction, setEditJurisdiction] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editCycleRaw, setEditCycleRaw] = useState("");
  const [editScheme, setEditScheme] = useState("");
  const [editExpected, setEditExpected] = useState("");
  const [editReceived, setEditReceived] = useState("");
  const [editDiscrepancy, setEditDiscrepancy] = useState("");
  const [editCurrency, setEditCurrency] = useState("");
  const [editWorkCompleted, setEditWorkCompleted] = useState("");
  const [editSupportContact, setEditSupportContact] = useState("");
  const [editTicketId, setEditTicketId] = useState("");
  const [editSupportResponse, setEditSupportResponse] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [draftProvenance, setDraftProvenance] = useState<Record<string, FieldProvenanceEntry>>({});
  const [dismissedConflicts, setDismissedConflicts] = useState<Record<string, boolean>>({});
  const [confirmNote, setConfirmNote] = useState("");
  const [amendReason, setAmendReason] = useState("");

  // Evidence Upload State
  const [evidenceCategory, setEvidenceCategory] = useState<EvidenceCategory>("payout_summary");
  const [evidenceNote, setEvidenceNote] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  // Timeline Milestone State
  const [milestoneType, setMilestoneType] = useState<
    | "worker_reported_submission"
    | "evidence_backed_submission"
    | "platform_acknowledgement_reported"
    | "platform_response_reported"
    | "escalation_reported"
    | "closed"
    | "note_added"
  >("worker_reported_submission");
  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [milestoneRef, setMilestoneRef] = useState("");
  const [milestoneNotes, setMilestoneNotes] = useState("");
  const [milestoneEvidenceIds, setMilestoneEvidenceIds] = useState<string[]>([]);

  // Opt-In Voice Navigation, App Screen History, and Shared Microphone Coordinator
  const micCoordinator = useMemo(() => createMicCoordinator(), []);
  const voiceNavRef = useRef<VoiceNavigationBarHandle | null>(null);
  const voiceRecorderRef = useRef<VoiceRecorderPanelHandle | null>(null);
  const clarificationRef = useRef<ClarificationPanelHandle | null>(null);
  const [activeMicOwner, setActiveMicOwner] = useState<MicOwner>("none");
  const [currentSectionId, setCurrentSectionId] = useState<string>("voice-recorder-section");
  const [navHistory, setNavHistory] = useState<Array<{ caseId: string | null; sectionId: string }>>([]);
  const [repeatQuestionTrigger, setRepeatQuestionTrigger] = useState(0);
  const [highlightMissingEvidence, setHighlightMissingEvidence] = useState(false);
  const [pendingSensitiveAction, setPendingSensitiveAction] = useState<
    | { type: "confirm_case_details"; caseId: string; caseCode: string }
    | { type: "delete_recording"; caseId: string; caseCode: string; recording: VoiceRecording }
    | { type: "delete_case"; caseId: string; caseCode: string }
    | null
  >(null);

  const selectedCase = cases.find((item) => item.id === selectedCaseId) ?? null;
  const screenContext = deriveOnboardingScreenContext({
    hasSelectedCase: Boolean(selectedCase),
    currentSectionId,
  });

  useEffect(() => {
    return micCoordinator.subscribe((owner) => {
      setActiveMicOwner(owner);
    });
  }, [micCoordinator]);

  useEffect(() => {
    if (!pendingSensitiveAction) return;
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === "Escape") {
        setPendingSensitiveAction(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingSensitiveAction]);

  useEffect(() => {
    Promise.all([fetchHealth(), fetchCapabilities(), listCases()])
      .then(([healthData, capData, caseList]) => {
        setHealth(healthData);
        setCapabilities(capData);
        setCases(caseList);
        if (caseList.length > 0) {
          setSelectedCaseId(caseList[0].id);
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to initialize application");
      });
  }, []);

  useEffect(() => {
    setMilestoneEvidenceIds([]);
    setDismissedConflicts({});
  }, [selectedCase?.id]);

  useEffect(() => {
    if (!selectedCase) return;
    const active = selectedCase.confirmed_details ?? selectedCase.draft_details ?? emptyDetails(selectedCase.platform);
    setEditPlatform(selectedCase.platform);
    setEditJurisdiction(selectedCase.jurisdiction_state ?? "");
    setEditTitle(selectedCase.summary_title ?? "");
    setEditCity(active.work_city ?? "");
    setEditCycleRaw(active.payout_cycle_raw ?? "");
    setEditScheme(active.incentive_scheme_name ?? "");
    setEditExpected(active.expected_amount_inr !== null ? String(active.expected_amount_inr) : "");
    setEditReceived(active.received_amount_inr !== null ? String(active.received_amount_inr) : "");
    setEditDiscrepancy(active.discrepancy_amount_inr !== null ? String(active.discrepancy_amount_inr) : "");
    setEditCurrency(active.currency ?? "");
    setEditWorkCompleted(active.work_completed_summary ?? "");
    setEditSupportContact(active.support_contact_summary ?? "");
    setEditTicketId(active.prior_ticket_id ?? "");
    setEditSupportResponse(active.support_response_summary ?? "");
    setEditDescription(active.issue_description ?? "");
    setDraftProvenance(selectedCase.field_provenance ?? {});
  }, [selectedCase?.id, selectedCase?.updated_at]);

  function replaceCaseInList(updated: GrievanceCase) {
    setCases((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((c) => (c.id === updated.id ? updated : c));
    });
    setSelectedCaseId(updated.id);
  }

  function buildEditedDetails(): PaymentDiscrepancyDetails {
    return {
      platform: editPlatform,
      work_city: editCity.trim() || null,
      payout_cycle_raw: editCycleRaw.trim() || null,
      payout_cycle_start: null,
      payout_cycle_end: null,
      incentive_scheme_name: editScheme.trim() || null,
      expected_amount_inr: toNullableNumber(editExpected),
      received_amount_inr: toNullableNumber(editReceived),
      discrepancy_amount_inr: toNullableNumber(editDiscrepancy),
      currency: editCurrency.trim() || null,
      work_completed_summary: editWorkCompleted.trim() || null,
      affected_order_or_trip_ids: null,
      prior_ticket_id: editTicketId.trim() || null,
      support_contact_summary: editSupportContact.trim() || null,
      support_response_summary: editSupportResponse.trim() || null,
      issue_description: editDescription.trim() || null,
    };
  }

  function editFieldWithProvenance(fieldName: string, setter: (v: string) => void, value: string) {
    setter(value);
    setDraftProvenance((prev) => markFieldAsWorkerEdited(prev, fieldName));
  }

  async function handleEnsureVoiceDraftCase(): Promise<GrievanceCase> {
    if (selectedCase) return selectedCase;
    const created = await createPaymentCase({
      platform: "other",
      jurisdiction_state: null,
      summary_title: null,
      details: {
        ...emptyDetails("other"),
        platform: null,
      },
    });
    replaceCaseInList(created);
    return created;
  }

  async function handleCreateDraft(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    try {
      const created = await createPaymentCase({
        platform: newPlatform,
        jurisdiction_state: null,
        summary_title: newTitle.trim() || null,
        details: {
          ...emptyDetails(newPlatform),
          work_city: newCity.trim() || null,
          payout_cycle_raw: newCycleRaw.trim() || null,
          incentive_scheme_name: newScheme.trim() || null,
          expected_amount_inr: toNullableNumber(newExpected),
          received_amount_inr: toNullableNumber(newReceived),
          issue_description: newDescription.trim() || null,
        },
      });
      replaceCaseInList(created);
      setNewTitle("");
      setNewCity("");
      setNewCycleRaw("");
      setNewExpected("");
      setNewReceived("");
      setNewScheme("");
      setNewDescription("");
      setStatusMessage(`Created draft ${created.case_code}. Review and confirm to lock facts.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create draft case");
    }
  }

  async function handleSaveDraft() {
    if (!selectedCase) return;
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await updateDraftCase(selectedCase.id, {
        platform: editPlatform,
        jurisdiction_state: editJurisdiction.trim() || null,
        summary_title: editTitle.trim() || null,
        details: buildEditedDetails(),
        field_provenance: sanitizeProvenanceMap(draftProvenance),
      });
      replaceCaseInList(updated);
      setStatusMessage(`Draft ${updated.case_code} saved with field provenance.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update draft");
    }
  }

  async function handleApplyConflictResolution(conflict: ConflictSuggestion) {
    if (!selectedCase || selectedCase.status !== "draft") return;
    setError(null);
    setStatusMessage(null);
    const resolved = resolveConflictIntoDetails({
      details: buildEditedDetails(),
      provenance: draftProvenance,
      conflict,
    });
    const nextPlatform = resolved.updatedPlatform ?? editPlatform;
    try {
      const updated = await updateDraftCase(selectedCase.id, {
        platform: nextPlatform,
        jurisdiction_state: editJurisdiction.trim() || null,
        summary_title: editTitle.trim() || null,
        details: resolved.updatedDetails,
        field_provenance: sanitizeProvenanceMap(resolved.updatedProvenance),
      });
      replaceCaseInList(updated);
      setStatusMessage(
        `Applied conflicting value for '${conflict.field}' to draft (original extraction history preserved).`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to resolve conflict");
    }
  }

  async function handleConfirmCase() {
    if (!selectedCase) return;
    setError(null);
    setStatusMessage(null);
    try {
      const confirmed = await confirmCase(selectedCase.id, {
        confirm: true,
        platform: editPlatform,
        jurisdiction_state: editJurisdiction.trim() || null,
        summary_title: editTitle.trim() || null,
        details: buildEditedDetails(),
        worker_confirmation_note: confirmNote.trim() || null,
      });
      replaceCaseInList(confirmed);
      setConfirmNote("");
      setStatusMessage(`Case ${confirmed.case_code} confirmed by worker.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to confirm case");
    }
  }

  async function handleAmendConfirmed() {
    if (!selectedCase) return;
    setError(null);
    setStatusMessage(null);
    try {
      const amended = await amendConfirmedCase(selectedCase.id, {
        platform: editPlatform,
        jurisdiction_state: editJurisdiction.trim() || null,
        summary_title: editTitle.trim() || null,
        details: buildEditedDetails(),
        amendment_reason: amendReason.trim(),
      });
      replaceCaseInList(amended);
      setAmendReason("");
      setStatusMessage(`Amended ${amended.case_code} and recorded timeline audit event.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to amend confirmed case");
    }
  }

  async function handleUploadEvidence(e: FormEvent) {
    e.preventDefault();
    if (!selectedCase || !evidenceFile) return;
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await uploadEvidenceFile(
        selectedCase.id,
        evidenceCategory,
        evidenceFile,
        evidenceNote
      );
      replaceCaseInList(updated);
      setEvidenceFile(null);
      setEvidenceNote("");
      setStatusMessage("Evidence uploaded and checklist refreshed.");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Evidence upload failed");
    }
  }

  async function handleDeleteEvidence(evidenceId: string) {
    if (!selectedCase) return;
    setError(null);
    try {
      const updated = await deleteEvidenceFile(selectedCase.id, evidenceId);
      replaceCaseInList(updated);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete evidence");
    }
  }

  async function handleAppendMilestone(e: FormEvent) {
    e.preventDefault();
    if (!selectedCase) return;
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await appendMilestone(selectedCase.id, {
        event_type: milestoneType,
        title: milestoneTitle.trim(),
        notes: milestoneNotes.trim() || null,
        external_reference_id: milestoneRef.trim() || null,
        linked_evidence_ids: milestoneEvidenceIds.length > 0 ? milestoneEvidenceIds : null,
      });
      replaceCaseInList(updated);
      setMilestoneTitle("");
      setMilestoneRef("");
      setMilestoneNotes("");
      setMilestoneEvidenceIds([]);
      setStatusMessage("Timeline event appended.");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to add timeline milestone");
    }
  }

  function toggleMilestoneEvidence(evidenceId: string) {
    setMilestoneEvidenceIds((prev) =>
      prev.includes(evidenceId) ? prev.filter((id) => id !== evidenceId) : [...prev, evidenceId]
    );
  }

  async function handleDeleteCase(caseId: string) {
    setError(null);
    setStatusMessage(null);
    try {
      await deleteCase(caseId);
      const remaining = cases.filter((c) => c.id !== caseId);
      setCases(remaining);
      setSelectedCaseId(remaining[0]?.id ?? null);
      setStatusMessage("Case and stored evidence deleted.");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete case");
    }
  }

  function focusSection(sectionId: string) {
    window.setTimeout(() => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        el.focus({ preventScroll: true });
      }
    }, 50);
  }

  function navigateToScreen(nextCaseId: string | null, nextSectionId: string) {
    if (selectedCaseId !== nextCaseId || currentSectionId !== nextSectionId) {
      setNavHistory((prev) => [...prev, { caseId: selectedCaseId, sectionId: currentSectionId }]);
    }
    if (selectedCaseId !== nextCaseId || nextSectionId !== "evidence-checklist-section") {
      setHighlightMissingEvidence(false);
    }
    setSelectedCaseId(nextCaseId);
    setCurrentSectionId(nextSectionId);
    focusSection(nextSectionId);
  }

  function focusEditableField(caseData: GrievanceCase, fieldElementId: string, label: string) {
    if (selectedCase?.id !== caseData.id || currentSectionId !== "case-review-section") {
      navigateToScreen(caseData.id, "case-review-section");
    }
    focusSection(fieldElementId);
    if (caseData.status !== "draft") {
      setStatusMessage(
        `Focused ${label}. Because ${caseData.case_code} is already confirmed, saving changes requires entering an amendment reason below and clicking "Amend Confirmed Case".`
      );
    } else {
      setStatusMessage(`Focused ${label} on ${caseData.case_code}. Update it manually and click Save Draft.`);
    }
  }

  async function handleVoiceCommand(command: VoiceCommandDefinition, spokenPhrase?: string) {
    setError(null);
    const activeOrFirst = selectedCase ?? cases[0] ?? null;

    switch (command.id) {
      case "go_home":
        navigateToScreen(selectedCase?.id ?? null, "home-section");
        setStatusMessage("Returned to the home overview.");
        return;

      case "show_cases":
        navigateToScreen(selectedCase?.id ?? null, "cases-list-section");
        setStatusMessage(
          cases.length === 0
            ? "Your case wallet is empty. Say \"Start a new complaint\" or click Start Recording to begin."
            : `Showing your ${cases.length} local wallet ${cases.length === 1 ? "case" : "cases"}.`
        );
        return;

      case "open_latest_case": {
        if (cases.length === 0) {
          setStatusMessage(
            "No cases exist in your wallet yet. Say \"Start a new complaint\" or click Start Recording to create one."
          );
          return;
        }
        const unsaved = clarificationRef.current?.getUnsavedReason();
        if (selectedCase && selectedCase.id !== cases[0].id && unsaved) {
          setError(`${unsaved} Save or discard your current clarification work before switching cases.`);
          return;
        }
        navigateToScreen(cases[0].id, "case-review-section");
        setStatusMessage(`Opened latest case ${cases[0].case_code}.`);
        return;
      }

      case "start_new_complaint": {
        if (voiceRecorderRef.current?.isBusy()) {
          setError("Stop the active recording or wait for upload to finish before starting a new complaint.");
          return;
        }
        const unsavedClarification = selectedCase ? clarificationRef.current?.getUnsavedReason() : null;
        if (unsavedClarification) {
          setError(`${unsavedClarification} Finish or discard it before starting a new complaint.`);
          return;
        }
        navigateToScreen(null, "voice-recorder-section");
        setStatusMessage("Ready to start a new complaint. Say \"Start recording\" or click Start Recording.");
        return;
      }

      case "go_back": {
        if (navHistory.length === 0) {
          setStatusMessage("Already at the initial screen (no earlier navigation history).");
          return;
        }
        const prev = navHistory[navHistory.length - 1];
        const unsavedClarification =
          selectedCase && prev.caseId !== selectedCase.id
            ? clarificationRef.current?.getUnsavedReason()
            : null;
        if (unsavedClarification) {
          setError(`${unsavedClarification} Finish or discard it before leaving this case.`);
          return;
        }
        setNavHistory((list) => list.slice(0, -1));
        setSelectedCaseId(prev.caseId);
        setCurrentSectionId(prev.sectionId);
        focusSection(prev.sectionId);
        setStatusMessage("Returned to previous screen.");
        return;
      }

      case "help_me":
        voiceNavRef.current?.openHelp();
        return;

      case "start_recording": {
        const clarifState = clarificationRef.current?.getRecordingEligibility();
        const decision = selectRecordingContext({
          hasSelectedCase: Boolean(selectedCase),
          caseCode: selectedCase?.case_code ?? null,
          caseStatus: selectedCase?.status ?? null,
          currentSectionId,
          clarificationOpen: clarifState?.open ?? false,
          clarificationHasActiveQuestion: clarifState?.hasQuestion ?? false,
          clarificationQuestionLabel: clarifState?.questionLabel ?? null,
          clarificationQuestionIsConflict: clarifState?.isConflict ?? false,
          activeMicOwner,
          caseRecorderBusy: voiceRecorderRef.current?.isBusy() ?? false,
          clarificationRecorderBusy: clarifState?.busy ?? false,
        });

        if (decision.target === "blocked") {
          setError(decision.reason);
          voiceNavRef.current?.reportFeedback("mic_error", decision.reason);
          return;
        }

        if (decision.target === "clarification_recorder") {
          focusSection("clarification-section");
          const started = await clarificationRef.current?.startAnswerRecording();
          if (started) {
            setStatusMessage(decision.announcement);
          } else {
            voiceNavRef.current?.reportFeedback(
              "mic_error",
              "Could not start clarification recording. You can still type your answer or use the manual button."
            );
          }
          return;
        }

        focusSection("voice-recorder-section");
        const started = await voiceRecorderRef.current?.startRecording();
        if (started) {
          setStatusMessage(decision.announcement);
        } else {
          voiceNavRef.current?.reportFeedback(
            "mic_error",
            "Could not start voice recording. Check microphone release or click Start Recording manually."
          );
        }
        return;
      }

      case "show_recordings":
        if (!activeOrFirst) {
          navigateToScreen(null, "voice-recorder-section");
          setStatusMessage("No case is open yet. Record or create a draft case first.");
          return;
        }
        navigateToScreen(activeOrFirst.id, "saved-recordings-section");
        setStatusMessage(
          activeOrFirst.voice_recordings.length === 0
            ? `${activeOrFirst.case_code} has no saved recordings yet.`
            : `Showing ${activeOrFirst.voice_recordings.length} saved recording(s) on ${activeOrFirst.case_code}.`
        );
        return;

      case "repeat_question":
        if (!activeOrFirst) {
          setStatusMessage("No active case selected to repeat a clarification question.");
          return;
        }
        if (selectedCase?.id !== activeOrFirst.id) {
          navigateToScreen(activeOrFirst.id, "clarification-section");
        } else {
          setCurrentSectionId("clarification-section");
          focusSection("clarification-section");
        }
        setRepeatQuestionTrigger((n) => n + 1);
        return;

      case "skip_question": {
        if (!activeOrFirst) {
          setStatusMessage("No active case selected for clarification questions.");
          return;
        }
        if (selectedCase?.id !== activeOrFirst.id) {
          navigateToScreen(activeOrFirst.id, "clarification-section");
        } else {
          setCurrentSectionId("clarification-section");
          focusSection("clarification-section");
        }
        const normalizedSpoken = spokenPhrase ? normalizeSpeechCommand(spokenPhrase) : "";
        const isIdkAlias =
          normalizedSpoken === "i don't know" || normalizedSpoken === "i do not know";
        clarificationRef.current?.skipCurrentQuestion(isIdkAlias);
        return;
      }

      case "change_previous_answer":
        if (!activeOrFirst) {
          setStatusMessage("No active case selected to revisit a previous answer.");
          return;
        }
        if (selectedCase?.id !== activeOrFirst.id) {
          navigateToScreen(activeOrFirst.id, "clarification-section");
        } else {
          setCurrentSectionId("clarification-section");
          focusSection("clarification-section");
        }
        clarificationRef.current?.changePreviousAnswer();
        return;

      case "finish_answering":
        if (!activeOrFirst) {
          setStatusMessage("No active case clarification session.");
          return;
        }
        clarificationRef.current?.finishAnswering();
        if (!clarificationRef.current?.getUnsavedReason()) {
          navigateToScreen(
            activeOrFirst.id,
            activeOrFirst.status === "draft" ? "pre-confirmation-summary" : "case-review-section"
          );
        }
        return;

      case "show_case":
        if (!activeOrFirst) {
          setStatusMessage("No cases exist yet. Start a new complaint first.");
          return;
        }
        navigateToScreen(activeOrFirst.id, "case-review-section");
        return;

      case "show_case_timeline":
        if (!activeOrFirst) {
          setStatusMessage("No cases exist yet to view a timeline.");
          return;
        }
        navigateToScreen(activeOrFirst.id, "case-timeline-section");
        setStatusMessage(
          `Showing ${activeOrFirst.timeline.length} timeline event(s) for ${activeOrFirst.case_code}.`
        );
        return;

      case "show_evidence_checklist":
        if (!activeOrFirst) {
          setStatusMessage("No cases exist yet. Start a new complaint first.");
          return;
        }
        setHighlightMissingEvidence(false);
        navigateToScreen(activeOrFirst.id, "evidence-checklist-section");
        return;

      case "show_missing_evidence":
        if (!activeOrFirst) {
          setStatusMessage("No cases exist yet. Create or open a case to check missing evidence.");
          return;
        }
        setHighlightMissingEvidence(true);
        navigateToScreen(activeOrFirst.id, "evidence-checklist-section");
        setStatusMessage(summarizeMissingEvidence(activeOrFirst));
        return;

      case "add_evidence":
        if (!activeOrFirst) {
          setStatusMessage("Create or open a case first before adding evidence files.");
          return;
        }
        navigateToScreen(activeOrFirst.id, "evidence-upload-form");
        focusSection("evidence-category-select");
        setStatusMessage(
          "Evidence upload form focused. Browser security requires clicking Choose File manually, then click Upload Evidence."
        );
        return;

      case "add_voice_note":
        navigateToScreen(selectedCase?.id ?? null, "voice-recorder-section");
        setStatusMessage(
          "Opened the voice recorder without starting the microphone. Say \"Start recording\" or click Start Recording when ready."
        );
        return;

      case "review_details":
        if (!activeOrFirst) {
          setStatusMessage("No cases exist yet to review.");
          return;
        }
        navigateToScreen(
          activeOrFirst.id,
          activeOrFirst.status === "draft" ? "pre-confirmation-summary" : "case-review-section"
        );
        return;

      case "correct_amount":
        if (!activeOrFirst) {
          setStatusMessage("No active case selected to edit the amount.");
          return;
        }
        focusEditableField(activeOrFirst, "field-discrepancy_amount_inr", "Disputed Amount");
        return;

      case "change_platform":
        if (!activeOrFirst) {
          setStatusMessage("No active case selected to change the platform.");
          return;
        }
        focusEditableField(activeOrFirst, "field-platform", "Platform");
        return;

      case "change_payment_period":
        if (!activeOrFirst) {
          setStatusMessage("No active case selected to change the payment period.");
          return;
        }
        focusEditableField(activeOrFirst, "field-payout_cycle_raw", "Payout Period");
        return;

      case "show_missing_information":
        if (!activeOrFirst) {
          setStatusMessage("No cases exist yet. Start a new complaint or open a case first.");
          return;
        }
        navigateToScreen(
          activeOrFirst.id,
          activeOrFirst.status === "draft" ? "clarification-section" : "case-review-section"
        );
        setStatusMessage(summarizeMissingCaseInformation(activeOrFirst));
        return;

      case "confirm_case_details":
        if (!activeOrFirst) {
          setError("No active case selected to confirm.");
          return;
        }
        if (activeOrFirst.status !== "draft") {
          setStatusMessage(`Case ${activeOrFirst.case_code} is already confirmed.`);
          return;
        }
        if (selectedCase?.id !== activeOrFirst.id) {
          navigateToScreen(activeOrFirst.id, "case-review-section");
        }
        // Sensitive action: NEVER confirm automatically; open explicit button prompt.
        setPendingSensitiveAction({
          type: "confirm_case_details",
          caseId: activeOrFirst.id,
          caseCode: activeOrFirst.case_code,
        });
        return;

      case "delete_recording": {
        const targetCase = activeOrFirst;
        const recs = [...(targetCase?.voice_recordings ?? [])].sort(
          (a, b) => b.recording_order - a.recording_order
        );
        if (!targetCase || recs.length === 0) {
          setError("No saved voice recording on the active case to delete.");
          return;
        }
        // Sensitive action: NEVER delete automatically; open explicit button prompt naming exact recording.
        setPendingSensitiveAction({
          type: "delete_recording",
          caseId: targetCase.id,
          caseCode: targetCase.case_code,
          recording: recs[0],
        });
        return;
      }

      case "stop_listening":
        await voiceNavRef.current?.stopListening();
        return;

      case "turn_off_voice_navigation":
        await voiceNavRef.current?.optOut();
        setStatusMessage("Voice navigation turned off and ephemeral command state cleared.");
        return;

      case "show_privacy_information":
        voiceNavRef.current?.openPrivacyInfo();
        setStatusMessage("Opened voice navigation privacy information.");
        return;

      case "cancel_action": {
        if (pendingSensitiveAction) {
          setPendingSensitiveAction(null);
          setStatusMessage("Cancelled pending confirmation prompt without making changes.");
          return;
        }
        if (clarificationRef.current?.dismissUnsavedPrompt()) {
          setStatusMessage("Dismissed warning and kept your unsaved clarification work.");
          return;
        }
        if (voiceNavRef.current?.closeOverlays()) {
          setStatusMessage("Closed the open guide or privacy window.");
          return;
        }
        setStatusMessage("No open confirmation prompt or window to cancel.");
        return;
      }
    }
  }

  async function executePendingSensitiveAction() {
    if (!pendingSensitiveAction) return;
    const action = pendingSensitiveAction;
    setPendingSensitiveAction(null);

    if (action.type === "confirm_case_details") {
      await handleConfirmCase();
      return;
    }

    if (action.type === "delete_case") {
      await handleDeleteCase(action.caseId);
      return;
    }

    if (action.type === "delete_recording") {
      setError(null);
      setStatusMessage(null);
      try {
        const res = await deleteVoiceRecording(action.caseId, action.recording.id);
        replaceCaseInList(res.case);
        setStatusMessage(
          `Deleted Recording #${action.recording.recording_order} from ${action.caseCode}.`
        );
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to delete recording");
      }
    }
  }

  return (
    <main
      id="home-section"
      tabIndex={-1}
      className="mx-auto max-w-5xl p-4 sm:p-6 space-y-6 focus:outline-none"
    >
      <header className="border-b border-slate-300 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {capabilities?.app_name ?? "Worker Grievance Case Wallet"}
          </h1>
          <p className="text-sm text-slate-600">
            Phase 3: Voice-First Grievance Recording, Sarvam Transcription &amp; Evidence Wallet
          </p>
        </div>
        <div className="text-xs text-slate-700 space-y-1 text-right">
          <div>
            Health: {health ? `${health.status} (DB: ${health.database}, Storage: ${health.storage})` : "Checking..."}
          </div>
          <div>
            ASR: {capabilities?.asr.status_code ?? "..."} | LLM: {capabilities?.llm.status_code ?? "..."}
          </div>
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>
      )}
      {statusMessage && (
        <div role="status" aria-live="polite" className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
          {statusMessage}
        </div>
      )}

      <VoiceNavigationBar
        ref={voiceNavRef}
        micCoordinator={micCoordinator}
        activeMicOwner={activeMicOwner}
        screenContext={screenContext}
        onCommand={handleVoiceCommand}
      />

      {pendingSensitiveAction && (
        <div
          role="alertdialog"
          aria-modal="false"
          aria-label="Sensitive Action Explicit Confirmation"
          data-testid="sensitive-voice-action-dialog"
          className="rounded border-2 border-orange-500 bg-orange-50 p-4 space-y-2 text-xs text-orange-950"
        >
          <div className="text-sm font-semibold">
            {pendingSensitiveAction.type === "confirm_case_details"
              ? `Confirm Case Details for ${pendingSensitiveAction.caseCode}?`
              : pendingSensitiveAction.type === "delete_case"
              ? `Delete Case ${pendingSensitiveAction.caseCode} Permanently?`
              : `Delete Recording #${pendingSensitiveAction.recording.recording_order} from ${pendingSensitiveAction.caseCode}?`}
          </div>
          <p>
            {pendingSensitiveAction.type === "confirm_case_details"
              ? "Voice commands cannot finalize confirmation automatically. Click below only if you reviewed the summary and want to confirm these details locally."
              : pendingSensitiveAction.type === "delete_case"
              ? "Deleting a case permanently removes all saved details, evidence files, voice recordings, and timeline events for this case."
              : `Voice commands cannot delete recordings automatically. File: ${pendingSensitiveAction.recording.original_filename} (${pendingSensitiveAction.recording.measured_duration_sec.toFixed(1)}s).`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={executePendingSensitiveAction}
              className={`rounded px-3 py-1.5 font-medium text-white ${
                pendingSensitiveAction.type === "confirm_case_details"
                  ? "bg-emerald-700 hover:bg-emerald-800"
                  : "bg-red-700 hover:bg-red-800"
              }`}
            >
              {pendingSensitiveAction.type === "confirm_case_details"
                ? "Confirm Case Details Now"
                : pendingSensitiveAction.type === "delete_case"
                ? "Delete Case Permanently"
                : "Delete Recording Permanently"}
            </button>
            <button
              type="button"
              onClick={() => setPendingSensitiveAction(null)}
              className="rounded border border-slate-400 bg-white px-3 py-1.5 text-slate-900"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="space-y-4">
          <form onSubmit={handleCreateDraft} className="rounded border border-slate-300 bg-white p-4 space-y-3">
            <h2 className="font-semibold">New Payment Discrepancy (Draft)</h2>
            <p className="text-xs text-slate-600">Leave unknown fields blank — they remain null.</p>
            <label className="block text-xs font-medium">
              Platform
              <select
                value={newPlatform}
                onChange={(e) => setNewPlatform(e.target.value as PlatformName)}
                className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
              >
                <option value="swiggy">Swiggy</option>
                <option value="zomato">Zomato</option>
                <option value="rapido">Rapido</option>
                <option value="uber">Uber</option>
                <option value="other">Other</option>
              </select>
            </label>
            <input
              type="text"
              placeholder="Summary title (optional)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full rounded border border-slate-300 p-1.5 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="City (optional)"
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                className="rounded border border-slate-300 p-1.5 text-sm"
              />
              <input
                type="text"
                placeholder="Payout cycle"
                value={newCycleRaw}
                onChange={(e) => setNewCycleRaw(e.target.value)}
                className="rounded border border-slate-300 p-1.5 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0"
                step="any"
                placeholder="Expected INR"
                value={newExpected}
                onChange={(e) => setNewExpected(e.target.value)}
                className="rounded border border-slate-300 p-1.5 text-sm"
              />
              <input
                type="number"
                min="0"
                step="any"
                placeholder="Received INR"
                value={newReceived}
                onChange={(e) => setNewReceived(e.target.value)}
                className="rounded border border-slate-300 p-1.5 text-sm"
              />
            </div>
            <input
              type="text"
              placeholder="Incentive scheme name (optional)"
              value={newScheme}
              onChange={(e) => setNewScheme(e.target.value)}
              className="w-full rounded border border-slate-300 p-1.5 text-sm"
            />
            <textarea
              placeholder="Describe the payment / incentive issue"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              rows={2}
              className="w-full rounded border border-slate-300 p-1.5 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded bg-slate-900 px-3 py-2 text-sm font-medium text-white"
            >
              Create Draft Case
            </button>
          </form>

          <div
            id="cases-list-section"
            tabIndex={-1}
            className="rounded border border-slate-300 bg-white p-4 space-y-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <h2 className="font-semibold">Local Wallet Cases ({cases.length})</h2>
            {cases.length === 0 ? (
              <p className="text-xs text-slate-600">No cases yet. Create a draft above.</p>
            ) : (
              <ul className="space-y-2">
                {cases.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => navigateToScreen(c.id, "case-review-section")}
                      className={`w-full text-left rounded border p-2 text-xs ${
                        selectedCase?.id === c.id
                          ? "border-slate-900 bg-slate-100"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="font-semibold flex justify-between">
                        <span>{c.case_code}</span>
                        <span className="uppercase">{c.status}</span>
                      </div>
                      <div className="text-slate-700 capitalize">{c.platform} &middot; {c.summary_title ?? "Untitled"}</div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="lg:col-span-2 space-y-4">
          <VoiceRecorderPanel
            ref={voiceRecorderRef}
            capabilities={capabilities}
            selectedCase={selectedCase}
            micCoordinator={micCoordinator}
            activeMicOwner={activeMicOwner}
            onEnsureDraftCase={handleEnsureVoiceDraftCase}
            onCaseUpdated={replaceCaseInList}
            onClearGlobalMessages={() => {
              setError(null);
              setStatusMessage(null);
            }}
          />

          {!selectedCase ? (
            <div className="rounded border border-slate-300 bg-white p-6 text-sm text-slate-600">
              Select or create a Payment / Incentive Discrepancy case to review details, upload evidence,
              check verified routing, and track its timeline.
            </div>
          ) : (
            <>
              <ClarificationPanel
                ref={clarificationRef}
                capabilities={capabilities}
                selectedCase={selectedCase}
                micCoordinator={micCoordinator}
                activeMicOwner={activeMicOwner}
                repeatQuestionTrigger={repeatQuestionTrigger}
                onCaseUpdated={replaceCaseInList}
                onProceedToReview={() => {
                  navigateToScreen(selectedCase.id, "case-review-section");
                }}
              />

              <div
                id="case-review-section"
                tabIndex={-1}
                className="rounded border border-slate-300 bg-white p-4 space-y-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                  <div>
                    <h2 className="text-lg font-semibold flex flex-wrap items-center gap-2">
                      <span>{selectedCase.case_code}</span>
                      <span
                        data-testid="case-status-badge"
                        className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${
                          selectedCase.status === "draft"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-emerald-100 text-emerald-900"
                        }`}
                      >
                        {selectedCase.status}
                      </span>
                    </h2>
                    <p className="text-xs text-slate-600">
                      {selectedCase.confirmed_at
                        ? `Worker confirmed locally on ${new Date(selectedCase.confirmed_at).toLocaleString()} (protected against silent AI overwrites).`
                        : "Draft state: review extracted/manual details, resolve any conflicts, and confirm explicitly."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingSensitiveAction({
                        type: "delete_case",
                        caseId: selectedCase.id,
                        caseCode: selectedCase.case_code,
                      })
                    }
                    className="rounded border border-red-300 px-2.5 py-1 text-xs text-red-700"
                  >
                    Delete Case
                  </button>
                </div>

                {selectedCase.status !== "draft" && (
                  <div
                    data-testid="confirmed-case-banner"
                    className="rounded border border-emerald-300 bg-emerald-50 p-2.5 text-xs text-emerald-950 space-y-0.5"
                  >
                    <div className="font-semibold">
                      Case Details Confirmed Locally ({selectedCase.status})
                    </div>
                    <div>
                      Confirmed facts are locked against automatic extraction overwrites. Later recordings
                      flag suggestions only; changes require the explicit &ldquo;Amend Confirmed Case&rdquo; action below.
                      {selectedCase.worker_confirmation_note
                        ? ` Note: "${selectedCase.worker_confirmation_note}"`
                        : ""}
                    </div>
                  </div>
                )}

                <ExtractionReviewSection
                  capabilities={capabilities}
                  selectedCase={selectedCase}
                  dismissedConflictKeys={dismissedConflicts}
                  onDismissConflict={(key) =>
                    setDismissedConflicts((prev) => ({ ...prev, [key]: true }))
                  }
                  onApplyConflict={handleApplyConflictResolution}
                />

                {(() => {
                  const recOrderById = recordingOrderMap(selectedCase.voice_recordings ?? []);
                  const rejectedByField = collectLatestRejectedClaims(
                    selectedCase.extraction_drafts ?? [],
                    selectedCase.voice_recordings ?? []
                  );
                  return (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <label className="block">
                          Platform
                          <select
                            id="field-platform"
                            value={editPlatform}
                            onChange={(e) => {
                              const next = e.target.value as PlatformName;
                              setEditPlatform(next);
                              setDraftProvenance((prev) => markFieldAsWorkerEdited(prev, "platform"));
                            }}
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm focus:ring-2 focus:ring-indigo-500"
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

                        <div className="block">
                          <span>Grievance Category</span>
                          <div className="mt-1 w-full rounded border border-slate-200 bg-slate-50 p-1.5 text-sm text-slate-800">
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

                        <label className="block">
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
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm focus:ring-2 focus:ring-indigo-500"
                          />
                          <FieldProvenanceHint
                            fieldName="discrepancy_amount_inr"
                            isEmpty={!editDiscrepancy.trim()}
                            provenance={draftProvenance.discrepancy_amount_inr}
                            rejectedClaim={rejectedByField.discrepancy_amount_inr}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block">
                          Currency
                          <input
                            type="text"
                            value={editCurrency}
                            onChange={(e) =>
                              editFieldWithProvenance("currency", setEditCurrency, e.target.value)
                            }
                            placeholder="e.g. INR, rupees (unknown if blank)"
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                          <FieldProvenanceHint
                            fieldName="currency"
                            isEmpty={!editCurrency.trim()}
                            provenance={draftProvenance.currency}
                            rejectedClaim={rejectedByField.currency}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block">
                          Payout Period
                          <input
                            id="field-payout_cycle_raw"
                            type="text"
                            value={editCycleRaw}
                            onChange={(e) =>
                              editFieldWithProvenance("payout_cycle_raw", setEditCycleRaw, e.target.value)
                            }
                            placeholder="Unknown"
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm focus:ring-2 focus:ring-indigo-500"
                          />
                          <FieldProvenanceHint
                            fieldName="payout_cycle_raw"
                            isEmpty={!editCycleRaw.trim()}
                            provenance={draftProvenance.payout_cycle_raw}
                            rejectedClaim={rejectedByField.payout_cycle_raw}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block">
                          Incentive Scheme
                          <input
                            type="text"
                            value={editScheme}
                            onChange={(e) =>
                              editFieldWithProvenance("incentive_scheme_name", setEditScheme, e.target.value)
                            }
                            placeholder="Unknown"
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                          <FieldProvenanceHint
                            fieldName="incentive_scheme_name"
                            isEmpty={!editScheme.trim()}
                            provenance={draftProvenance.incentive_scheme_name}
                            rejectedClaim={rejectedByField.incentive_scheme_name}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block">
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
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                          <FieldProvenanceHint
                            fieldName="expected_amount_inr"
                            isEmpty={!editExpected.trim()}
                            provenance={draftProvenance.expected_amount_inr}
                            rejectedClaim={rejectedByField.expected_amount_inr}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block">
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
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                          <FieldProvenanceHint
                            fieldName="received_amount_inr"
                            isEmpty={!editReceived.trim()}
                            provenance={draftProvenance.received_amount_inr}
                            rejectedClaim={rejectedByField.received_amount_inr}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block">
                          Work Completed Summary
                          <input
                            type="text"
                            value={editWorkCompleted}
                            onChange={(e) =>
                              editFieldWithProvenance("work_completed_summary", setEditWorkCompleted, e.target.value)
                            }
                            placeholder="Unknown"
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                          <FieldProvenanceHint
                            fieldName="work_completed_summary"
                            isEmpty={!editWorkCompleted.trim()}
                            provenance={draftProvenance.work_completed_summary}
                            rejectedClaim={rejectedByField.work_completed_summary}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block">
                          City / Work Zone
                          <input
                            type="text"
                            value={editCity}
                            onChange={(e) =>
                              editFieldWithProvenance("work_city", setEditCity, e.target.value)
                            }
                            placeholder="Unknown"
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                          <FieldProvenanceHint
                            fieldName="work_city"
                            isEmpty={!editCity.trim()}
                            provenance={draftProvenance.work_city}
                            rejectedClaim={rejectedByField.work_city}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block">
                          Previous Support Contacts
                          <input
                            type="text"
                            value={editSupportContact}
                            onChange={(e) =>
                              editFieldWithProvenance("support_contact_summary", setEditSupportContact, e.target.value)
                            }
                            placeholder="Unknown"
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                          <FieldProvenanceHint
                            fieldName="support_contact_summary"
                            isEmpty={!editSupportContact.trim()}
                            provenance={draftProvenance.support_contact_summary}
                            rejectedClaim={rejectedByField.support_contact_summary}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block">
                          Previous Ticket ID
                          <input
                            type="text"
                            value={editTicketId}
                            onChange={(e) =>
                              editFieldWithProvenance("prior_ticket_id", setEditTicketId, e.target.value)
                            }
                            placeholder="Unknown"
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                          <FieldProvenanceHint
                            fieldName="prior_ticket_id"
                            isEmpty={!editTicketId.trim()}
                            provenance={draftProvenance.prior_ticket_id}
                            rejectedClaim={rejectedByField.prior_ticket_id}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block sm:col-span-2">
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
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                          <FieldProvenanceHint
                            fieldName="support_response_summary"
                            isEmpty={!editSupportResponse.trim()}
                            provenance={draftProvenance.support_response_summary}
                            rejectedClaim={rejectedByField.support_response_summary}
                            recordingOrderById={recOrderById}
                          />
                        </label>

                        <label className="block">
                          Jurisdiction (blank = national)
                          <input
                            type="text"
                            value={editJurisdiction}
                            onChange={(e) => setEditJurisdiction(e.target.value)}
                            placeholder="national (or state name)"
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                        </label>

                        <label className="block">
                          Summary Title (optional)
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                          />
                        </label>
                      </div>

                      <label className="block text-xs">
                        Issue Description
                        <textarea
                          rows={2}
                          value={editDescription}
                          onChange={(e) =>
                            editFieldWithProvenance("issue_description", setEditDescription, e.target.value)
                          }
                          placeholder="Describe the payment or incentive discrepancy"
                          className="mt-1 w-full rounded border border-slate-300 p-1.5 text-sm"
                        />
                        <FieldProvenanceHint
                          fieldName="issue_description"
                          isEmpty={!editDescription.trim()}
                          provenance={draftProvenance.issue_description}
                          rejectedClaim={rejectedByField.issue_description}
                          recordingOrderById={recOrderById}
                        />
                      </label>
                    </>
                  );
                })()}

                {selectedCase.status === "draft" ? (
                  <div className="space-y-2.5 border-t pt-3">
                    <div
                      id="pre-confirmation-summary"
                      tabIndex={-1}
                      data-testid="pre-confirmation-summary"
                      className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs space-y-1 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <div className="font-semibold text-slate-900">
                        Case Summary Before Confirmation ({selectedCase.case_code})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] text-slate-700">
                        <div>Platform: <strong>{editPlatform}</strong></div>
                        <div>Category: <strong>{selectedCase.category}</strong></div>
                        <div>
                          Disputed amount:{" "}
                          <strong>
                            {editDiscrepancy.trim()
                              ? `${editDiscrepancy} ${editCurrency || "INR"}`
                              : "Unknown / null"}
                          </strong>
                        </div>
                        <div>Payout period: <strong>{editCycleRaw.trim() || "Unknown / null"}</strong></div>
                        <div>
                          Expected / Received:{" "}
                          <strong>
                            {editExpected.trim() || "Unknown"} / {editReceived.trim() || "Unknown"}
                          </strong>
                        </div>
                        <div>
                          Incentive scheme: <strong>{editScheme.trim() || "Unknown / null"}</strong>
                        </div>
                        <div>
                          Support contacts / Ticket:{" "}
                          <strong>
                            {editSupportContact.trim() || "Unknown"} ({editTicketId.trim() || "No ticket ID"})
                          </strong>
                        </div>
                        <div>
                          Work completed: <strong>{editWorkCompleted.trim() || "Unknown / null"}</strong>
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-700">
                        Issue: <strong>{editDescription.trim() || "Missing (required before confirmation)"}</strong>
                      </div>
                      <div className="text-[11px] text-slate-600 italic">
                        Confirming approves these details inside your local Grievance Wallet only &mdash; it
                        does NOT submit a complaint to any platform.
                      </div>
                    </div>

                    <input
                      type="text"
                      placeholder="Optional worker confirmation note"
                      value={confirmNote}
                      onChange={(e) => setConfirmNote(e.target.value)}
                      className="w-full rounded border border-slate-300 p-1.5 text-sm"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleSaveDraft}
                        className="rounded border border-slate-400 px-3 py-1.5 text-sm"
                      >
                        Save Draft
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmCase}
                        className="rounded bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-sm font-medium text-white"
                      >
                        Confirm Case Details
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 border-t pt-2">
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        placeholder="Amendment reason (required to edit confirmed facts)"
                        value={amendReason}
                        onChange={(e) => setAmendReason(e.target.value)}
                        className="flex-1 min-w-[200px] rounded border border-slate-300 p-1.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={handleAmendConfirmed}
                        className="rounded bg-slate-800 px-3 py-1.5 text-sm font-medium text-white"
                      >
                        Amend Confirmed Case
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div
                id="evidence-checklist-section"
                tabIndex={-1}
                className="rounded border border-slate-300 bg-white p-4 space-y-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <div className="flex justify-between items-center">
                  <h3 className="font-semibold">Payment Discrepancy Evidence Checklist</h3>
                  <span className="text-xs text-slate-600">
                    Essential: {selectedCase.evidence_checklist.essential_uploaded}/
                    {selectedCase.evidence_checklist.essential_total} &middot; Helpful:{" "}
                    {selectedCase.evidence_checklist.helpful_uploaded}/
                    {selectedCase.evidence_checklist.helpful_total}
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs">
                  {selectedCase.evidence_checklist.items.map((item) => (
                    <li
                      key={item.key}
                      className={`rounded border p-2 flex justify-between items-start gap-2 ${
                        highlightMissingEvidence && item.status === "missing"
                          ? "border-amber-400 bg-amber-50/70"
                          : "border-slate-200"
                      }`}
                    >
                      <div>
                        <span className="font-semibold">{item.label}</span>{" "}
                        <span className="uppercase text-[11px] text-slate-600">[{item.priority}]</span>
                        <div className="text-slate-600">{item.guidance}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          item.status === "uploaded"
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {item.status} ({item.uploaded_count})
                      </span>
                    </li>
                  ))}
                </ul>

                <form
                  id="evidence-upload-form"
                  tabIndex={-1}
                  onSubmit={handleUploadEvidence}
                  className="border-t pt-3 flex flex-wrap gap-2 items-center text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <select
                    id="evidence-category-select"
                    value={evidenceCategory}
                    onChange={(e) => setEvidenceCategory(e.target.value as EvidenceCategory)}
                    className="rounded border border-slate-300 p-1.5 focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="payout_summary">Payout summary</option>
                    <option value="incentive_offer">Incentive scheme / offer details</option>
                    <option value="order_or_trip_records">Relevant order or trip records</option>
                    <option value="support_communication">Previous support communication</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.pdf"
                    onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                    className="text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Note (optional)"
                    value={evidenceNote}
                    onChange={(e) => setEvidenceNote(e.target.value)}
                    className="rounded border border-slate-300 p-1.5 flex-1 min-w-[140px]"
                  />
                  <button
                    type="submit"
                    disabled={!evidenceFile}
                    className="rounded bg-slate-900 px-3 py-1.5 text-white disabled:bg-slate-300"
                  >
                    Upload Evidence
                  </button>
                </form>

                {selectedCase.evidence_items.length > 0 && (
                  <ul className="space-y-1 text-xs border-t pt-2">
                    {selectedCase.evidence_items.map((ev) => (
                      <li key={ev.id} className="flex justify-between items-center gap-2">
                        <span>
                          [{ev.evidence_category}] {ev.original_filename} ({Math.round(ev.size_bytes / 1024) || 1} KB)
                        </span>
                        <span className="flex gap-2">
                          <a
                            href={`/api/cases/${selectedCase.id}/evidence/${ev.id}/file`}
                            className="underline text-slate-700"
                          >
                            Download
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDeleteEvidence(ev.id)}
                            className="text-red-700 underline"
                          >
                            Delete
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded border border-slate-300 bg-white p-4 space-y-3">
                <div className="flex justify-between items-center">
                  <h3 className="font-semibold">Verified Grievance Routing</h3>
                  <span className="text-xs font-medium">
                    {selectedCase.routing.status_message}
                  </span>
                </div>

                {selectedCase.routing.route_status === "requires_verification" && (
                  <div className="rounded border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                    <div className="font-semibold">Route requires verification</div>
                    <div>{selectedCase.routing.reason}</div>
                  </div>
                )}

                {[...selectedCase.routing.platform_channels, ...selectedCase.routing.statutory_channels].map(
                  (ch) => (
                    <div key={ch.id} className="rounded border border-slate-200 p-2.5 text-xs space-y-1">
                      <div className="font-semibold">
                        [{ch.tier}] {ch.channel_name}
                      </div>
                      <div>
                        Contact: <code>{ch.contact_value}</code>
                      </div>
                      <div className="text-slate-700">{ch.instructions}</div>
                      <div className="text-slate-600">
                        Source scope: {ch.what_source_confirms}
                      </div>
                      <div className="text-slate-500">
                        Verified: {ch.last_verified_at} &middot; Source:{" "}
                        <a href={ch.source_url} target="_blank" rel="noreferrer" className="underline">
                          {ch.source_url}
                        </a>
                      </div>
                      <div className="text-slate-500 italic">{ch.disclaimer_text}</div>
                    </div>
                  )
                )}
              </div>

              <div
                id="case-timeline-section"
                tabIndex={-1}
                className="rounded border border-slate-300 bg-white p-4 space-y-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <h3 className="font-semibold">Append-Only Case Timeline ({selectedCase.timeline.length})</h3>
                <ul className="space-y-1.5 text-xs">
                  {selectedCase.timeline.map((ev) => {
                    const linkedNames = (ev.linked_evidence_ids ?? [])
                      .map((eid) => selectedCase.evidence_items.find((item) => item.id === eid)?.original_filename ?? eid);
                    return (
                      <li key={ev.id} className="border-l-2 border-slate-400 pl-2.5">
                        <div className="font-medium flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              ev.event_source === "system"
                                ? "bg-slate-200 text-slate-800"
                                : "bg-blue-100 text-blue-900"
                            }`}
                          >
                            {ev.event_source === "system" ? "System-recorded" : "Worker-reported"}
                          </span>
                          <span>{ev.title}</span>
                          <span className="text-slate-500">({ev.event_type})</span>
                        </div>
                        {ev.event_type === "worker_reported_submission" && (
                          <div className="text-amber-800">
                            Self-reported by worker without attached proof; does not confirm platform receipt or acknowledgement.
                          </div>
                        )}
                        {ev.event_type === "evidence_backed_submission" && (
                          <div className="text-slate-700">
                            Worker submission backed by uploaded evidence; does not confirm platform acknowledgement.
                          </div>
                        )}
                        {ev.notes && <div className="text-slate-700">{ev.notes}</div>}
                        {ev.external_reference_id && (
                          <div className="text-slate-700">Ref ID: {ev.external_reference_id}</div>
                        )}
                        {linkedNames.length > 0 && (
                          <div className="text-slate-700">Linked evidence: {linkedNames.join(", ")}</div>
                        )}
                        <div className="text-slate-500">{new Date(ev.created_at).toLocaleString()}</div>
                      </li>
                    );
                  })}
                </ul>

                <form onSubmit={handleAppendMilestone} className="border-t pt-3 space-y-2 text-xs">
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={milestoneType}
                      onChange={(e) => setMilestoneType(e.target.value as typeof milestoneType)}
                      className="rounded border border-slate-300 p-1.5"
                    >
                      <option value="worker_reported_submission">
                        Worker-reported submission (unverified)
                      </option>
                      <option value="evidence_backed_submission">
                        Submission supported by recorded evidence
                      </option>
                      <option value="platform_acknowledgement_reported">
                        Worker-reported platform acknowledgement
                      </option>
                      <option value="platform_response_reported">Worker-reported platform response</option>
                      <option value="escalation_reported">Worker-reported escalation</option>
                      <option value="closed">Case closed</option>
                      <option value="note_added">Worker note</option>
                    </select>
                    <input
                      type="text"
                      required
                      placeholder="Milestone title"
                      value={milestoneTitle}
                      onChange={(e) => setMilestoneTitle(e.target.value)}
                      className="rounded border border-slate-300 p-1.5 flex-1 min-w-[160px]"
                    />
                    <input
                      type="text"
                      placeholder="Ticket/Ref ID (optional)"
                      value={milestoneRef}
                      onChange={(e) => setMilestoneRef(e.target.value)}
                      className="rounded border border-slate-300 p-1.5"
                    />
                    <input
                      type="text"
                      placeholder="Notes (optional)"
                      value={milestoneNotes}
                      onChange={(e) => setMilestoneNotes(e.target.value)}
                      className="rounded border border-slate-300 p-1.5 flex-1 min-w-[140px]"
                    />
                    <button type="submit" className="rounded bg-slate-900 px-3 py-1.5 text-white">
                      Log Event
                    </button>
                  </div>

                  {selectedCase.evidence_items.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-slate-700">
                      <span>Link uploaded evidence:</span>
                      {selectedCase.evidence_items.map((ev) => (
                        <label key={ev.id} className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={milestoneEvidenceIds.includes(ev.id)}
                            onChange={() => toggleMilestoneEvidence(ev.id)}
                          />
                          <span>{ev.original_filename}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </form>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

export default App;
