"""REST API endpoints for dynamic conversational clarification of grievance cases."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.cases import service
from app.core.config import Settings, get_settings
from app.core.database import ensure_default_worker, get_db
from app.schemas.voice import ClarificationAnswerRequest
from app.voice.clarification import build_clarification_plan, submit_clarification_answer

router = APIRouter(prefix="/api/cases/{case_id}/clarification", tags=["clarification"])


def _worker_id(db: Session = Depends(get_db), settings: Settings = Depends(get_settings)) -> str:
    return ensure_default_worker(db, is_demo=settings.public_demo_mode)


@router.get("")
def get_case_clarification_plan(
    case_id: str,
    skipped: str | None = Query(default=None),
    db: Session = Depends(get_db),
    worker_id: str = Depends(_worker_id),
) -> dict:
    """Return prioritized, non-duplicated clarification questions for the case."""
    case = service.get_case_or_none(db, case_id=case_id, worker_id=worker_id)
    if case is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Case not found")
    skipped_set = {token.strip() for token in (skipped or "").split(",") if token.strip()}
    return {
        "clarification": build_clarification_plan(case, skipped_fields=skipped_set),
    }


@router.post("/answer")
def answer_clarification_question(
    case_id: str,
    payload: ClarificationAnswerRequest,
    db: Session = Depends(get_db),
    worker_id: str = Depends(_worker_id),
) -> dict:
    """Safely associate a manual or voice-linked answer with a case field without silent overwrites."""
    case = service.get_case_or_none(db, case_id=case_id, worker_id=worker_id)
    if case is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Case not found")

    try:
        result = submit_clarification_answer(
            db,
            case=case,
            field_name=payload.field_name,
            answer_mode=payload.answer_mode,
            manual_value=payload.manual_value,
            voice_recording_id=payload.voice_recording_id,
            transcript_layer=payload.transcript_layer,
            source_quote=payload.source_quote,
            resolve_conflict=payload.resolve_conflict,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return {
        **result,
        "clarification": build_clarification_plan(case),
    }
