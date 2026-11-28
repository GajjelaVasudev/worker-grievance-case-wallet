"""Dynamic conversational clarification engine for payment_discrepancy cases."""

from datetime import datetime, timezone

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.cases import service
from app.cases.service import _append_timeline_event
from app.models.case import GrievanceCase
from app.schemas.case import PaymentDiscrepancyDetails
from app.voice.grounding import (
    _mentioned_platforms,
    extract_numbers_from_text,
    validate_field_value_consistency,
)
from app.voice.storage import get_recording_for_case

_INCENTIVE_KEYWORDS: tuple[str, ...] = (
    "incentive",
    "bonus",
    "guarantee",
    "quest",
    "surge",
    "rain",
    "peak",
    "target",
    "इंसेंटिव",
    "बोनस",
)

# Ordered priority specification for payment_discrepancy clarification.
_PAYMENT_QUESTION_SPECS: tuple[dict, ...] = (
    {
        "field": "platform",
        "label": "Delivery / ride platform",
        "prompt": "Which delivery or ride-hailing platform do you work with?",
        "input_type": "platform",
        "base_necessity": "required_core",
    },
    {
        "field": "discrepancy_amount_inr",
        "label": "Disputed amount (INR)",
        "prompt": "How much payment or incentive amount is missing or in dispute (in INR)?",
        "input_type": "number",
        "base_necessity": "required_core",
    },
    {
        "field": "payout_cycle_raw",
        "label": "Payout period",
        "prompt": "Which date, week, or payout period does this issue apply to?",
        "input_type": "text",
        "base_necessity": "required_core",
    },
    {
        "field": "expected_amount_inr",
        "label": "Expected payment (INR)",
        "prompt": "How much total payout or incentive did you expect for that period (in INR)?",
        "input_type": "number",
        "base_necessity": "conditional",
    },
    {
        "field": "received_amount_inr",
        "label": "Actual payment received (INR)",
        "prompt": "How much payment did you actually receive (in INR)?",
        "input_type": "number",
        "base_necessity": "conditional",
    },
    {
        "field": "incentive_scheme_name",
        "label": "Incentive scheme / condition",
        "prompt": "Which incentive scheme, bonus offer, or eligibility condition applied?",
        "input_type": "text",
        "base_necessity": "conditional",
    },
    {
        "field": "issue_description",
        "label": "Issue summary",
        "prompt": "Briefly describe what payment or incentive problem occurred.",
        "input_type": "textarea",
        "base_necessity": "required_core",
    },
    {
        "field": "work_completed_summary",
        "label": "Completed orders / trips",
        "prompt": "What orders, deliveries, or rides did you complete during that period? (Optional)",
        "input_type": "text",
        "base_necessity": "optional",
    },
    {
        "field": "support_contact_summary",
        "label": "Previous support contacts",
        "prompt": "Have you contacted platform support about this payout? (Optional)",
        "input_type": "text",
        "base_necessity": "optional",
    },
    {
        "field": "prior_ticket_id",
        "label": "Support ticket ID",
        "prompt": "If you raised a support ticket, what is the ticket ID? (Optional)",
        "input_type": "text",
        "base_necessity": "optional",
    },
    {
        "field": "support_response_summary",
        "label": "Support response",
        "prompt": "What response, if any, did platform support give? (Optional)",
        "input_type": "text",
        "base_necessity": "optional",
    },
    {
        "field": "work_city",
        "label": "City / work zone",
        "prompt": "Which city or delivery zone were you working in? (Optional)",
        "input_type": "text",
        "base_necessity": "optional",
    },
)

CLARIFIABLE_FIELDS: dict[str, dict] = {spec["field"]: spec for spec in _PAYMENT_QUESTION_SPECS}
_NUMERIC_FIELDS = {"discrepancy_amount_inr", "expected_amount_inr", "received_amount_inr"}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _normalize_ws(text: str) -> str:
    return " ".join(text.split())


def _is_field_populated(
    field_name: str,
    details_dict: dict,
    provenance_dict: dict,
    case: GrievanceCase,
) -> bool:
    val = details_dict.get(field_name)
    if val is None:
        return False
    if isinstance(val, str) and not val.strip():
        return False
    if field_name == "platform" and val == "other":
        if case.confirmed_details is None and provenance_dict.get("platform") is None:
            return False
    return True


def _collect_context_text(case: GrievanceCase, details: PaymentDiscrepancyDetails) -> str:
    parts: list[str] = []
    if details.issue_description:
        parts.append(details.issue_description)
    for draft in case.extraction_drafts:
        if draft.source_transcript_snapshot:
            parts.append(draft.source_transcript_snapshot)
    for rec in case.voice_recordings:
        if rec.worker_edited_transcript:
            parts.append(rec.worker_edited_transcript)
        elif rec.raw_transcript:
            parts.append(rec.raw_transcript)
    return " ".join(parts).lower()


def build_clarification_plan(
    case: GrievanceCase,
    *,
    skipped_fields: set[str] | None = None,
) -> dict:
    """Build dynamic, priority-ordered clarification queue without duplicate or answered fields."""
    if case.category != "payment_discrepancy":
        return {
            "supported": False,
            "category": case.category,
            "message": "Clarification is currently supported for payment_discrepancy cases only.",
            "questions": [],
            "next_question": None,
            "completed_fields": [],
            "skipped_questions": [],
            "optional_remaining": [],
            "unresolved_conflicts": [],
        }

    skipped = set(skipped_fields or set())
    raw_active = case.confirmed_details if case.confirmed_details is not None else (case.draft_details or {})
    details = PaymentDiscrepancyDetails.model_validate(raw_active)
    details_dict = details.model_dump()
    prov_dict = dict(case.field_provenance or {})

    # Latest unresolved conflicts and latest rejected claims per field
    unresolved_conflicts: dict[str, dict] = {}
    rejected_reasons: dict[str, dict] = {}
    for draft in reversed(case.extraction_drafts):
        for field_name, conflict in (draft.conflict_suggestions or {}).items():
            if field_name not in CLARIFIABLE_FIELDS or field_name in unresolved_conflicts:
                continue
            current_val = details_dict.get(field_name)
            if current_val != conflict.get("proposed_value"):
                unresolved_conflicts[field_name] = {
                    "draft_id": draft.id,
                    **conflict,
                }
        for field_name, claim in (draft.stripped_ungrounded_fields or {}).items():
            if field_name in CLARIFIABLE_FIELDS and field_name not in rejected_reasons:
                rejected_reasons[field_name] = claim

    context_text = _collect_context_text(case, details)
    incentive_mentioned = any(kw in context_text for kw in _INCENTIVE_KEYWORDS)
    discrepancy_missing = details.discrepancy_amount_inr is None
    one_amount_present = (details.expected_amount_inr is not None) != (details.received_amount_inr is not None)

    completed_fields: list[dict] = []
    questions: list[dict] = []
    skipped_questions: list[dict] = []
    optional_remaining: list[dict] = []
    seen_fields: set[str] = set()

    def _add_question(spec: dict, *, question_type: str, necessity: str, reason: str | None = None, conflict: dict | None = None):
        field = spec["field"]
        if field in seen_fields:
            return
        seen_fields.add(field)
        q = {
            "field": field,
            "label": spec["label"],
            "prompt": spec["prompt"],
            "input_type": spec["input_type"],
            "question_type": question_type,
            "necessity": necessity,
            "optional": necessity == "optional",
            "reason": reason,
            "conflict": conflict,
        }
        if field in skipped:
            skipped_questions.append(q)
        else:
            questions.append(q)
            if necessity == "optional":
                optional_remaining.append(q)

    # 1. Unresolved multi-recording conflicts always surface first
    for spec in _PAYMENT_QUESTION_SPECS:
        field = spec["field"]
        if field in unresolved_conflicts:
            conflict = unresolved_conflicts[field]
            _add_question(
                spec,
                question_type="conflict",
                necessity="conflict",
                reason="Multiple recordings gave different values. Choose which value to keep.",
                conflict=conflict,
            )

    # 2. Fields rejected by grounding check and still unpopulated
    for spec in _PAYMENT_QUESTION_SPECS:
        field = spec["field"]
        if field in seen_fields or field not in rejected_reasons:
            continue
        if _is_field_populated(field, details_dict, prov_dict, case):
            continue
        _add_question(
            spec,
            question_type="clarification_required",
            necessity="clarification_required",
            reason=rejected_reasons[field].get("reason"),
        )

    # 3. Missing fields prioritized dynamically based on existing answers & context
    for spec in _PAYMENT_QUESTION_SPECS:
        field = spec["field"]
        if _is_field_populated(field, details_dict, prov_dict, case):
            if field not in unresolved_conflicts:
                completed_fields.append(
                    {
                        "field": field,
                        "label": spec["label"],
                        "value": details_dict.get(field),
                        "provenance": prov_dict.get(field),
                    }
                )
            continue

        if field in seen_fields:
            continue

        base = spec["base_necessity"]
        if field in {"expected_amount_inr", "received_amount_inr"}:
            necessity = "necessary" if (discrepancy_missing or one_amount_present) else "optional"
        elif field == "incentive_scheme_name":
            necessity = "necessary" if incentive_mentioned else "optional"
        else:
            necessity = base

        _add_question(
            spec,
            question_type="missing",
            necessity=necessity,
            reason=None,
        )

    return {
        "supported": True,
        "category": case.category,
        "case_status": case.status,
        "questions": questions,
        "next_question": questions[0] if questions else None,
        "completed_fields": completed_fields,
        "skipped_questions": skipped_questions,
        "optional_remaining": optional_remaining,
        "unresolved_conflicts": list(unresolved_conflicts.values()),
    }


def _parse_voice_field_value(field_name: str, quote_text: str, explicit_value: object | None) -> object:
    if explicit_value is not None and not (isinstance(explicit_value, str) and not explicit_value.strip()):
        candidate = explicit_value
        if field_name in _NUMERIC_FIELDS:
            try:
                candidate = float(explicit_value)
            except (TypeError, ValueError) as exc:
                raise ValueError(f"Expected a numeric amount for '{field_name}'.") from exc
        err = validate_field_value_consistency(field_name=field_name, value=candidate, source_quote=quote_text)
        if err is not None:
            raise ValueError(err)
        return candidate

    if field_name == "platform":
        mentioned = _mentioned_platforms(quote_text)
        if len(mentioned) == 1:
            return next(iter(mentioned))
        if "other" in quote_text.lower() and not mentioned:
            return "other"
        raise ValueError(
            "Could not unambiguously identify a single platform from the recording transcript. Select the platform directly."
        )

    if field_name in _NUMERIC_FIELDS:
        numbers = extract_numbers_from_text(quote_text)
        if len(numbers) == 1:
            return numbers[0]
        raise ValueError(
            f"Voice transcript for '{field_name}' contains zero or multiple numbers. Confirm the exact amount manually."
        )

    return quote_text.strip()


def submit_clarification_answer(
    db: Session,
    *,
    case: GrievanceCase,
    field_name: str,
    answer_mode: str,
    manual_value: object | None = None,
    voice_recording_id: str | None = None,
    transcript_layer: str = "worker_edited_transcript",
    source_quote: str | None = None,
    resolve_conflict: bool = False,
) -> dict:
    """Safely associate a worker's manual or voice answer with one case field while preserving conflicts & provenance."""
    if case.category != "payment_discrepancy":
        raise ValueError("Clarification answers are currently supported for payment_discrepancy cases only.")
    if field_name not in CLARIFIABLE_FIELDS:
        raise ValueError(f"Unsupported clarification field '{field_name}'.")
    if case.status != "draft" or case.confirmed_details is not None:
        raise ValueError(
            "Confirmed case details are locked. Use 'Amend Confirmed Case' to update confirmed facts."
        )

    if answer_mode == "manual":
        if manual_value is None or (isinstance(manual_value, str) and not manual_value.strip()):
            raise ValueError(f"A non-empty answer is required for '{field_name}'.")
        raw_val: object = manual_value
        if field_name in _NUMERIC_FIELDS:
            try:
                raw_val = float(manual_value)
            except (TypeError, ValueError) as exc:
                raise ValueError(f"'{field_name}' must be a valid non-negative number.") from exc
        if field_name == "platform" and isinstance(raw_val, str):
            raw_val = raw_val.strip().lower()
        try:
            validated_model = PaymentDiscrepancyDetails.model_validate({field_name: raw_val})
        except ValidationError as exc:
            raise ValueError(exc.errors()[0]["msg"]) from exc
        parsed_value = getattr(validated_model, field_name)
        if parsed_value is None:
            raise ValueError(f"A valid answer is required for '{field_name}'.")
        new_provenance = {
            "origin": "worker_input",
            "source_quote": None,
            "voice_recording_id": None,
            "transcript_layer": None,
        }
    elif answer_mode == "voice":
        if not voice_recording_id:
            raise ValueError("voice_recording_id is required for voice clarification answers.")
        recording = get_recording_for_case(db, case_id=case.id, recording_id=voice_recording_id)
        if recording is None:
            raise LookupError("Voice recording not found for this case.")

        if transcript_layer == "worker_edited_transcript":
            approved_text = recording.worker_edited_transcript
        elif transcript_layer == "raw_transcript":
            approved_text = recording.raw_transcript
        else:
            raise ValueError(f"Unsupported transcript_layer '{transcript_layer}'.")

        if not approved_text or not approved_text.strip():
            raise ValueError(
                f"Selected transcript layer '{transcript_layer}' is empty. Save or transcribe the voice answer first."
            )

        resolved_quote = (source_quote or approved_text).strip()
        if _normalize_ws(resolved_quote) not in _normalize_ws(approved_text):
            raise ValueError("Source quote must appear verbatim inside the selected voice transcript.")

        raw_val = _parse_voice_field_value(field_name, resolved_quote, manual_value)
        try:
            validated_model = PaymentDiscrepancyDetails.model_validate({field_name: raw_val})
        except ValidationError as exc:
            raise ValueError(exc.errors()[0]["msg"]) from exc
        parsed_value = getattr(validated_model, field_name)
        if parsed_value is None:
            raise ValueError(f"Could not validate answer for '{field_name}'.")

        new_provenance = {
            "origin": "transcript_quote",
            "source_quote": resolved_quote,
            "voice_recording_id": recording.id,
            "transcript_layer": transcript_layer,
        }
    else:
        raise ValueError(f"Unsupported answer_mode '{answer_mode}'.")

    draft_dict = dict(case.draft_details or PaymentDiscrepancyDetails().model_dump())
    prov_dict = dict(case.field_provenance or {})
    existing_val = draft_dict.get(field_name)
    if field_name == "platform" and existing_val == "other" and prov_dict.get("platform") is None:
        existing_val = None

    if existing_val is not None and existing_val != parsed_value and not resolve_conflict:
        return {
            "status": "conflict_detected",
            "conflict": {
                "field": field_name,
                "existing_value": existing_val,
                "existing_provenance": prov_dict.get(field_name),
                "proposed_value": parsed_value,
                "proposed_provenance": new_provenance,
            },
            "case": service.serialize_case(db, case),
        }

    now = _utcnow()
    draft_dict[field_name] = parsed_value
    prov_dict[field_name] = new_provenance
    case.draft_details = PaymentDiscrepancyDetails.model_validate(draft_dict).model_dump()
    case.field_provenance = prov_dict
    if field_name == "platform" and isinstance(parsed_value, str):
        case.platform = parsed_value
    case.updated_at = now

    _append_timeline_event(
        db,
        case_id=case.id,
        event_type="clarification_answered",
        event_source="worker",
        title=f"Worker answered clarification for '{field_name}'",
        notes=f"Answer mode: {answer_mode}",
        snapshot_payload={
            "field": field_name,
            "previous_value": existing_val,
            "new_value": parsed_value,
            "answer_mode": answer_mode,
            "provenance": new_provenance,
            "resolved_conflict": bool(existing_val is not None and resolve_conflict),
        },
        occurred_at=now,
    )
    db.commit()
    db.refresh(case)
    return {
        "status": "applied",
        "field": field_name,
        "case": service.serialize_case(db, case),
    }
