"""Phase 3 Task 9 tests: dynamic conversational clarification, voice/manual answers, provenance, skips, and conflicts."""

import json
import subprocess

import httpx
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.adapters.gemini_llm import GeminiLLMProvider
from app.adapters.sarvam_asr import SarvamASRProvider
from app.core.config import Settings, get_settings
from app.core.database import Base, get_db
from app.main import app
from app.models.case import CaseTimelineEvent, EvidenceItem, GrievanceCase, RoutingChannel  # noqa: F401
from app.models.voice import CaseExtractionDraft, VoiceRecording  # noqa: F401
from app.models.worker import WorkerProfile  # noqa: F401
from app.voice.clarification import build_clarification_plan


def _make_wav_bytes(tmp_path, name: str = "t9.wav") -> bytes:
    target = tmp_path / name
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1.1", str(target)],
        check=True,
    )
    return target.read_bytes()


def _blank_llm_payload() -> dict:
    null_entry = {"value": None, "source_quote": None}
    return {
        "platform": dict(null_entry),
        "grievance_category": dict(null_entry),
        "short_issue_summary": dict(null_entry),
        "disputed_amount": dict(null_entry),
        "currency": dict(null_entry),
        "relevant_period": dict(null_entry),
        "work_completed": dict(null_entry),
        "expected_payment_amount": dict(null_entry),
        "actual_payment_amount": dict(null_entry),
        "incentive_scheme_name": dict(null_entry),
        "work_city": dict(null_entry),
        "prior_ticket_id": dict(null_entry),
        "previous_support_contacts": dict(null_entry),
        "support_responses": dict(null_entry),
        "missing_information": [],
        "suggested_followup_questions": [],
    }


def _build_client(tmp_path, *, asr_provider: str = "none", sarvam_key: str = "", llm_provider: str = "none", gemini_key: str = "") -> TestClient:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def _enable_fks(dbapi_conn, _):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    test_settings = Settings(
        _env_file=None,
        database_url="sqlite://",
        evidence_storage_dir=str(tmp_path / "evidence"),
        asr_provider=asr_provider,
        sarvam_api_key=sarvam_key,
        llm_provider=llm_provider,
        gemini_api_key=gemini_key,
        gemini_model="gemini-3.6-flash",
    )

    def _override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: test_settings
    return TestClient(app)


def test_dynamic_clarification_queue_deduplication_priority_and_category_guard(tmp_path, monkeypatch):
    """Queue reflects category, prioritizes platform/amount/period, promotes incentive dynamically, and avoids duplicates."""
    # Unsupported category guard (without inventing deduction/suspension flows)
    dummy_case = GrievanceCase(
        id="c-other",
        worker_id="w1",
        case_code="CASE-OTHER",
        category="account_suspension",
        platform="uber",
        status="draft",
    )
    unsupported = build_clarification_plan(dummy_case)
    assert unsupported["supported"] is False
    assert unsupported["questions"] == []

    # Mock Gemini extraction: leaves platform, disputed_amount, payout_cycle_raw missing,
    # rejects expected_amount_inr (clarification_required), and mentions incentive -> promotes incentive_scheme_name
    payload = _blank_llm_payload()
    payload.update(
        {
            "grievance_category": {"value": "payment_discrepancy", "source_quote": "incentive payout was missed"},
            "short_issue_summary": {
                "value": "Incentive payout was missed",
                "source_quote": "My incentive payout was missed",
            },
            # Deliberately ungrounded amount -> rejected into stripped_ungrounded_fields
            "expected_payment_amount": {"value": 3000, "source_quote": "My incentive payout was missed"},
        }
    )
    gemini_transport = httpx.MockTransport(
        lambda _req: httpx.Response(
            200,
            json={
                "candidates": [
                    {"content": {"parts": [{"text": json.dumps(payload)}], "role": "model"}, "finishReason": "STOP"}
                ]
            },
        )
    )
    orig_gemini_init = GeminiLLMProvider.__init__
    monkeypatch.setattr(
        GeminiLLMProvider,
        "__init__",
        lambda self, settings, *, transport=None, timeout_seconds=30.0: orig_gemini_init(
            self, settings, transport=gemini_transport, timeout_seconds=timeout_seconds
        ),
    )

    client = _build_client(tmp_path, llm_provider="gemini", gemini_key="AIzaSyTestKey9")
    try:
        case_id = client.post("/api/cases", json={"category": "payment_discrepancy", "platform": "other", "details": {}}).json()["case"]["id"]
        rec_id = client.post(
            f"/api/cases/{case_id}/voice",
            files={"file": ("c.wav", _make_wav_bytes(tmp_path), "audio/wav")},
        ).json()["recording"]["id"]
        client.patch(
            f"/api/cases/{case_id}/voice/{rec_id}/transcript",
            json={"worker_edited_transcript": "My incentive payout was missed."},
        )
        client.post(
            f"/api/cases/{case_id}/voice/{rec_id}/extract",
            json={"consent_granted": True, "transcript_approved_by_worker": True, "transcript_layer": "worker_edited_transcript"},
        )

        clar = client.get(f"/api/cases/{case_id}/clarification").json()["clarification"]
        assert clar["supported"] is True
        fields = [q["field"] for q in clar["questions"]]
        # No duplicates
        assert len(fields) == len(set(fields))
        # Rejected claim expected_amount_inr appears once with clarification_required before normal missing items
        assert fields[0] == "expected_amount_inr"
        assert clar["questions"][0]["question_type"] == "clarification_required"
        # Core priority order: platform -> discrepancy_amount_inr -> payout_cycle_raw
        assert fields.index("platform") < fields.index("discrepancy_amount_inr") < fields.index("payout_cycle_raw")
        # Incentive was mentioned -> incentive_scheme_name promoted to necessary; prior_ticket_id stays optional
        q_by_field = {q["field"]: q for q in clar["questions"]}
        assert q_by_field["incentive_scheme_name"]["necessity"] == "necessary"
        assert q_by_field["prior_ticket_id"]["optional"] is True
        assert q_by_field["support_response_summary"]["optional"] is True
        # Already populated issue_description is NOT re-asked
        assert "issue_description" not in fields
    finally:
        app.dependency_overrides.clear()


def test_clarification_voice_manual_answers_conflicts_skips_and_confirmation(tmp_path, monkeypatch):
    """Test manual/voice answers without Gemini calls, provenance, conflict safety, skips, and optional confirmation."""
    sarvam_calls = 0

    def sarvam_handler(_req: httpx.Request) -> httpx.Response:
        nonlocal sarvam_calls
        sarvam_calls += 1
        return httpx.Response(
            200,
            json={
                "request_id": "req-t9-1",
                "transcript": "I deliver for Swiggy and my missing payment is 850 rupees.",
                "language_code": "en-IN",
                "language_probability": 0.99,
            },
        )

    orig_sarvam_init = SarvamASRProvider.__init__
    monkeypatch.setattr(
        SarvamASRProvider,
        "__init__",
        lambda self, settings, *, transport=None, timeout_seconds=30.0: orig_sarvam_init(
            self, settings, transport=httpx.MockTransport(sarvam_handler), timeout_seconds=timeout_seconds
        ),
    )

    gemini_calls = 0

    def gemini_handler(_req: httpx.Request) -> httpx.Response:
        nonlocal gemini_calls
        gemini_calls += 1
        return httpx.Response(500, json={})

    orig_gemini_init = GeminiLLMProvider.__init__
    monkeypatch.setattr(
        GeminiLLMProvider,
        "__init__",
        lambda self, settings, *, transport=None, timeout_seconds=30.0: orig_gemini_init(
            self, settings, transport=httpx.MockTransport(gemini_handler), timeout_seconds=timeout_seconds
        ),
    )

    client = _build_client(
        tmp_path,
        asr_provider="sarvam",
        sarvam_key="sk_test_sarvam",
        llm_provider="gemini",
        gemini_key="AIzaSyTestKey9",
    )
    try:
        case_id = client.post("/api/cases", json={"category": "payment_discrepancy", "platform": "other", "details": {}}).json()["case"]["id"]

        # 1. One-question-at-a-time: first question is platform
        q1 = client.get(f"/api/cases/{case_id}/clarification").json()["clarification"]["next_question"]
        assert q1["field"] == "platform"

        # Manual answer for platform -> worker_input provenance
        ans_platform = client.post(
            f"/api/cases/{case_id}/clarification/answer",
            json={"field_name": "platform", "answer_mode": "manual", "manual_value": "swiggy"},
        )
        assert ans_platform.status_code == 200
        assert ans_platform.json()["status"] == "applied"
        assert ans_platform.json()["case"]["platform"] == "swiggy"
        assert ans_platform.json()["case"]["field_provenance"]["platform"]["origin"] == "worker_input"
        assert gemini_calls == 0

        # 2. Next question dynamically advances to discrepancy_amount_inr
        q2 = ans_platform.json()["clarification"]["next_question"]
        assert q2["field"] == "discrepancy_amount_inr"

        # Upload voice answer -> consent -> Sarvam ASR -> edit transcript -> apply voice answer (ZERO Gemini calls)
        rec_id = client.post(
            f"/api/cases/{case_id}/voice",
            files={"file": ("ans.wav", _make_wav_bytes(tmp_path), "audio/wav")},
        ).json()["recording"]["id"]
        assert client.post(f"/api/cases/{case_id}/voice/{rec_id}/transcribe", json={"consent_granted": False}).status_code == 400
        tr = client.post(f"/api/cases/{case_id}/voice/{rec_id}/transcribe", json={"consent_granted": True})
        assert tr.status_code == 200
        assert sarvam_calls == 1

        edited_text = "My missing Swiggy payment is 850 rupees for last week."
        ed = client.patch(
            f"/api/cases/{case_id}/voice/{rec_id}/transcript",
            json={"worker_edited_transcript": edited_text},
        )
        assert ed.status_code == 200
        # Original Sarvam transcript stays untouched
        assert ed.json()["recording"]["raw_transcript"] == "I deliver for Swiggy and my missing payment is 850 rupees."

        ans_amount = client.post(
            f"/api/cases/{case_id}/clarification/answer",
            json={
                "field_name": "discrepancy_amount_inr",
                "answer_mode": "voice",
                "voice_recording_id": rec_id,
                "transcript_layer": "worker_edited_transcript",
                "source_quote": "850 rupees",
            },
        )
        assert ans_amount.status_code == 200
        assert ans_amount.json()["status"] == "applied"
        assert ans_amount.json()["case"]["draft_details"]["discrepancy_amount_inr"] == 850.0
        prov_amt = ans_amount.json()["case"]["field_provenance"]["discrepancy_amount_inr"]
        assert prov_amt["origin"] == "transcript_quote"
        assert prov_amt["voice_recording_id"] == rec_id
        assert prov_amt["transcript_layer"] == "worker_edited_transcript"
        assert prov_amt["source_quote"] == "850 rupees"
        assert gemini_calls == 0

        # 3. Conflicting answer on discrepancy_amount_inr MUST NOT overwrite silently
        conflict_resp = client.post(
            f"/api/cases/{case_id}/clarification/answer",
            json={"field_name": "discrepancy_amount_inr", "answer_mode": "manual", "manual_value": 1200},
        )
        assert conflict_resp.status_code == 200
        assert conflict_resp.json()["status"] == "conflict_detected"
        assert conflict_resp.json()["conflict"]["existing_value"] == 850.0
        assert conflict_resp.json()["conflict"]["proposed_value"] == 1200.0
        assert conflict_resp.json()["case"]["draft_details"]["discrepancy_amount_inr"] == 850.0

        # Explicit conflict resolution updates cleanly
        resolved_resp = client.post(
            f"/api/cases/{case_id}/clarification/answer",
            json={
                "field_name": "discrepancy_amount_inr",
                "answer_mode": "manual",
                "manual_value": 1200,
                "resolve_conflict": True,
            },
        )
        assert resolved_resp.status_code == 200
        assert resolved_resp.json()["status"] == "applied"
        assert resolved_resp.json()["case"]["draft_details"]["discrepancy_amount_inr"] == 1200.0

        # 4. Answer payout_cycle_raw and issue_description; skip optional fields cleanly
        client.post(
            f"/api/cases/{case_id}/clarification/answer",
            json={"field_name": "payout_cycle_raw", "answer_mode": "manual", "manual_value": "last week"},
        )
        client.post(
            f"/api/cases/{case_id}/clarification/answer",
            json={
                "field_name": "issue_description",
                "answer_mode": "manual",
                "manual_value": "Swiggy weekly payout short by 1200 rupees",
            },
        )

        # Skip optional questions -> moved to skipped_questions, does NOT block confirmation
        skipped_plan = client.get(f"/api/cases/{case_id}/clarification?skipped=prior_ticket_id,work_city").json()["clarification"]
        assert {q["field"] for q in skipped_plan["skipped_questions"]} == {"prior_ticket_id", "work_city"}
        assert "prior_ticket_id" not in [q["field"] for q in skipped_plan["questions"]]

        # 5. Confirm case even with optional fields null/skipped
        draft_details = client.get(f"/api/cases/{case_id}").json()["case"]["draft_details"]
        confirmed = client.post(
            f"/api/cases/{case_id}/confirm",
            json={"confirm": True, "platform": "swiggy", "details": draft_details},
        )
        assert confirmed.status_code == 200
        assert confirmed.json()["case"]["status"] == "confirmed"
        assert confirmed.json()["case"]["confirmed_details"]["prior_ticket_id"] is None

        # 6. Further clarification mutations blocked on confirmed case
        locked = client.post(
            f"/api/cases/{case_id}/clarification/answer",
            json={"field_name": "work_city", "answer_mode": "manual", "manual_value": "Pune"},
        )
        assert locked.status_code == 400
    finally:
        app.dependency_overrides.clear()


def test_clarification_keyless_mode_works_with_manual_and_voice_entry(tmp_path):
    """Clarification works end-to-end without Sarvam or Gemini API keys."""
    client = _build_client(tmp_path, asr_provider="none", sarvam_key="", llm_provider="none", gemini_key="")
    try:
        case_id = client.post("/api/cases", json={"category": "payment_discrepancy", "platform": "other", "details": {}}).json()["case"]["id"]
        rec_id = client.post(
            f"/api/cases/{case_id}/voice",
            files={"file": ("k.wav", _make_wav_bytes(tmp_path, "keyless9.wav"), "audio/wav")},
        ).json()["recording"]["id"]
        client.patch(
            f"/api/cases/{case_id}/voice/{rec_id}/transcript",
            json={"worker_edited_transcript": "Zomato missing 500 rupees"},
        )
        # Voice-linked answer using manual transcript in keyless mode
        r1 = client.post(
            f"/api/cases/{case_id}/clarification/answer",
            json={
                "field_name": "platform",
                "answer_mode": "voice",
                "voice_recording_id": rec_id,
                "transcript_layer": "worker_edited_transcript",
                "source_quote": "Zomato",
            },
        )
        assert r1.status_code == 200
        assert r1.json()["case"]["platform"] == "zomato"
        r2 = client.post(
            f"/api/cases/{case_id}/clarification/answer",
            json={"field_name": "issue_description", "answer_mode": "manual", "manual_value": "Zomato missing 500 rupees"},
        )
        assert r2.status_code == 200
        details = r2.json()["case"]["draft_details"]
        conf = client.post(f"/api/cases/{case_id}/confirm", json={"confirm": True, "platform": "zomato", "details": details})
        assert conf.status_code == 200
        assert conf.json()["case"]["status"] == "confirmed"
    finally:
        app.dependency_overrides.clear()
