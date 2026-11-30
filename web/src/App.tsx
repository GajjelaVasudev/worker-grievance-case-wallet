import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  amendConfirmedCase,
  appendMilestone,
  AppendMilestonePayload,
  CapabilitiesResponse,
  confirmCase,
  ConflictSuggestion,
  createPaymentCase,
  deleteCase,
  deleteEvidenceFile,
  deleteVoiceRecording,
  EvidenceCategory,
  EvidenceItem,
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
import { CaseDetailsTimelineView } from "./components/CaseDetailsTimelineView";
import { CaseReviewView } from "./components/CaseReviewView";
import { ClarificationPanel, type ClarificationPanelHandle } from "./components/ClarificationPanel";
import { EvidenceWalletView } from "./components/EvidenceWalletView";
import { HelpView } from "./components/HelpView";
import { HomeView } from "./components/HomeView";
import { MyCasesView } from "./components/MyCasesView";
import { RecordOutcomeView } from "./components/RecordOutcomeView";
import { RecordSubmissionView } from "./components/RecordSubmissionView";
import { RoutingNextStepsView } from "./components/RoutingNextStepsView";
import { VoiceNavigationBar, type VoiceNavigationBarHandle } from "./components/VoiceNavigationBar";
import { VoiceRecorderPanel, type VoiceRecorderPanelHandle } from "./components/VoiceRecorderPanel";
import {
  ArrowBackIcon,
  FolderIcon,
  HelpIcon,
  HomeIcon,
  ShieldIcon,
  SparklesIcon,
  WalletIcon,
} from "./components/ui/Icons";
import { ConfirmationSheet, NoticeBanner, StatusPill } from "./components/ui/LilacPrimitives";
import { usePwaLifecycle } from "./pwa/usePwaLifecycle";
import {
  resolveConflictIntoDetails,
  sanitizeProvenanceMap,
} from "./voice/extractionHelpers";
import {
  applyMissingDetailValueToPayload,
  parseOrderIdsInput,
} from "./voice/fieldDictation";
import { isPostSubmissionActiveStatus } from "./voice/postSubmissionHelpers";
import { createMicCoordinator, type MicOwner } from "./voice/micCoordinator";
import { normalizeSpeechCommand, type VoiceCommandDefinition } from "./voice/voiceCommands";
import { deriveOnboardingScreenContext } from "./voice/voiceOnboarding";
import {
  selectRecordingContext,
  summarizeMissingCaseInformation,
  summarizeMissingEvidence,
} from "./voice/voiceWorkflowHelpers";
import {
  type AppView,
  buildLocationSearchForState,
  createSingleFlightLock,
  type NavigationEntry,
  parseNavigationFromLocationSearch,
  resolveDefaultSectionForView,
  shouldNavigateAfterConfirmation,
  VIEW_TITLES,
} from "./voice/workflowNavigation";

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
  const [casesLoading, setCasesLoading] = useState(true);
  const [casesLoadError, setCasesLoadError] = useState<string | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<AppView>("home");
  const [topicPrompt, setTopicPrompt] = useState<string | null>(null);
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
  const [editOrderIds, setEditOrderIds] = useState("");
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

  // Post-Submission Routing & Timeline Milestone State
  const [submissionChannelHint, setSubmissionChannelHint] = useState<string | null>(null);
  const milestoneLockRef = useRef(createSingleFlightLock());
  const [submittingMilestone, setSubmittingMilestone] = useState(false);

  // Opt-In Voice Navigation, App Screen History, and Shared Microphone Coordinator
  const micCoordinator = useMemo(() => createMicCoordinator(), []);
  const voiceNavRef = useRef<VoiceNavigationBarHandle | null>(null);
  const voiceRecorderRef = useRef<VoiceRecorderPanelHandle | null>(null);
  const clarificationRef = useRef<ClarificationPanelHandle | null>(null);
  const [activeMicOwner, setActiveMicOwner] = useState<MicOwner>("none");
  const [currentSectionId, setCurrentSectionId] = useState<string>("home-section");
  const [navHistory, setNavHistory] = useState<NavigationEntry[]>([]);
  const casesRef = useRef<GrievanceCase[]>([]);
  casesRef.current = cases;
  const activeViewRef = useRef<AppView>("home");
  activeViewRef.current = activeView;
  const selectedCaseIdRef = useRef<string | null>(null);
  selectedCaseIdRef.current = selectedCaseId;
  const currentSectionIdRef = useRef<string>("home-section");
  currentSectionIdRef.current = currentSectionId;

  const confirmLockRef = useRef(createSingleFlightLock());
  const createDraftLockRef = useRef(createSingleFlightLock());
  const ensureDraftPromiseRef = useRef<Promise<GrievanceCase> | null>(null);
  const executingSensitiveRef = useRef(false);
  const [confirmingCase, setConfirmingCase] = useState(false);
  const [executingSensitiveAction, setExecutingSensitiveAction] = useState(false);
  const [repeatQuestionTrigger, setRepeatQuestionTrigger] = useState(0);
  const [autoStartRecorderToken, setAutoStartRecorderToken] = useState(0);
  const [autoStartClarifToken, setAutoStartClarifToken] = useState(0);
  const [highlightMissingEvidence, setHighlightMissingEvidence] = useState(false);
  const [pendingSensitiveAction, setPendingSensitiveAction] = useState<
    | { type: "confirm_case_details"; caseId: string; caseCode: string }
    | { type: "delete_recording"; caseId: string; caseCode: string; recording: VoiceRecording }
    | { type: "delete_case"; caseId: string; caseCode: string }
    | { type: "delete_evidence"; caseId: string; caseCode: string; evidence: EvidenceItem }
    | null
  >(null);

  const selectedCase = cases.find((item) => item.id === selectedCaseId) ?? null;
  const screenContext = deriveOnboardingScreenContext({
    hasSelectedCase: Boolean(selectedCase),
    currentSectionId,
  });

  const isBusyRecording =
    activeMicOwner === "case_recorder" || activeMicOwner === "clarification_recorder";
  const pwa = usePwaLifecycle(isBusyRecording);

  useEffect(() => {
    return micCoordinator.subscribe((owner) => {
      setActiveMicOwner(owner);
    });
  }, [micCoordinator]);

  useEffect(() => {
    if (!pendingSensitiveAction) return;
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === "Escape" && !executingSensitiveRef.current) {
        setPendingSensitiveAction(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingSensitiveAction]);

  const loadInitialData = useCallback(() => {
    setCasesLoading(true);
    setCasesLoadError(null);
    Promise.all([fetchHealth(), fetchCapabilities(), listCases()])
      .then(([healthData, capData, caseList]) => {
        setHealth(healthData);
        setCapabilities(capData);
        setCases(caseList);

        const search = typeof window !== "undefined" ? window.location.search : "";
        const resolved = parseNavigationFromLocationSearch(search, caseList);
        const targetView = search ? resolved.view : activeViewRef.current;
        const targetCaseId = search
          ? resolved.caseId
          : selectedCaseIdRef.current && caseList.some((c) => c.id === selectedCaseIdRef.current)
          ? selectedCaseIdRef.current
          : resolved.caseId;
        const targetSection = search
          ? resolved.sectionId
          : resolveDefaultSectionForView(targetView);

        setActiveView(targetView);
        setSelectedCaseId(targetCaseId);
        setCurrentSectionId(targetSection);
        if (typeof window !== "undefined") {
          const nextSearch = buildLocationSearchForState({
            view: targetView,
            caseId: targetCaseId,
          });
          window.history.replaceState(
            { view: targetView, caseId: targetCaseId, sectionId: targetSection } satisfies NavigationEntry,
            "",
            `${window.location.pathname}${nextSearch}${window.location.hash}`
          );
        }
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : "Failed to initialize application";
        setCasesLoadError(msg);
        setError(msg);
      })
      .finally(() => {
        setCasesLoading(false);
      });
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    function handlePopState(ev: PopStateEvent) {
      const stateCandidate = ev.state as Partial<NavigationEntry> | null;
      const fromUrl = parseNavigationFromLocationSearch(
        window.location.search,
        casesRef.current
      );
      const targetView: AppView = stateCandidate?.view ?? fromUrl.view;
      const candidateCaseId =
        stateCandidate && "caseId" in stateCandidate ? (stateCandidate.caseId ?? null) : fromUrl.caseId;
      const resolvedCaseId =
        candidateCaseId && casesRef.current.some((c) => c.id === candidateCaseId)
          ? candidateCaseId
          : fromUrl.caseId;
      const targetSection =
        stateCandidate?.sectionId ?? resolveDefaultSectionForView(targetView);

      const unsavedClarification =
        selectedCaseIdRef.current && resolvedCaseId !== selectedCaseIdRef.current
          ? clarificationRef.current?.getUnsavedReason()
          : null;
      if (unsavedClarification) {
        setError(`${unsavedClarification} Finish or discard it before leaving this case.`);
        const currentSearch = buildLocationSearchForState({
          view: activeViewRef.current,
          caseId: selectedCaseIdRef.current,
        });
        window.history.pushState(
          {
            view: activeViewRef.current,
            caseId: selectedCaseIdRef.current,
            sectionId: currentSectionIdRef.current,
          } satisfies NavigationEntry,
          "",
          `${window.location.pathname}${currentSearch}${window.location.hash}`
        );
        return;
      }

      if (
        resolvedCaseId !== selectedCaseIdRef.current ||
        targetSection !== "evidence-checklist-section"
      ) {
        setHighlightMissingEvidence(false);
      }
      setActiveView(targetView);
      setSelectedCaseId(resolvedCaseId);
      setCurrentSectionId(targetSection);
      setNavHistory((prev) => (prev.length > 0 ? prev.slice(0, -1) : prev));
      focusSection(targetSection);
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    setSubmissionChannelHint(null);
    setDismissedConflicts({});
  }, [selectedCase?.id]);

  useEffect(() => {
    if (!selectedCase) return;
    const active =
      selectedCase.confirmed_details ??
      selectedCase.draft_details ??
      emptyDetails(selectedCase.platform);
    setEditPlatform(selectedCase.platform);
    setEditJurisdiction(selectedCase.jurisdiction_state ?? "");
    setEditTitle(selectedCase.summary_title ?? "");
    setEditCity(active.work_city ?? "");
    setEditCycleRaw(active.payout_cycle_raw ?? "");
    setEditScheme(active.incentive_scheme_name ?? "");
    setEditExpected(active.expected_amount_inr !== null ? String(active.expected_amount_inr) : "");
    setEditReceived(active.received_amount_inr !== null ? String(active.received_amount_inr) : "");
    setEditDiscrepancy(
      active.discrepancy_amount_inr !== null ? String(active.discrepancy_amount_inr) : ""
    );
    setEditCurrency(active.currency ?? "");
    setEditWorkCompleted(active.work_completed_summary ?? "");
    setEditOrderIds(active.affected_order_or_trip_ids?.join(", ") ?? "");
    setEditSupportContact(active.support_contact_summary ?? "");
    setEditTicketId(active.prior_ticket_id ?? "");
    setEditSupportResponse(active.support_response_summary ?? "");
    setEditDescription(active.issue_description ?? "");
    setDraftProvenance(selectedCase.field_provenance ?? {});
  }, [selectedCase?.id, selectedCase?.updated_at, selectedCase?.extraction_drafts?.length, selectedCase?.status]);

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
      affected_order_or_trip_ids: parseOrderIdsInput(editOrderIds),
      prior_ticket_id: editTicketId.trim() || null,
      support_contact_summary: editSupportContact.trim() || null,
      support_response_summary: editSupportResponse.trim() || null,
      issue_description: editDescription.trim() || null,
    };
  }

  async function handleEnsureVoiceDraftCase(): Promise<GrievanceCase> {
    if (selectedCase) return selectedCase;
    if (ensureDraftPromiseRef.current) {
      return ensureDraftPromiseRef.current;
    }
    const pending = createPaymentCase({
      platform: "other",
      jurisdiction_state: null,
      summary_title: topicPrompt,
      details: {
        ...emptyDetails("other"),
        platform: null,
      },
    })
      .then((created) => {
        setTopicPrompt(null);
        replaceCaseInList(created);
        if (typeof window !== "undefined") {
          const nextSearch = buildLocationSearchForState({
            view: activeViewRef.current,
            caseId: created.id,
          });
          window.history.replaceState(
            {
              view: activeViewRef.current,
              caseId: created.id,
              sectionId: currentSectionIdRef.current,
            } satisfies NavigationEntry,
            "",
            `${window.location.pathname}${nextSearch}${window.location.hash}`
          );
        }
        return created;
      })
      .finally(() => {
        ensureDraftPromiseRef.current = null;
      });
    ensureDraftPromiseRef.current = pending;
    return pending;
  }

  async function handleCreateDraft(e: FormEvent) {
    e.preventDefault();
    if (createDraftLockRef.current.isRunning()) return;
    setError(null);
    setStatusMessage(null);
    try {
      await createDraftLockRef.current.run(async () => {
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
        navigateTo("review", created.id, "case-review-section");
      });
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

  async function handleSaveMissingDetail(
    fieldName: string,
    rawInput: string
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!selectedCase) {
      return { ok: false, error: "No active case selected." };
    }
    if (selectedCase.status !== "draft") {
      return {
        ok: false,
        error:
          "This case is already confirmed locally. Enter an amendment reason below and use Amend Confirmed Case to change facts.",
      };
    }

    const applied = applyMissingDetailValueToPayload({
      details: buildEditedDetails(),
      platform: editPlatform,
      fieldName,
      rawInput,
      provenance: draftProvenance,
    });
    if (!applied.ok) {
      return applied;
    }

    setError(null);
    setStatusMessage(null);
    try {
      const updated = await updateDraftCase(selectedCase.id, {
        platform: applied.updatedPlatform,
        jurisdiction_state: editJurisdiction.trim() || null,
        summary_title: editTitle.trim() || null,
        details: applied.updatedDetails,
        field_provenance: sanitizeProvenanceMap(applied.updatedProvenance),
      });
      replaceCaseInList(updated);
      setStatusMessage(`Saved missing case detail to draft ${updated.case_code}.`);
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save case detail";
      setError(msg);
      return { ok: false, error: msg };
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

  async function handleConfirmCase(overrideCase?: GrievanceCase): Promise<boolean> {
    const targetCase = overrideCase ?? selectedCase;
    if (!targetCase || confirmLockRef.current.isRunning()) return false;
    setError(null);
    setStatusMessage(null);
    setConfirmingCase(true);
    try {
      const result = await confirmLockRef.current.run(async () => {
        const confirmed = await confirmCase(targetCase.id, {
          confirm: true,
          platform: editPlatform,
          jurisdiction_state: editJurisdiction.trim() || null,
          summary_title: editTitle.trim() || null,
          details: buildEditedDetails(),
          worker_confirmation_note: confirmNote.trim() || null,
        });
        replaceCaseInList(confirmed);
        const navDecision = shouldNavigateAfterConfirmation({
          confirmedCase: confirmed,
          expectedCaseId: targetCase.id,
        });
        if (!navDecision.navigate) {
          setError(
            "Case confirmation did not return a confirmed case status. Review details and try again."
          );
          return false;
        }
        setConfirmNote("");
        setStatusMessage(
          `Case ${confirmed.case_code} confirmed locally by worker. Upload supporting proof below.`
        );
        navigateTo(navDecision.targetView, confirmed.id, navDecision.sectionId);
        return true;
      });
      return result.executed ? result.value : false;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to confirm case");
      return false;
    } finally {
      setConfirmingCase(false);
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

  async function handleAppendMilestonePayload(
    payload: AppendMilestonePayload,
    afterSave?: { view: AppView; sectionId: string; statusMessage: string }
  ): Promise<boolean> {
    if (!selectedCase || milestoneLockRef.current.isRunning()) return false;
    const targetCaseId = selectedCase.id;
    setError(null);
    setStatusMessage(null);
    setSubmittingMilestone(true);
    try {
      const result = await milestoneLockRef.current.run(async () => {
        const updated = await appendMilestone(targetCaseId, payload);
        replaceCaseInList(updated);
        if (afterSave) {
          setStatusMessage(afterSave.statusMessage);
          navigateTo(afterSave.view, updated.id, afterSave.sectionId);
        } else {
          setStatusMessage("Timeline event appended.");
        }
        return true;
      });
      return result.executed ? result.value : false;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to add timeline milestone");
      return false;
    } finally {
      setSubmittingMilestone(false);
    }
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
      navigateTo(remaining.length > 0 ? "cases" : "home", remaining[0]?.id ?? null, remaining.length > 0 ? "cases-list-section" : "home-section");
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
    }, 60);
  }

  function navigateTo(nextView: AppView, nextCaseId: string | null, nextSectionId: string) {
    const changed =
      activeView !== nextView ||
      selectedCaseId !== nextCaseId ||
      currentSectionId !== nextSectionId;
    if (changed) {
      setNavHistory((prev) => [
        ...prev,
        { view: activeView, caseId: selectedCaseId, sectionId: currentSectionId },
      ]);
      if (typeof window !== "undefined") {
        const nextSearch = buildLocationSearchForState({
          view: nextView,
          caseId: nextCaseId,
        });
        window.history.pushState(
          { view: nextView, caseId: nextCaseId, sectionId: nextSectionId } satisfies NavigationEntry,
          "",
          `${window.location.pathname}${nextSearch}${window.location.hash}`
        );
      }
    }
    if (nextCaseId !== selectedCaseId || nextSectionId !== "evidence-checklist-section") {
      setHighlightMissingEvidence(false);
    }
    setActiveView(nextView);
    setSelectedCaseId(nextCaseId);
    setCurrentSectionId(nextSectionId);
    focusSection(nextSectionId);
  }

  function handleGoBackAction() {
    if (navHistory.length === 0) {
      if (activeView !== "home") {
        setActiveView("home");
        setCurrentSectionId("home-section");
        focusSection("home-section");
        if (typeof window !== "undefined") {
          const nextSearch = buildLocationSearchForState({
            view: "home",
            caseId: selectedCaseId,
          });
          window.history.replaceState(
            { view: "home", caseId: selectedCaseId, sectionId: "home-section" } satisfies NavigationEntry,
            "",
            `${window.location.pathname}${nextSearch}${window.location.hash}`
          );
        }
        setStatusMessage("Returned to home overview.");
      } else {
        setStatusMessage("Already at the initial screen (no earlier navigation history).");
      }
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
    setActiveView(prev.view);
    setSelectedCaseId(prev.caseId);
    setCurrentSectionId(prev.sectionId);
    if (typeof window !== "undefined") {
      const nextSearch = buildLocationSearchForState({
        view: prev.view,
        caseId: prev.caseId,
      });
      window.history.replaceState(
        prev,
        "",
        `${window.location.pathname}${nextSearch}${window.location.hash}`
      );
    }
    focusSection(prev.sectionId);
    setStatusMessage("Returned to previous screen.");
  }

  function focusEditableField(caseData: GrievanceCase, fieldElementId: string, label: string) {
    if (
      activeView !== "review" ||
      selectedCase?.id !== caseData.id ||
      currentSectionId !== "case-review-section"
    ) {
      navigateTo("review", caseData.id, "case-review-section");
    }
    focusSection(fieldElementId);
    if (caseData.status !== "draft") {
      setStatusMessage(
        `Focused ${label}. Because ${caseData.case_code} is already confirmed, saving changes requires entering an amendment reason below and clicking "Amend Confirmed Case".`
      );
    } else {
      setStatusMessage(
        `Focused ${label} on ${caseData.case_code}. Update it manually and click Save Draft.`
      );
    }
  }

  async function handleVoiceCommand(command: VoiceCommandDefinition, spokenPhrase?: string) {
    setError(null);
    const activeOrFirst = selectedCase ?? cases[0] ?? null;

    switch (command.id) {
      case "go_home":
        navigateTo("home", selectedCase?.id ?? null, "home-section");
        setStatusMessage("Returned to the home overview.");
        return;

      case "show_cases":
        navigateTo("cases", selectedCase?.id ?? null, "cases-list-section");
        setStatusMessage(
          cases.length === 0
            ? "Your case wallet is empty. Say \"Start a new complaint\" or tap Start Recording to begin."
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
        navigateTo("review", cases[0].id, "case-review-section");
        setStatusMessage(`Opened latest case ${cases[0].case_code}.`);
        return;
      }

      case "start_new_complaint": {
        if (voiceRecorderRef.current?.isBusy()) {
          setError(
            "Stop the active recording or wait for upload to finish before starting a new complaint."
          );
          return;
        }
        const unsavedClarification = selectedCase
          ? clarificationRef.current?.getUnsavedReason()
          : null;
        if (unsavedClarification) {
          setError(`${unsavedClarification} Finish or discard it before starting a new complaint.`);
          return;
        }
        setTopicPrompt(null);
        navigateTo("recorder", null, "voice-recorder-section");
        setStatusMessage(
          "Ready to start a new complaint. Say \"Start recording\" or tap Start Recording."
        );
        return;
      }

      case "go_back":
        handleGoBackAction();
        return;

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
          clarificationOpen: activeView === "clarification" && (clarifState?.open ?? false),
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
          if (activeView !== "clarification" && selectedCase) {
            navigateTo("clarification", selectedCase.id, "clarification-section");
          } else {
            focusSection("clarification-section");
          }
          if (clarificationRef.current) {
            const started = await clarificationRef.current.startAnswerRecording();
            if (started) {
              setStatusMessage(decision.announcement);
            } else {
              voiceNavRef.current?.reportFeedback(
                "mic_error",
                "Could not start clarification recording. Type your answer or click manually."
              );
            }
          } else {
            setAutoStartClarifToken((n) => n + 1);
            setStatusMessage(decision.announcement);
          }
          return;
        }

        if (activeView !== "recorder") {
          navigateTo("recorder", selectedCase?.id ?? null, "voice-recorder-section");
        } else {
          focusSection("voice-recorder-section");
        }

        if (voiceRecorderRef.current) {
          const started = await voiceRecorderRef.current.startRecording();
          if (started) {
            setStatusMessage(decision.announcement);
          } else {
            voiceNavRef.current?.reportFeedback(
              "mic_error",
              "Could not start voice recording. Check microphone release or tap Start Recording manually."
            );
          }
        } else {
          setAutoStartRecorderToken((n) => n + 1);
          setStatusMessage(decision.announcement);
        }
        return;
      }

      case "show_recordings":
        if (!activeOrFirst) {
          navigateTo("recorder", null, "voice-recorder-section");
          setStatusMessage("No case is open yet. Record or create a draft case first.");
          return;
        }
        navigateTo("recorder", activeOrFirst.id, "saved-recordings-section");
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
        if (activeView !== "clarification" || selectedCase?.id !== activeOrFirst.id) {
          navigateTo("clarification", activeOrFirst.id, "clarification-section");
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
        if (activeView !== "clarification" || selectedCase?.id !== activeOrFirst.id) {
          navigateTo("clarification", activeOrFirst.id, "clarification-section");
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
        if (activeView !== "clarification" || selectedCase?.id !== activeOrFirst.id) {
          navigateTo("clarification", activeOrFirst.id, "clarification-section");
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
          navigateTo(
            "review",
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
        navigateTo("details", activeOrFirst.id, "case-timeline-section");
        return;

      case "show_case_timeline":
        if (!activeOrFirst) {
          setStatusMessage("No cases exist yet to view a timeline.");
          return;
        }
        navigateTo("details", activeOrFirst.id, "case-timeline-section");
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
        navigateTo("evidence", activeOrFirst.id, "evidence-checklist-section");
        return;

      case "show_missing_evidence":
        if (!activeOrFirst) {
          setStatusMessage("No cases exist yet. Create or open a case to check missing evidence.");
          return;
        }
        navigateTo("evidence", activeOrFirst.id, "evidence-checklist-section");
        setHighlightMissingEvidence(true);
        setStatusMessage(summarizeMissingEvidence(activeOrFirst));
        return;

      case "add_evidence":
        if (!activeOrFirst) {
          setStatusMessage("Create or open a case first before adding evidence files.");
          return;
        }
        navigateTo("evidence", activeOrFirst.id, "evidence-upload-form");
        focusSection("evidence-category-select");
        setStatusMessage(
          "Evidence upload form focused. Browser security requires clicking Choose File manually, then click Upload Evidence."
        );
        return;

      case "add_voice_note":
        navigateTo("recorder", selectedCase?.id ?? null, "voice-recorder-section");
        setStatusMessage(
          "Opened the voice recorder without starting the microphone. Say \"Start recording\" or click Start Recording when ready."
        );
        return;

      case "review_details":
        if (!activeOrFirst) {
          setStatusMessage("No cases exist yet to review.");
          return;
        }
        navigateTo(
          "review",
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
        navigateTo(
          activeOrFirst.status === "draft" ? "clarification" : "review",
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
        if (activeView !== "review" || selectedCase?.id !== activeOrFirst.id) {
          navigateTo("review", activeOrFirst.id, "case-review-section");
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
    if (!pendingSensitiveAction || executingSensitiveRef.current) return;
    const action = pendingSensitiveAction;
    executingSensitiveRef.current = true;
    setExecutingSensitiveAction(true);

    try {
      if (action.type === "confirm_case_details") {
        const targetCase = casesRef.current.find((c) => c.id === action.caseId) ?? selectedCase ?? undefined;
        await handleConfirmCase(targetCase);
        return;
      }

      if (action.type === "delete_case") {
        await handleDeleteCase(action.caseId);
        return;
      }

      if (action.type === "delete_evidence") {
        setError(null);
        try {
          const updated = await deleteEvidenceFile(action.caseId, action.evidence.id);
          replaceCaseInList(updated);
          setStatusMessage(`Deleted evidence file ${action.evidence.original_filename}.`);
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : "Failed to delete evidence");
        }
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
    } finally {
      executingSensitiveRef.current = false;
      setExecutingSensitiveAction(false);
      setPendingSensitiveAction(null);
    }
  }

  const isTopLevelTab = activeView === "home" || activeView === "cases" || activeView === "help";

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Sticky Lilac Meadow App Header */}
      <header className="sticky top-0 z-40 bg-canvas/90 backdrop-blur-xl pt-safe border-b border-surface-container shadow-[0_1px_12px_rgba(31,33,46,0.04)]">
        <div className="mx-auto max-w-6xl h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {isTopLevelTab ? (
              <div className="w-10 h-10 rounded-full bg-lilac-tint text-violet-deep flex items-center justify-center shrink-0">
                <WalletIcon className="w-5 h-5" />
              </div>
            ) : (
              <button
                type="button"
                aria-label="Go back"
                onClick={handleGoBackAction}
                className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-ink hover:bg-surface-container active:scale-95 transition-all shrink-0"
              >
                <ArrowBackIcon className="w-5 h-5" />
              </button>
            )}

            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-ink truncate leading-tight">
                {isTopLevelTab
                  ? capabilities?.app_name ?? "Case Wallet"
                  : VIEW_TITLES[activeView]}
              </div>
              <div className="text-xs text-ink-muted truncate">
                {isTopLevelTab
                  ? VIEW_TITLES[activeView]
                  : selectedCase
                  ? `${selectedCase.case_code} · ${selectedCase.platform}`
                  : "New Draft Grievance"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pwa.canInstall && !pwa.isStandalone && (
              <button
                type="button"
                data-testid="pwa-install-btn"
                onClick={() => void pwa.triggerInstall()}
                className="min-h-[38px] rounded-full bg-lilac-tint hover:bg-lilac-fixed px-3 py-1.5 text-xs font-semibold text-violet-label inline-flex items-center gap-1"
              >
                <SparklesIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Install App</span>
                <span className="sm:hidden">Install</span>
              </button>
            )}
            <StatusPill tone={pwa.online ? "success" : "warning"}>
              {pwa.online ? "Online" : "Offline"}
            </StatusPill>
          </div>
        </div>
      </header>

      {/* Main Responsive Container (Intentional Desktop Rail + Mobile Stack) */}
      <div className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 pt-5 pb-28 lg:pb-12">
        <div className="lg:flex lg:items-start lg:gap-8">
          {/* Desktop Left Rail */}
          <aside className="hidden lg:flex lg:flex-col lg:w-72 shrink-0 gap-4 sticky top-24">
            <nav
              aria-label="Primary navigation"
              className="rounded-2xl bg-surface border border-surface-dim/70 shadow-lilac-card p-3 space-y-1.5"
            >
              {[
                { id: "home" as const, label: "Home", icon: <HomeIcon className="w-4 h-4" /> },
                {
                  id: "cases" as const,
                  label: `My Cases (${cases.length})`,
                  icon: <FolderIcon className="w-4 h-4" />,
                },
                {
                  id: "help" as const,
                  label: "Help & Privacy",
                  icon: <HelpIcon className="w-4 h-4" />,
                },
              ].map((tab) => {
                const active = activeView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() =>
                      navigateTo(
                        tab.id,
                        selectedCase?.id ?? null,
                        tab.id === "cases" ? "cases-list-section" : "home-section"
                      )
                    }
                    className={`w-full min-h-[44px] rounded-full px-4 py-2.5 text-sm font-semibold flex items-center gap-3 transition-colors ${
                      active
                        ? "bg-ink text-white shadow-lilac-sm"
                        : "text-ink hover:bg-surface-low"
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Case Step Navigation on Desktop when inside a case/recorder */}
            <div className="rounded-2xl bg-surface border border-surface-dim/70 shadow-lilac-card p-4 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                {selectedCase ? `${selectedCase.case_code} Workflow` : "Grievance Workflow"}
              </div>
              <div className="space-y-1.5 text-xs">
                {[
                  { view: "recorder" as const, label: "1. Voice Statement", section: "voice-recorder-section", requiresCase: false, aliases: ["recorder"] },
                  { view: "clarification" as const, label: "2. Guided Questions", section: "clarification-section", requiresCase: true, aliases: ["clarification"] },
                  { view: "review" as const, label: "3. Review & Confirm", section: "case-review-section", requiresCase: true, aliases: ["review"] },
                  { view: "evidence" as const, label: "4. Evidence Wallet", section: "evidence-checklist-section", requiresCase: true, aliases: ["evidence"] },
                  { view: "routing" as const, label: "5. Routing & Submit", section: "routing-section", requiresCase: true, aliases: ["routing", "submit_external"] },
                  { view: "details" as const, label: "6. Progress & Outcome", section: "case-timeline-section", requiresCase: true, aliases: ["details", "record_outcome"] },
                ].map((step) => {
                  const disabled = step.requiresCase && !selectedCase;
                  const active = (step.aliases as readonly string[]).includes(activeView);
                  return (
                    <button
                      key={step.view}
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        navigateTo(step.view, selectedCase?.id ?? null, step.section)
                      }
                      className={`w-full min-h-[38px] rounded-full px-3.5 py-1.5 text-left font-semibold transition-colors ${
                        active
                          ? "bg-lilac-tint text-violet-label"
                          : disabled
                          ? "text-ink-muted/50 cursor-not-allowed"
                          : "text-ink hover:bg-surface-low"
                      }`}
                    >
                      {step.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl bg-surface-low border border-surface-dim/60 p-4 text-xs text-ink-muted space-y-1">
              <div className="font-bold text-ink flex items-center gap-1.5">
                <ShieldIcon className="w-4 h-4 text-success-ink" />
                <span>Local Wallet Status</span>
              </div>
              <div>
                API: {health ? `${health.status} (${health.database})` : "Checking..."}
              </div>
              <div>
                ASR: {capabilities?.asr.status_code ?? "..."} &middot; LLM:{" "}
                {capabilities?.llm.status_code ?? "..."}
              </div>
            </div>
          </aside>

          {/* Main Active Column */}
          <main className="flex-1 min-w-0 max-w-3xl mx-auto w-full space-y-5">
            {/* PWA Offline / Update Notifications */}
            {!pwa.online && (
              <NoticeBanner tone="warning" testId="pwa-offline-banner">
                <strong>You are offline.</strong> You can inspect this app interface, but creating
                cases, uploading audio, Sarvam transcription, Gemini extraction, and evidence uploads
                require internet connectivity.
              </NoticeBanner>
            )}

            {pwa.updateAvailable && !isBusyRecording && (
              <NoticeBanner tone="lilac" testId="pwa-update-banner">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>A newer version of Case Wallet is ready.</span>
                  <button
                    type="button"
                    onClick={pwa.applyUpdate}
                    className="rounded-full bg-ink px-4 py-1 text-xs font-semibold text-white"
                  >
                    Refresh App
                  </button>
                </div>
              </NoticeBanner>
            )}

            {/* Case Step Switcher Pill Rail (Mobile & Tablet workflow navigation) */}
            {!isTopLevelTab && (
              <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1">
                {[
                  { view: "recorder" as const, label: "Record", section: "voice-recorder-section", requiresCase: false, aliases: ["recorder"] },
                  { view: "clarification" as const, label: "Clarify", section: "clarification-section", requiresCase: true, aliases: ["clarification"] },
                  { view: "review" as const, label: "Review", section: "case-review-section", requiresCase: true, aliases: ["review"] },
                  { view: "evidence" as const, label: "Evidence", section: "evidence-checklist-section", requiresCase: true, aliases: ["evidence"] },
                  { view: "routing" as const, label: "Routing", section: "routing-section", requiresCase: true, aliases: ["routing", "submit_external"] },
                  { view: "details" as const, label: "Timeline", section: "case-timeline-section", requiresCase: true, aliases: ["details", "record_outcome"] },
                ].map((step) => {
                  const disabled = step.requiresCase && !selectedCase;
                  const active = (step.aliases as readonly string[]).includes(activeView);
                  return (
                    <button
                      key={step.view}
                      type="button"
                      disabled={disabled}
                      onClick={() => navigateTo(step.view, selectedCase?.id ?? null, step.section)}
                      className={`min-h-[38px] whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors shrink-0 ${
                        active
                          ? "bg-ink text-white"
                          : disabled
                          ? "bg-surface-low text-ink-muted/50"
                          : "bg-lilac-tint/60 text-violet-label"
                      }`}
                    >
                      {step.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Always-Accessible Opt-In Voice Navigation Bar */}
            <VoiceNavigationBar
              ref={voiceNavRef}
              micCoordinator={micCoordinator}
              activeMicOwner={activeMicOwner}
              screenContext={screenContext}
              onCommand={handleVoiceCommand}
            />

            {error && (
              <NoticeBanner tone="warning" role="alert">
                {error}
              </NoticeBanner>
            )}

            {statusMessage && <NoticeBanner tone="success">{statusMessage}</NoticeBanner>}

            {/* Active Screen Switcher */}
            {activeView === "home" && (
              <HomeView
                capabilities={capabilities}
                cases={cases}
                casesLoading={casesLoading}
                casesError={casesLoadError}
                online={pwa.online}
                onStartVoiceComplaint={(hint) => {
                  setTopicPrompt(hint ?? null);
                  navigateTo("recorder", null, "voice-recorder-section");
                }}
                onOpenMyCases={() => navigateTo("cases", selectedCase?.id ?? null, "cases-list-section")}
                onOpenCase={(caseId) => {
                  const target = cases.find((c) => c.id === caseId);
                  if (target && isPostSubmissionActiveStatus(target.status)) {
                    navigateTo("details", caseId, "case-timeline-section");
                  } else {
                    navigateTo("review", caseId, "case-review-section");
                  }
                }}
                onRetryLoad={loadInitialData}
              />
            )}

            {activeView === "cases" && (
              <MyCasesView
                cases={cases}
                selectedCaseId={selectedCaseId}
                loading={casesLoading}
                error={casesLoadError}
                newPlatform={newPlatform}
                setNewPlatform={setNewPlatform}
                newTitle={newTitle}
                setNewTitle={setNewTitle}
                newCity={newCity}
                setNewCity={setNewCity}
                newCycleRaw={newCycleRaw}
                setNewCycleRaw={setNewCycleRaw}
                newExpected={newExpected}
                setNewExpected={setNewExpected}
                newReceived={newReceived}
                setNewReceived={setNewReceived}
                newScheme={newScheme}
                setNewScheme={setNewScheme}
                newDescription={newDescription}
                setNewDescription={setNewDescription}
                onCreateDraft={handleCreateDraft}
                onSelectCase={(caseId) => {
                  const target = cases.find((c) => c.id === caseId);
                  if (target && isPostSubmissionActiveStatus(target.status)) {
                    navigateTo("details", caseId, "case-timeline-section");
                  } else {
                    navigateTo("review", caseId, "case-review-section");
                  }
                }}
                onStartVoiceComplaint={() => {
                  setTopicPrompt(null);
                  navigateTo("recorder", null, "voice-recorder-section");
                }}
                onRetryLoad={loadInitialData}
              />
            )}

            {activeView === "help" && (
              <HelpView
                health={health}
                capabilities={capabilities}
                online={pwa.online}
                canInstallPwa={pwa.canInstall}
                isStandalone={pwa.isStandalone}
                onInstallPwa={() => void pwa.triggerInstall()}
                onOpenVoiceGuide={() => voiceNavRef.current?.openHelp()}
                onOpenPrivacyDisclosure={() => voiceNavRef.current?.openPrivacyInfo()}
              />
            )}

            {activeView === "recorder" && (
              <VoiceRecorderPanel
                ref={voiceRecorderRef}
                capabilities={capabilities}
                selectedCase={selectedCase}
                micCoordinator={micCoordinator}
                activeMicOwner={activeMicOwner}
                topicPrompt={topicPrompt}
                autoStartRequestId={autoStartRecorderToken}
                onEnsureDraftCase={handleEnsureVoiceDraftCase}
                onCaseUpdated={replaceCaseInList}
                onClearGlobalMessages={() => {
                  setError(null);
                  setStatusMessage(null);
                }}
                onRequestDeleteRecording={(rec) => {
                  if (!selectedCase) return;
                  setPendingSensitiveAction({
                    type: "delete_recording",
                    caseId: selectedCase.id,
                    caseCode: selectedCase.case_code,
                    recording: rec,
                  });
                }}
                onProceedToClarification={
                  selectedCase
                    ? () => navigateTo("clarification", selectedCase.id, "clarification-section")
                    : undefined
                }
                onProceedToReview={(updatedCase) => {
                  const targetCase = updatedCase ?? selectedCase;
                  if (!targetCase) return;
                  navigateTo("review", targetCase.id, "case-review-section");
                  const latestDraft =
                    updatedCase?.extraction_drafts?.[updatedCase.extraction_drafts.length - 1];
                  if (updatedCase && latestDraft?.extraction_status === "completed") {
                    setStatusMessage(
                      `Extracted case details for ${updatedCase.case_code} via ${latestDraft.llm_model ?? "gemini-3.6-flash"}. Review and confirm below.`
                    );
                  }
                }}
              />
            )}

            {activeView === "clarification" && selectedCase && (
              <ClarificationPanel
                ref={clarificationRef}
                capabilities={capabilities}
                selectedCase={selectedCase}
                micCoordinator={micCoordinator}
                activeMicOwner={activeMicOwner}
                repeatQuestionTrigger={repeatQuestionTrigger}
                autoStartRequestId={autoStartClarifToken}
                onCaseUpdated={replaceCaseInList}
                onProceedToReview={() => navigateTo("review", selectedCase.id, "case-review-section")}
              />
            )}

            {activeView === "review" && selectedCase && (
              <CaseReviewView
                selectedCase={selectedCase}
                capabilities={capabilities}
                editPlatform={editPlatform}
                setEditPlatform={setEditPlatform}
                editJurisdiction={editJurisdiction}
                setEditJurisdiction={setEditJurisdiction}
                editTitle={editTitle}
                setEditTitle={setEditTitle}
                editCity={editCity}
                setEditCity={setEditCity}
                editCycleRaw={editCycleRaw}
                setEditCycleRaw={setEditCycleRaw}
                editScheme={editScheme}
                setEditScheme={setEditScheme}
                editExpected={editExpected}
                setEditExpected={setEditExpected}
                editReceived={editReceived}
                setEditReceived={setEditReceived}
                editDiscrepancy={editDiscrepancy}
                setEditDiscrepancy={setEditDiscrepancy}
                editCurrency={editCurrency}
                setEditCurrency={setEditCurrency}
                editWorkCompleted={editWorkCompleted}
                setEditWorkCompleted={setEditWorkCompleted}
                editSupportContact={editSupportContact}
                setEditSupportContact={setEditSupportContact}
                editTicketId={editTicketId}
                setEditTicketId={setEditTicketId}
                editSupportResponse={editSupportResponse}
                setEditSupportResponse={setEditSupportResponse}
                editDescription={editDescription}
                setEditDescription={setEditDescription}
                draftProvenance={draftProvenance}
                setDraftProvenance={setDraftProvenance}
                dismissedConflicts={dismissedConflicts}
                onDismissConflict={(key) =>
                  setDismissedConflicts((prev) => ({ ...prev, [key]: true }))
                }
                onApplyConflict={handleApplyConflictResolution}
                micCoordinator={micCoordinator}
                activeMicOwner={activeMicOwner}
                onSaveMissingDetail={handleSaveMissingDetail}
                confirmNote={confirmNote}
                setConfirmNote={setConfirmNote}
                amendReason={amendReason}
                setAmendReason={setAmendReason}
                onSaveDraft={handleSaveDraft}
                isConfirmingCase={confirmingCase || executingSensitiveAction}
                onRequestConfirmCase={() => {
                  if (confirmingCase || executingSensitiveRef.current) return;
                  setPendingSensitiveAction({
                    type: "confirm_case_details",
                    caseId: selectedCase.id,
                    caseCode: selectedCase.case_code,
                  });
                }}
                onAmendConfirmed={handleAmendConfirmed}
                onRequestDeleteCase={() =>
                  setPendingSensitiveAction({
                    type: "delete_case",
                    caseId: selectedCase.id,
                    caseCode: selectedCase.case_code,
                  })
                }
                onOpenRecorder={() =>
                  navigateTo("recorder", selectedCase.id, "voice-recorder-section")
                }
                onOpenClarification={() =>
                  navigateTo("clarification", selectedCase.id, "clarification-section")
                }
                onOpenEvidence={() =>
                  navigateTo("evidence", selectedCase.id, "evidence-checklist-section")
                }
                onOpenRouting={() =>
                  navigateTo("routing", selectedCase.id, "routing-section")
                }
              />
            )}

            {activeView === "evidence" && selectedCase && (
              <EvidenceWalletView
                selectedCase={selectedCase}
                highlightMissingEvidence={highlightMissingEvidence}
                evidenceCategory={evidenceCategory}
                setEvidenceCategory={setEvidenceCategory}
                evidenceNote={evidenceNote}
                setEvidenceNote={setEvidenceNote}
                evidenceFile={evidenceFile}
                setEvidenceFile={setEvidenceFile}
                onUploadEvidence={handleUploadEvidence}
                onRequestDeleteEvidence={(item) =>
                  setPendingSensitiveAction({
                    type: "delete_evidence",
                    caseId: selectedCase.id,
                    caseCode: selectedCase.case_code,
                    evidence: item,
                  })
                }
                onOpenRouting={() => navigateTo("routing", selectedCase.id, "routing-section")}
                onOpenTimeline={() =>
                  navigateTo("details", selectedCase.id, "case-timeline-section")
                }
              />
            )}

            {activeView === "routing" && selectedCase && (
              <RoutingNextStepsView
                selectedCase={selectedCase}
                onStartRecordSubmission={(channelId) => {
                  setSubmissionChannelHint(channelId ?? null);
                  navigateTo("submit_external", selectedCase.id, "record-submission-section");
                }}
                onOpenEvidence={() =>
                  navigateTo("evidence", selectedCase.id, "evidence-checklist-section")
                }
                onOpenTimeline={() =>
                  navigateTo("details", selectedCase.id, "case-timeline-section")
                }
              />
            )}

            {activeView === "submit_external" && selectedCase && (
              <RecordSubmissionView
                selectedCase={selectedCase}
                initialChannelId={submissionChannelHint}
                submitting={submittingMilestone}
                onSaveSubmission={(payload) =>
                  handleAppendMilestonePayload(payload, {
                    view: "details",
                    sectionId: "case-timeline-section",
                    statusMessage: `External submission recorded on ${selectedCase.case_code} (worker-reported ledger entry).`,
                  })
                }
                onCancelToRouting={() =>
                  navigateTo("routing", selectedCase.id, "routing-section")
                }
                onManageEvidence={() =>
                  navigateTo("evidence", selectedCase.id, "evidence-checklist-section")
                }
              />
            )}

            {activeView === "details" && selectedCase && (
              <CaseDetailsTimelineView
                selectedCase={selectedCase}
                submittingMilestone={submittingMilestone}
                onAppendMilestonePayload={(payload) => handleAppendMilestonePayload(payload)}
                onOpenRouting={() =>
                  navigateTo("routing", selectedCase.id, "routing-section")
                }
                onOpenRecordSubmission={() => {
                  setSubmissionChannelHint(null);
                  navigateTo("submit_external", selectedCase.id, "record-submission-section");
                }}
                onOpenRecordOutcome={() =>
                  navigateTo("record_outcome", selectedCase.id, "record-outcome-section")
                }
                onOpenEvidence={() =>
                  navigateTo("evidence", selectedCase.id, "evidence-checklist-section")
                }
                onOpenReview={() => navigateTo("review", selectedCase.id, "case-review-section")}
              />
            )}

            {activeView === "record_outcome" && selectedCase && (
              <RecordOutcomeView
                selectedCase={selectedCase}
                submitting={submittingMilestone}
                onSaveOutcome={(payload) =>
                  handleAppendMilestonePayload(payload, {
                    view: "details",
                    sectionId: "case-timeline-section",
                    statusMessage: `Worker outcome recorded on ${selectedCase.case_code}.`,
                  })
                }
                onCancelToTimeline={() =>
                  navigateTo("details", selectedCase.id, "case-timeline-section")
                }
                onManageEvidence={() =>
                  navigateTo("evidence", selectedCase.id, "evidence-checklist-section")
                }
              />
            )}
          </main>
        </div>
      </div>

      {/* Stitch Bottom Navigation Bar (Mobile & Tablet) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 pb-safe bg-canvas/95 backdrop-blur-xl border-t border-surface-container shadow-lilac-nav"
      >
        <div className="h-16 px-6 flex items-center justify-around">
          {[
            { id: "home" as const, label: "Home", icon: <HomeIcon className="w-5 h-5" /> },
            { id: "cases" as const, label: "My Cases", icon: <FolderIcon className="w-5 h-5" /> },
            { id: "help" as const, label: "Help", icon: <HelpIcon className="w-5 h-5" /> },
          ].map((tab) => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() =>
                  navigateTo(
                    tab.id,
                    selectedCase?.id ?? null,
                    tab.id === "cases" ? "cases-list-section" : "home-section"
                  )
                }
                className={`min-w-[64px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors ${
                  active ? "text-violet-deep" : "text-ink-muted hover:text-ink"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Stitch 07 Confirmation Sheet Dialog */}
      <ConfirmationSheet
        open={pendingSensitiveAction !== null}
        danger={pendingSensitiveAction !== null && pendingSensitiveAction.type !== "confirm_case_details"}
        title={
          pendingSensitiveAction?.type === "confirm_case_details"
            ? `Confirm Case Details for ${pendingSensitiveAction.caseCode}?`
            : pendingSensitiveAction?.type === "delete_case"
            ? `Delete Case ${pendingSensitiveAction.caseCode}?`
            : pendingSensitiveAction?.type === "delete_evidence"
            ? `Delete Evidence File?`
            : pendingSensitiveAction?.type === "delete_recording"
            ? `Delete Recording #${pendingSensitiveAction.recording.recording_order}?`
            : ""
        }
        subtitle={
          pendingSensitiveAction?.type === "confirm_case_details"
            ? "Confirming locks these details locally in your Case Wallet. It does NOT automatically submit a complaint to any platform."
            : pendingSensitiveAction?.type === "delete_case"
            ? "This permanently removes the case, all recordings, evidence files, and timeline events from your local wallet."
            : pendingSensitiveAction?.type === "delete_evidence"
            ? `Permanently remove "${pendingSensitiveAction.evidence.original_filename}" from ${pendingSensitiveAction.caseCode}?`
            : pendingSensitiveAction?.type === "delete_recording"
            ? `File: ${pendingSensitiveAction.recording.original_filename} (${pendingSensitiveAction.recording.measured_duration_sec.toFixed(1)}s).`
            : undefined
        }
        summaryPill={
          pendingSensitiveAction
            ? `${pendingSensitiveAction.caseCode} · ${
                pendingSensitiveAction.type === "confirm_case_details"
                  ? "Local Worker Confirmation"
                  : "Permanent Local Deletion"
              }`
            : undefined
        }
        confirmDisabled={executingSensitiveAction}
        confirmLabel={
          executingSensitiveAction
            ? pendingSensitiveAction?.type === "confirm_case_details"
              ? "Confirming Case Details..."
              : "Working..."
            : pendingSensitiveAction?.type === "confirm_case_details"
            ? "Confirm Case Details Now"
            : pendingSensitiveAction?.type === "delete_case"
            ? "Delete Case Permanently"
            : pendingSensitiveAction?.type === "delete_evidence"
            ? "Delete Evidence File"
            : "Delete Recording Permanently"
        }
        onConfirm={() => void executePendingSensitiveAction()}
        onCancel={() => {
          if (!executingSensitiveRef.current) {
            setPendingSensitiveAction(null);
          }
        }}
      />
    </div>
  );
}

export default App;
