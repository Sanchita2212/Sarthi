from datetime import datetime, timezone

from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.auth import AuthenticatedUser, require_authenticated_user
from app.core.authorization import TenantContext, require_tenant_context
from app.models.entities import Organization, OrganizationMembership
from uuid import uuid4
from app.main import create_app
from app.models.entities import (
    AttendanceRecord,
    AttendanceSession,
    AuditEvent,
    Beneficiary,
    Community,
    FollowUp,
    Guardian,
    Recommendation,
    RecommendationReview,
)


def _seed_core(client):
    assert client.post("/api/v1/communities", json={"id": "m", "name": "Mandala"}).status_code == 201
    mobilizer = client.post(
        "/api/v1/mobilizers",
        json={"external_id": "M-001", "name": "Priya", "community_id": "m", "pocket": "North"},
    )
    assert mobilizer.status_code == 201
    beneficiary = client.post(
        "/api/v1/beneficiaries",
        json={
            "name": "Example youth",
            "community_id": "m",
            "program": "Life Skills",
            "enrolled_at": "2026-01-01T10:00:00Z",
            "mobilizer_id": mobilizer.json()["data"]["id"],
            "guardian": {"id": "G-TEST", "name": "Example guardian"},
        },
    )
    assert beneficiary.status_code == 201
    return mobilizer.json()["data"]["id"], beneficiary.json()["data"]["id"]


def test_health_and_core_entity_round_trip(client):
    assert client.get("/api/v1/health").json() == {"data": {"status": "ok"}}
    mobilizer_id, beneficiary_id = _seed_core(client)
    response = client.get("/api/v1/beneficiaries", params={"community_id": "m"})
    assert response.status_code == 200
    assert response.json()["data"][0]["id"] == beneficiary_id
    assert response.json()["data"][0]["mobilizer_id"] == mobilizer_id
    assert response.json()["data"][0]["guardian"]["id"] == "G-TEST"


def test_app_factory_settings_configure_database_dependency(db_engine):
    app = create_app(
        Settings(
            app_env="test",
            database_url=SecretStr(str(db_engine.url)),
        )
    )
    app.dependency_overrides[require_authenticated_user] = lambda: AuthenticatedUser(subject="test-user")
    organization = Organization(id=uuid4(), name="Test", slug="test", status="active")
    membership = OrganizationMembership(id=uuid4(), organization=organization, user_id="test-user", role="owner", status="active")
    app.dependency_overrides[require_tenant_context] = lambda: TenantContext(organization=organization, membership=membership)
    with TestClient(app) as test_client:
        response = test_client.post("/api/v1/communities", json={"id": "m", "name": "Mandala"})
    assert response.status_code == 201


def test_attendance_is_atomic_and_same_community_date_is_corrected(client, db_engine):
    _, beneficiary_id = _seed_core(client)
    payload = {
        "community_id": "m",
        "session_date": "2026-02-01T12:00:00Z",
        "records": [{"beneficiary_id": beneficiary_id, "present": True}],
    }
    first = client.post("/api/v1/attendance/sessions", json=payload)
    assert first.status_code == 201
    corrected = {**payload, "records": [{"beneficiary_id": beneficiary_id, "present": False}]}
    second = client.post("/api/v1/attendance/sessions", json=corrected)
    assert second.status_code == 201
    assert second.json()["data"]["session"]["id"] == first.json()["data"]["session"]["id"]
    assert second.json()["data"]["records"][0]["present"] is False
    with Session(db_engine) as session:
        assert session.scalar(select(func.count()).select_from(AttendanceSession)) == 1
        assert session.scalar(select(func.count()).select_from(AttendanceRecord)) == 1
        saved_attendance = session.scalar(
            select(AttendanceRecord).where(AttendanceRecord.beneficiary_id == beneficiary_id)
        )
        assert saved_attendance.present is False

    invalid = {
        "community_id": "m",
        "session_date": "2026-02-02T12:00:00Z",
        "records": [{"beneficiary_id": beneficiary_id, "present": True}, {"beneficiary_id": 99999, "present": True}],
    }
    assert client.post("/api/v1/attendance/sessions", json=invalid).status_code == 422
    with Session(db_engine) as session:
        assert session.scalar(select(func.count()).select_from(AttendanceSession)) == 1


def test_feedback_protection_followup_rules_and_recommendation_lifecycle(client, db_engine):
    mobilizer_id, beneficiary_id = _seed_core(client)
    voice_feedback = {
        "id": "FB-VL-1",
        "community_id": "m",
        "beneficiary_id": beneficiary_id,
        "guardian_id": "G-TEST",
        "mobilizer_id": mobilizer_id,
        "category": "safety",
        "theme": "Safety",
        "outcome": "Safety concern",
        "source": "voice_log",
        "voice_log_id": "VL-1",
        "note": "Concern recorded during voice log",
        "recorded_at": "2026-02-01T12:00:00Z",
    }
    assert client.post("/api/v1/feedback", json=voice_feedback).status_code == 201
    assert client.delete("/api/v1/feedback/FB-VL-1").status_code == 409

    follow_up = {
        "id": "FU-1",
        "beneficiary_id": beneficiary_id,
        "guardian_id": "G-TEST",
        "reason": "safety",
        "priority": "High",
        "mobilizer_id": mobilizer_id,
        "due_at": "2026-02-02T12:00:00Z",
        "feedback_id": "FB-VL-1",
    }
    created_fu = client.post("/api/v1/follow-ups", json=follow_up)
    assert created_fu.status_code == 201
    assert client.post("/api/v1/follow-ups", json={**follow_up, "id": "FU-2"}).status_code == 409
    assert client.post("/api/v1/follow-ups/FU-1/complete", json={"note": "Completed"}).status_code == 200
    assert client.post("/api/v1/follow-ups", json={**follow_up, "id": "FU-2"}).status_code == 201
    completed_fu = client.get("/api/v1/follow-ups", params={"state": "completed"}).json()["data"][0]
    assert completed_fu["history"][-1]["action"] == "completed"

    recommendation = {
        "id": "REC-1",
        "issue_fingerprint": "issue-1",
        "category": "attendance",
        "title": "Review attendance pattern",
        "description": "Review the available attendance evidence.",
        "priority": "Medium",
        "beneficiary_id": beneficiary_id,
        "community_id": "m",
        "evidence_snapshot": [{"type": "feedback", "id": "FB-VL-1"}],
    }
    assert client.post("/api/v1/recommendations", json=recommendation).status_code == 201
    assert client.post("/api/v1/recommendations/REC-1/accept", json={}).status_code == 409
    assert client.post("/api/v1/recommendations/REC-1/review", json={}).status_code == 200
    assert client.post("/api/v1/recommendations/REC-1/accept", json={}).status_code == 200
    final = client.post("/api/v1/recommendations/REC-1/complete", json={})
    assert final.status_code == 200
    assert final.json()["data"]["status"] == "Completed"
    assert final.json()["data"]["evidence_snapshot"] == recommendation["evidence_snapshot"]
    with Session(db_engine) as session:
        assert session.scalar(select(func.count()).select_from(RecommendationReview)) == 3
        assert session.scalar(select(func.count()).select_from(AuditEvent)) >= 8


def test_invalid_foreign_keys_and_multi_record_creation_roll_back(client, db_engine):
    invalid = client.post(
        "/api/v1/beneficiaries",
        json={
            "name": "Orphan",
            "community_id": "missing",
            "program": "Life Skills",
            "enrolled_at": "2026-01-01T10:00:00Z",
        },
    )
    assert invalid.status_code == 422

    _seed_core(client)
    duplicate_guardian = client.post(
        "/api/v1/beneficiaries",
        json={
            "name": "Rollback check",
            "community_id": "m",
            "program": "Life Skills",
            "enrolled_at": datetime.now(timezone.utc).isoformat(),
            "guardian": {"id": "G-TEST", "name": "Duplicate id"},
        },
    )
    assert duplicate_guardian.status_code == 409
    assert len(client.get("/api/v1/beneficiaries").json()["data"]) == 1
    with Session(db_engine) as session:
        assert session.scalar(select(func.count()).select_from(Beneficiary)) == 1
        assert session.scalar(select(func.count()).select_from(Guardian)) == 1
        assert session.scalar(select(func.count()).select_from(Community)) == 1


def test_open_follow_up_unique_constraint_is_enforced_by_database(client, db_engine):
    _, beneficiary_id = _seed_core(client)
    with Session(db_engine) as session:
        session.add_all(
            [
                FollowUp(
                    id="FU-DB-1",
                    beneficiary_id=beneficiary_id,
                    reason="safety",
                    priority="High",
                    due_at=datetime.now(timezone.utc),
                    state="open",
                ),
                FollowUp(
                    id="FU-DB-2",
                    beneficiary_id=beneficiary_id,
                    reason="safety",
                    priority="High",
                    due_at=datetime.now(timezone.utc),
                    state="open",
                ),
            ]
        )
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
        else:
            raise AssertionError("Database must reject concurrent duplicate open follow-ups")
    assert client.get("/api/v1/follow-ups").json()["data"] == []
