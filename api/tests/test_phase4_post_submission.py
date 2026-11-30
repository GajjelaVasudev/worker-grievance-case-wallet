"""Phase 4 tests: complete post-submission routing, submission, follow-up, escalation, and outcome journey."""

from datetime import datetime, timezone
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base, ensure_default_worker, get_db
from app.main import app
from app.models.case import CaseTimelineEvent, EvidenceItem, GrievanceCase, RoutingChannel  # noqa: F401
from app.models.voice import CaseExtractionDraft, VoiceRecording  # noqa: F401
from app.models.worker import WorkerProfile  # noqa: F401
from app.routing.matcher import ensure_routing_seed

PNG_HEADER_BYTES = b"\x89PNG\r\n\x1a\n" + b"\x00" * 48


def _make_client(tmp_path):
    db_file = tmp_path / "phase4_wallet.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    SessionFactory = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    with SessionFactory() as db:
        ensure_default_worker(db)
        ensure_routing_seed(db)

    def override_get_db():
        db = SessionFactory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app), SessionFactory


def test_http_full_post_submission_lifecycle_and_reopen_continuation(tmp_path):
    """End-to-end HTTP test for routing, submission, follow-up, escalation, all 4 outcomes, and reopen continuation."""
    client, _ = _make_client(tmp_path)
    try:
        # 1. Create and confirm case
        create_res = client.post(
            "/api/cases",
            json={
                "category": "payment_discrepancy",
                "platform": "swiggy",
                "summary_title": "Missing surge incentive",
                "details": {
                    "platform": "swiggy",
                    "expected_amount_inr": 1200,
                    "received_amount_inr": 850,
                    "discrepancy_amount_inr": 350,
                    "payout_cycle_raw": "Nov Week 3",
                    "issue_description": "Surge bonus of 350 INR missing after eligible weekend deliveries.",
                },
            },
        )
        assert create_res.status_code == 201
        case = create_res.json()["case"]
        case_id = case["id"]

        # Unverified platform routes stay marked requires_verification; SAMADHAN portal returned with caveat
        assert case["routing"]["route_status"] == "requires_verification"
        assert case["routing"]["platform_channels"] == []
        assert len(case["routing"]["statutory_channels"]) == 1
        assert case["routing"]["statutory_channels"][0]["id"] == "india_samadhan_labour_portal"

        # Confirm locally first (draft gate blocks submission milestones beforehand)
        blocked = client.post(
            f"/api/cases/{case_id}/timeline",
            json={
                "event_type": "worker_reported_submission",
                "title": "Premature submission",
            },
        )
        assert blocked.status_code == 400

        confirm_res = client.post(
            f"/api/cases/{case_id}/confirm",
            json={
                "confirm": True,
                "platform": "swiggy",
                "summary_title": "Missing surge incentive",
                "details": case["draft_details"],
                "worker_confirmation_note": "Verified against payout summary.",
            },
        )
        assert confirm_res.status_code == 200
        assert confirm_res.json()["case"]["status"] == "confirmed"

        # 2. Upload two pieces of supporting evidence
        ev1 = client.post(
            f"/api/cases/{case_id}/evidence",
            data={"evidence_category": "payout_summary", "worker_note": "Weekly payout screen"},
            files={"file": ("payout_summary.png", PNG_HEADER_BYTES, "image/png")},
        )
        assert ev1.status_code == 201
        ev1_id = ev1.json()["uploaded_evidence_id"]

        ev2 = client.post(
            f"/api/cases/{case_id}/evidence",
            data={"evidence_category": "support_communication", "worker_note": "Ticket acknowledgement"},
            files={"file": ("ticket_ack.png", PNG_HEADER_BYTES, "image/png")},
        )
        assert ev2.status_code == 201
        ev2_id = ev2.json()["uploaded_evidence_id"]

        # 3. Record external submission with channel, date/time, reference ID, notes & linked evidence
        submitted_at = datetime(2026, 11, 20, 9, 30, tzinfo=timezone.utc).isoformat()
        sub_res = client.post(
            f"/api/cases/{case_id}/timeline",
            json={
                "event_type": "evidence_backed_submission",
                "title": "Submitted grievance via Swiggy Partner In-App Support",
                "routing_channel_id": "worker_verified_platform_support",
                "channel_label": "Swiggy Official In-App Support / Partner Help",
                "external_reference_id": "SW-TKT-884192",
                "notes": "Submitted payout screen via Partner Help.",
                "linked_evidence_ids": [ev1_id],
                "occurred_at": submitted_at,
            },
        )
        assert sub_res.status_code == 201
        sub_case = sub_res.json()["case"]
        assert sub_case["status"] == "submission_with_evidence"
        sub_ev = sub_case["timeline"][-1]
        assert sub_ev["event_source"] == "worker"
        assert sub_ev["routing_channel_id"] == "worker_verified_platform_support"
        assert sub_ev["snapshot_payload"]["channel_label"] == "Swiggy Official In-App Support / Partner Help"
        assert sub_ev["snapshot_payload"]["platform_receipt_confirmed"] is False
        assert sub_ev["external_reference_id"] == "SW-TKT-884192"
        assert sub_ev["linked_evidence_ids"] == [ev1_id]
        assert sub_ev["occurred_at"].startswith("2026-11-20T09:30:00")

        # 4. Acknowledgement and platform response events
        ack_res = client.post(
            f"/api/cases/{case_id}/timeline",
            json={
                "event_type": "platform_acknowledgement_reported",
                "title": "Ticket assigned to Hub Team",
                "external_reference_id": "SW-TKT-884192",
                "linked_evidence_ids": [ev2_id],
            },
        )
        assert ack_res.status_code == 201
        assert ack_res.json()["case"]["status"] == "acknowledgement_reported"

        resp_res = client.post(
            f"/api/cases/{case_id}/timeline",
            json={
                "event_type": "platform_response_reported",
                "title": "Platform requested wait of 48 hours",
                "notes": "Support asked to wait for next reconciliation cycle.",
            },
        )
        assert resp_res.status_code == 201
        assert resp_res.json()["case"]["status"] == "response_reported"

        # 5. Follow-up event (no response / reminder tracking — NOT an outcome)
        followup_res = client.post(
            f"/api/cases/{case_id}/timeline",
            json={
                "event_type": "follow_up_reported",
                "title": "Sent follow-up reminder after 48 hours",
                "notes": "No payout adjustment received yet; sent reminder.",
                "external_reference_id": "SW-TKT-884192",
            },
        )
        assert followup_res.status_code == 201
        assert followup_res.json()["case"]["status"] == "follow_up_reported"

        # 6. Escalation event (e.g. SAMADHAN portal)
        esc_res = client.post(
            f"/api/cases/{case_id}/timeline",
            json={
                "event_type": "escalation_reported",
                "title": "Escalated complaint to SAMADHAN Portal",
                "routing_channel_id": "india_samadhan_labour_portal",
                "channel_label": "SAMADHAN Portal (Ministry of Labour & Employment)",
                "external_reference_id": "SAM-2026-091",
                "linked_evidence_ids": [ev1_id, ev2_id],
            },
        )
        assert esc_res.status_code == 201
        assert esc_res.json()["case"]["status"] == "escalation_reported"

        # 7. Outcome validation: outcome_reported requires explicit outcome
        bad_outcome = client.post(
            f"/api/cases/{case_id}/timeline",
            json={"event_type": "outcome_reported", "title": "Missing outcome type"},
        )
        assert bad_outcome.status_code == 400

        # Invalid outcome name ("no_response") rejected by schema
        invalid_outcome = client.post(
            f"/api/cases/{case_id}/timeline",
            json={
                "event_type": "outcome_reported",
                "title": "No Response",
                "outcome": "no_response",
            },
        )
        assert invalid_outcome.status_code == 422

        # Record 'unresolved' outcome first -> verify case stays reopenable & updatable!
        unresolved_res = client.post(
            f"/api/cases/{case_id}/timeline",
            json={
                "event_type": "outcome_reported",
                "title": "Outcome recorded: Unresolved",
                "outcome": "unresolved",
                "notes": "Initial escalation still unpaid.",
                "unresolved_summary": "350 INR surge still pending.",
                "amount_recovered_inr": 0,
                "remaining_dispute_inr": 350,
            },
        )
        assert unresolved_res.status_code == 201
        assert unresolved_res.json()["case"]["status"] == "unresolved"

        # Reopen case via GET /api/cases/{id} and continue with follow-up + partially_resolved + rejected + resolved
        reopened = client.get(f"/api/cases/{case_id}")
        assert reopened.status_code == 200
        assert reopened.json()["case"]["status"] == "unresolved"

        # Append follow-up AFTER unresolved -> must succeed!
        cont_res = client.post(
            f"/api/cases/{case_id}/timeline",
            json={
                "event_type": "follow_up_reported",
                "title": "Followed up with conciliation officer",
                "routing_channel_id": "india_samadhan_labour_portal",
            },
        )
        assert cont_res.status_code == 201
        assert cont_res.json()["case"]["status"] == "follow_up_reported"

        # Test remaining outcome statuses cleanly: partially_resolved, rejected, resolved
        for status_val, recovered, remaining in [
            ("partially_resolved", 250, 100),
            ("rejected", 0, 350),
            ("resolved", 350, 0),
        ]:
            out_res = client.post(
                f"/api/cases/{case_id}/timeline",
                json={
                    "event_type": "outcome_reported",
                    "title": f"Outcome recorded: {status_val}",
                    "outcome": status_val,
                    "notes": f"Recorded outcome status {status_val}.",
                    "amount_recovered_inr": recovered,
                    "remaining_dispute_inr": remaining,
                    "linked_evidence_ids": [ev1_id],
                },
            )
            assert out_res.status_code == 201
            out_case = out_res.json()["case"]
            assert out_case["status"] == status_val
            latest_ev = out_case["timeline"][-1]
            assert latest_ev["snapshot_payload"]["outcome"] == status_val
            assert latest_ev["snapshot_payload"]["worker_recorded_outcome"] is True
            assert latest_ev["snapshot_payload"]["platform_receipt_confirmed"] is False

        # Reopen again and confirm complete chronological append-only timeline preserved
        final_get = client.get(f"/api/cases/{case_id}")
        assert final_get.status_code == 200
        timeline = final_get.json()["case"]["timeline"]
        event_types = [ev["event_type"] for ev in timeline]
        assert event_types == [
            "case_created",
            "case_confirmed",
            "evidence_added",
            "evidence_added",
            "evidence_backed_submission",
            "platform_acknowledgement_reported",
            "platform_response_reported",
            "follow_up_reported",
            "escalation_reported",
            "outcome_reported",
            "follow_up_reported",
            "outcome_reported",
            "outcome_reported",
            "outcome_reported",
        ]
    finally:
        app.dependency_overrides.clear()
