from datetime import datetime
from typing import TypeVar

from fastapi.encoders import jsonable_encoder
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import AuditEvent

ModelT = TypeVar("ModelT")


def get_record(session: Session, model: type[ModelT], record_id: object) -> ModelT | None:
    organization_id = session.info.get("organization_id")
    mobilizer_id = session.info.get("mobilizer_id")
    if mobilizer_id is not None:
        statement = select(model)
        if hasattr(model, "organization_id"):
            statement = statement.where(getattr(model, "organization_id") == organization_id)
        if model.__name__ == "Mobilizer":
            statement = statement.where(model.id == mobilizer_id)
        elif model.__name__ in {"Community"}:
            statement = statement.join(
                __import__("app.models.entities", fromlist=["Mobilizer"]).Mobilizer,
                getattr(model, "id") == __import__("app.models.entities", fromlist=["Mobilizer"]).Mobilizer.community_id,
            ).where(__import__("app.models.entities", fromlist=["Mobilizer"]).Mobilizer.id == mobilizer_id)
        elif hasattr(model, "mobilizer_id"):
            statement = statement.where(model.mobilizer_id == mobilizer_id)
        elif model.__name__ == "Beneficiary":
            statement = statement.where(model.mobilizer_id == mobilizer_id)
        elif model.__name__ == "AttendanceSession":
            statement = statement.where(model.recorded_by_mobilizer_id == mobilizer_id)
        elif model.__name__ == "Guardian":
            statement = statement.join(
                __import__("app.models.entities", fromlist=["Beneficiary"]).Beneficiary,
                model.beneficiary_id == __import__("app.models.entities", fromlist=["Beneficiary"]).Beneficiary.id,
            ).where(__import__("app.models.entities", fromlist=["Beneficiary"]).Beneficiary.mobilizer_id == mobilizer_id)
        elif hasattr(model, "beneficiary_id") and model.__name__ == "AttendanceRecord":
            statement = statement.join(
                __import__("app.models.entities", fromlist=["Beneficiary"]).Beneficiary,
                model.beneficiary_id == __import__("app.models.entities", fromlist=["Beneficiary"]).Beneficiary.id,
            ).where(__import__("app.models.entities", fromlist=["Beneficiary"]).Beneficiary.mobilizer_id == mobilizer_id)
        else:
            return None
        statement = statement.where(getattr(model, "id") == record_id)
        return session.scalar(statement)
    if organization_id is not None and hasattr(model, "organization_id"):
        statement = select(model).where(
            getattr(model, "id") == record_id,
            getattr(model, "organization_id") == organization_id,
        )
        return session.scalar(statement)
    return session.get(model, record_id)


def list_records(
    session: Session,
    model: type[ModelT],
    *,
    limit: int,
    offset: int,
    filters: dict | None = None,
    order_by=None,
) -> list[ModelT]:
    statement = select(model)
    organization_id = session.info.get("organization_id")
    mobilizer_id = session.info.get("mobilizer_id")
    if organization_id is not None and hasattr(model, "organization_id"):
        statement = statement.where(getattr(model, "organization_id") == organization_id)
    if mobilizer_id is not None:
        entities = __import__("app.models.entities", fromlist=["*"])
        if model.__name__ == "Mobilizer":
            statement = statement.where(model.id == mobilizer_id)
        elif model.__name__ == "Community":
            statement = statement.join(
                entities.Mobilizer,
                model.id == entities.Mobilizer.community_id,
            ).where(entities.Mobilizer.id == mobilizer_id)
        elif model.__name__ == "Beneficiary":
            statement = statement.where(model.mobilizer_id == mobilizer_id)
        elif model.__name__ == "Guardian":
            statement = statement.join(
                entities.Beneficiary,
                model.beneficiary_id == entities.Beneficiary.id,
            ).where(entities.Beneficiary.mobilizer_id == mobilizer_id)
        elif model.__name__ == "AttendanceSession":
            statement = statement.where(model.recorded_by_mobilizer_id == mobilizer_id)
        elif model.__name__ == "AttendanceRecord":
            statement = statement.join(
                entities.Beneficiary,
                model.beneficiary_id == entities.Beneficiary.id,
            ).where(entities.Beneficiary.mobilizer_id == mobilizer_id)
        elif hasattr(model, "mobilizer_id"):
            statement = statement.where(model.mobilizer_id == mobilizer_id)
        elif model.__name__ == "FollowUpHistory":
            statement = statement.join(
                entities.FollowUp,
                model.follow_up_id == entities.FollowUp.id,
            ).where(entities.FollowUp.mobilizer_id == mobilizer_id)
        elif model.__name__ == "CommunitySession":
            statement = statement.where(model.mobilizer_id == mobilizer_id)
        elif model.__name__ == "CommunitySessionOutcome":
            statement = statement.join(
                entities.CommunitySession,
                model.session_id == entities.CommunitySession.id,
            ).where(entities.CommunitySession.mobilizer_id == mobilizer_id)
        elif model.__name__ == "Recommendation":
            statement = statement.join(
                entities.Beneficiary,
                model.beneficiary_id == entities.Beneficiary.id,
                isouter=True,
            ).where(
                entities.Beneficiary.mobilizer_id == mobilizer_id
            )
        elif model.__name__ == "RecommendationReview":
            statement = statement.join(
                entities.Recommendation,
                model.recommendation_id == entities.Recommendation.id,
            ).join(
                entities.Beneficiary,
                entities.Recommendation.beneficiary_id == entities.Beneficiary.id,
                isouter=True,
            ).where(entities.Beneficiary.mobilizer_id == mobilizer_id)
        else:
            return []
    for key, value in (filters or {}).items():
        if value is not None and hasattr(model, key):
            statement = statement.where(getattr(model, key) == value)
    if order_by is not None:
        statement = statement.order_by(order_by)
    return list(session.scalars(statement.offset(offset).limit(limit)))


def record_audit(
    session: Session,
    *,
    action: str,
    entity_type: str,
    entity_id: object,
    previous_value: dict | None = None,
    next_value: dict | None = None,
    actor: str = "api",
    occurred_at: datetime | None = None,
) -> None:
    organization_id = session.info.get("organization_id")
    audit_values = {}
    if organization_id is not None:
        audit_values["organization_id"] = organization_id
    session.add(
        AuditEvent(
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id),
            previous_value=jsonable_encoder(previous_value) if previous_value is not None else None,
            next_value=jsonable_encoder(next_value) if next_value is not None else None,
            actor=actor,
            occurred_at=occurred_at or datetime.now().astimezone(),
            **audit_values,
        )
    )
