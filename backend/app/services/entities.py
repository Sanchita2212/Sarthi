from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.entities import (
    AttendanceRecord,
    AttendanceSession,
    Beneficiary,
    Community,
    CommunitySession,
    Feedback,
    FollowUp,
    FollowUpHistory,
    Guardian,
    Mobilizer,
    Recommendation,
    RecommendationReview,
    Visit,
)
from app.repositories.entities import get_record, list_records, record_audit


class MissingRecord(Exception):
    pass


class InvalidReference(Exception):
    pass


class InvalidTransition(Exception):
    pass


class DuplicateFollowUp(Exception):
    pass


class ProtectedRecord(Exception):
    pass


def _organization_id(session: Session) -> str | None:
    return session.info.get("organization_id")


def _exists(session: Session, model, key: object, record_id: object, *, optional: bool = False) -> None:
    if record_id is None and optional:
        return
    if get_record(session, model, record_id) is None:
        raise InvalidReference(f"{key} does not refer to an existing record")


def _validate_mobilizer_community(session: Session, community_id: str, mobilizer_id: int | None) -> None:
    if mobilizer_id is None:
        return
    mobilizer = get_record(session, Mobilizer, mobilizer_id)
    if mobilizer is None or mobilizer.community_id != community_id:
        raise InvalidReference("mobilizer_id must refer to a mobilizer assigned to the community")


def validate_mobilizer_community(session: Session, community_id: str, mobilizer_id: int) -> None:
    _validate_mobilizer_community(session, community_id, mobilizer_id)


def validate_community(session: Session, community_id: str) -> None:
    _exists(session, Community, "community_id", community_id)


def list_entities(session: Session, model, *, limit: int, offset: int, filters: dict | None = None):
    statement_order = getattr(model, "id", None)
    return list_records(session, model, limit=limit, offset=offset, filters=filters, order_by=statement_order)


def create_entity(session: Session, model, values: dict, *, entity_type: str, entity_id: object | None = None):
    organization_id = session.info.get("organization_id")
    record_values = values.copy()
    if organization_id is not None and hasattr(model, "organization_id"):
        record_values["organization_id"] = organization_id
    record = model(**record_values)
    session.add(record)
    session.flush()
    record_audit(session, action=f"{entity_type}.created", entity_type=entity_type, entity_id=entity_id or record.id, next_value={"created": True})
    session.commit()
    session.refresh(record)
    return record


def update_entity(session: Session, model, record_id: object, values: dict, *, entity_type: str):
    record = get_record(session, model, record_id)
    if record is None:
        raise MissingRecord
    previous = {key: getattr(record, key) for key in values}
    for key, value in values.items():
        setattr(record, key, value)
    session.flush()
    next_value = {key: getattr(record, key) for key in values}
    record_audit(
        session,
        action=f"{entity_type}.updated",
        entity_type=entity_type,
        entity_id=record_id,
        previous_value=previous,
        next_value=next_value,
    )
    session.commit()
    session.refresh(record)
    return record


def delete_community(session: Session, community_id: str) -> None:
    record = get_record(session, Community, community_id)
    if record is None:
        raise MissingRecord
    record_audit(session, action="community.deleted", entity_type="community", entity_id=community_id)
    session.delete(record)
    session.commit()


def create_beneficiary(session: Session, values: dict):
    values = values.copy()
    organization_id = _organization_id(session)
    guardian_values = values.pop("guardian", None)
    _exists(session, Community, "community_id", values["community_id"])
    if values.get("referrer_beneficiary_id") is not None:
        _exists(session, Beneficiary, "referrer_beneficiary_id", values["referrer_beneficiary_id"])
    _validate_mobilizer_community(session, values["community_id"], values.get("mobilizer_id"))
    record_values = values.copy()
    if organization_id is not None:
        record_values["organization_id"] = organization_id
    record = Beneficiary(**record_values)
    session.add(record)
    session.flush()
    if guardian_values:
        guardian_values = guardian_values.copy()
        guardian_id = guardian_values.pop("id", None) or f"G-{uuid4().hex[:12]}"
        session.add(Guardian(id=guardian_id, beneficiary_id=record.id, organization_id=organization_id, **guardian_values))
    record_audit(session, action="beneficiary.created", entity_type="beneficiary", entity_id=record.id)
    session.commit()
    return get_record(session, Beneficiary, record.id)


def update_beneficiary(session: Session, beneficiary_id: int, values: dict):
    record = get_record(session, Beneficiary, beneficiary_id)
    if record is None:
        raise MissingRecord
    values = values.copy()
    guardian_values = values.pop("guardian", None)
    next_community = values.get("community_id", record.community_id)
    next_mobilizer = values.get("mobilizer_id", record.mobilizer_id)
    _exists(session, Community, "community_id", next_community)
    if values.get("referrer_beneficiary_id") is not None:
        _exists(session, Beneficiary, "referrer_beneficiary_id", values["referrer_beneficiary_id"])
    _validate_mobilizer_community(session, next_community, next_mobilizer)
    previous = {key: getattr(record, key) for key in values}
    for key, value in values.items():
        setattr(record, key, value)
    if guardian_values is not None:
        guardian = record.guardian
        if guardian is None:
            guardian_values = guardian_values.copy()
            guardian_id = guardian_values.pop("id", None) or f"G-{uuid4().hex[:12]}"
            session.add(Guardian(id=guardian_id, beneficiary_id=record.id, organization_id=_organization_id(session), **guardian_values))
        else:
            guardian_data = guardian_values.copy()
            guardian_data.pop("id", None)
            for key, value in guardian_data.items():
                setattr(guardian, key, value)
    session.flush()
    record_audit(
        session,
        action="beneficiary.updated",
        entity_type="beneficiary",
        entity_id=record.id,
        previous_value=previous or None,
        next_value={key: getattr(record, key) for key in values} or {"guardian_updated": guardian_values is not None},
    )
    session.commit()
    return get_record(session, Beneficiary, record.id)


def create_attendance(session: Session, values: dict):
    values = values.copy()
    organization_id = _organization_id(session)
    rows = values.pop("records")
    community_id = values["community_id"]
    _exists(session, Community, "community_id", community_id)
    _exists(session, Mobilizer, "recorded_by_mobilizer_id", values.get("recorded_by_mobilizer_id"), optional=True)
    if len({row["beneficiary_id"] for row in rows}) != len(rows):
        raise InvalidReference("each beneficiary may appear only once in an attendance submission")
    for row in rows:
        beneficiary = get_record(session, Beneficiary, row["beneficiary_id"])
        if beneficiary is None or beneficiary.community_id != community_id:
            raise InvalidReference("attendance beneficiaries must exist in the selected community")
    session_date = values["session_date"]
    existing = session.scalar(
        select(AttendanceSession).where(
            AttendanceSession.community_id == community_id,
            AttendanceSession.session_date == session_date,
            AttendanceSession.organization_id == organization_id,
        )
    )
    if existing is None:
        record_id = values.get("id") or f"AS-{uuid4().hex[:12]}"
        attendance_session = AttendanceSession(
            id=record_id,
            community_id=community_id,
            session_date=session_date,
            recorded_by_mobilizer_id=values.get("recorded_by_mobilizer_id"),
            organization_id=organization_id,
        )
        session.add(attendance_session)
        session.flush()
    else:
        attendance_session = existing
        attendance_session.recorded_by_mobilizer_id = values.get("recorded_by_mobilizer_id")
        existing_by_bid = {record.beneficiary_id: record for record in attendance_session.records}
        for row in rows:
            old = existing_by_bid.get(row["beneficiary_id"])
            if old is not None:
                old.present = row["present"]
    existing_ids = {row.beneficiary_id for row in attendance_session.records}
    for row in rows:
        if row["beneficiary_id"] not in existing_ids:
            attendance_session.records.append(
                AttendanceRecord(beneficiary_id=row["beneficiary_id"], present=row["present"], organization_id=organization_id)
            )
    record_audit(
        session,
        action="attendance.session_recorded",
        entity_type="attendance_session",
        entity_id=attendance_session.id,
        next_value={"community_id": community_id, "records": len(rows)},
    )
    session.flush()
    result = {
        "session": attendance_session,
        "records": list(attendance_session.records),
    }
    session.commit()
    return result


def create_visit(session: Session, values: dict):
    beneficiary = get_record(session, Beneficiary, values["beneficiary_id"])
    if beneficiary is None:
        raise InvalidReference("beneficiary_id does not refer to an existing record")
    _validate_mobilizer_community(session, beneficiary.community_id, values["mobilizer_id"])
    return create_entity(session, Visit, values, entity_type="visit")


def create_feedback(session: Session, values: dict):
    _exists(session, Community, "community_id", values["community_id"])
    beneficiary = get_record(session, Beneficiary, values.get("beneficiary_id")) if values.get("beneficiary_id") is not None else None
    if values.get("beneficiary_id") is not None and beneficiary is None:
        raise InvalidReference("beneficiary_id does not refer to an existing record")
    if beneficiary is not None and beneficiary.community_id != values["community_id"]:
        raise InvalidReference("beneficiary_id must belong to community_id")
    guardian = get_record(session, Guardian, values.get("guardian_id")) if values.get("guardian_id") else None
    if values.get("guardian_id") and (guardian is None or (beneficiary and guardian.beneficiary_id != beneficiary.id)):
        raise InvalidReference("guardian_id must belong to the selected beneficiary")
    _validate_mobilizer_community(session, values["community_id"], values["mobilizer_id"])
    if values.get("voice_log_id") and values["source"] != "voice_log":
        raise InvalidReference("voice_log_id requires source=voice_log")
    return create_entity(session, Feedback, values, entity_type="feedback")


def delete_feedback(session: Session, feedback_id: str) -> None:
    record = get_record(session, Feedback, feedback_id)
    if record is None:
        raise MissingRecord
    if record.source == "voice_log" or record.voice_log_id:
        raise ProtectedRecord
    record_audit(session, action="feedback.deleted", entity_type="feedback", entity_id=feedback_id)
    session.delete(record)
    session.commit()


def create_follow_up(session: Session, values: dict):
    organization_id = _organization_id(session)
    beneficiary = get_record(session, Beneficiary, values["beneficiary_id"])
    if beneficiary is None:
        raise InvalidReference("beneficiary_id does not refer to an existing record")
    if values.get("guardian_id"):
        guardian = get_record(session, Guardian, values["guardian_id"])
        if guardian is None or guardian.beneficiary_id != beneficiary.id:
            raise InvalidReference("guardian_id must belong to the selected beneficiary")
    _validate_mobilizer_community(
        session, beneficiary.community_id, values.get("mobilizer_id")
    )
    if values.get("feedback_id"):
        feedback = get_record(session, Feedback, values["feedback_id"])
        if feedback is None or feedback.beneficiary_id != beneficiary.id:
            raise InvalidReference("feedback_id must belong to the selected beneficiary")
    duplicate = session.scalar(
        select(FollowUp.id).where(
            FollowUp.beneficiary_id == values["beneficiary_id"],
            FollowUp.reason == values["reason"],
            FollowUp.state == "open",
            FollowUp.organization_id == organization_id,
        )
    )
    if duplicate:
        raise DuplicateFollowUp
    record = FollowUp(**values, state="open", organization_id=organization_id)
    session.add(record)
    session.flush()
    session.add(
        FollowUpHistory(
            follow_up_id=record.id,
            organization_id=organization_id,
            action="created",
            occurred_at=datetime.now(timezone.utc),
            next_value={"reason": record.reason, "priority": record.priority, "due_at": record.due_at.isoformat()},
        )
    )
    record_audit(session, action="follow_up.created", entity_type="follow_up", entity_id=record.id)
    session.commit()
    return get_record(session, FollowUp, record.id)


def transition_follow_up(session: Session, follow_up_id: str, action: str, *, actor: str, reason: str | None = None, value=None):
    record = get_record(session, FollowUp, follow_up_id)
    if record is None:
        raise MissingRecord
    record = session.scalar(
        select(FollowUp).options(selectinload(FollowUp.history)).where(
            FollowUp.id == follow_up_id,
            FollowUp.organization_id == session.info.get("organization_id"),
        )
    )
    if record is None:
        raise MissingRecord
    if record.state != "open":
        raise InvalidTransition
    old_value = {"due_at": record.due_at.isoformat(), "mobilizer_id": record.mobilizer_id, "state": record.state}
    if action == "completed":
        record.state = "completed"
        record.completed_at = datetime.now(timezone.utc)
        if value:
            record.notes = value
    elif action == "rescheduled":
        record.due_at = value
    elif action == "reassigned":
        _exists(session, Mobilizer, "mobilizer_id", value)
        beneficiary = get_record(session, Beneficiary, record.beneficiary_id)
        _validate_mobilizer_community(session, beneficiary.community_id, value)
        record.mobilizer_id = value
    else:
        raise InvalidTransition
    new_value = {"due_at": record.due_at.isoformat(), "mobilizer_id": record.mobilizer_id, "state": record.state}
    session.add(
        FollowUpHistory(
            follow_up_id=record.id,
            organization_id=_organization_id(session),
            action=action,
            occurred_at=datetime.now(timezone.utc),
            actor=actor,
            reason=reason,
            previous_value=old_value,
            next_value=new_value,
        )
    )
    record_audit(
        session,
        action=f"follow_up.{action}",
        entity_type="follow_up",
        entity_id=record.id,
        previous_value=old_value,
        next_value=new_value,
        actor=actor,
    )
    session.commit()
    return get_record(session, FollowUp, record.id)


def create_recommendation(session: Session, values: dict):
    _exists(session, Beneficiary, "beneficiary_id", values.get("beneficiary_id"), optional=True)
    _exists(session, Community, "community_id", values.get("community_id"), optional=True)
    _exists(session, Recommendation, "predecessor_id", values.get("predecessor_id"), optional=True)
    record = Recommendation(**values, status="New", organization_id=_organization_id(session))
    session.add(record)
    session.flush()
    record_audit(session, action="recommendation.created", entity_type="recommendation", entity_id=record.id)
    session.commit()
    return get_record(session, Recommendation, record.id)


def create_community_session(session: Session, values: dict):
    _exists(session, Community, "community_id", values["community_id"])
    _validate_mobilizer_community(session, values["community_id"], values.get("mobilizer_id"))
    record = CommunitySession(**values, organization_id=_organization_id(session))
    session.add(record)
    session.flush()
    record_audit(session, action="community_session.created", entity_type="community_session", entity_id=record.id)
    session.commit()
    return get_record(session, CommunitySession, record.id)


def transition_recommendation(session: Session, recommendation_id: str, action: str, *, actor: str, reason: str | None = None):
    record = session.scalar(
        select(Recommendation)
        .options(selectinload(Recommendation.review_history))
        .where(
            Recommendation.id == recommendation_id,
            Recommendation.organization_id == session.info.get("organization_id"),
        )
    )
    if record is None:
        raise MissingRecord
    transitions = {
        "reviewed": ("New", "Reviewed"),
        "accepted": ("Reviewed", "Accepted"),
        "dismissed": (("New", "Reviewed"), "Dismissed"),
        "completed": ("Accepted", "Completed"),
    }
    if action not in transitions:
        raise InvalidTransition
    previous, next_status = transitions[action]
    allowed = record.status in previous if isinstance(previous, tuple) else record.status == previous
    if not allowed or (action == "dismissed" and not (reason or "").strip()):
        raise InvalidTransition
    old_status = record.status
    record.status = next_status
    record.current_dismissal_reason = reason.strip() if action == "dismissed" else None
    occurred_at = datetime.now(timezone.utc)
    session.add(
        RecommendationReview(
            recommendation_id=record.id,
            organization_id=_organization_id(session),
            previous_status=old_status,
            new_status=next_status,
            action=action,
            reason=reason.strip() if action == "dismissed" else None,
            actor=actor,
            occurred_at=occurred_at,
        )
    )
    record_audit(
        session,
        action=f"recommendation.{action}",
        entity_type="recommendation",
        entity_id=record.id,
        previous_value={"status": old_status},
        next_value={"status": next_status, **({"reason": reason.strip()} if action == "dismissed" else {})},
        actor=actor,
        occurred_at=occurred_at,
    )
    session.commit()
    return get_record(session, Recommendation, record.id)
