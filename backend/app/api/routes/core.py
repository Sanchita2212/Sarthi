from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.models.entities import (
    AttendanceRecord,
    AttendanceSession,
    Beneficiary,
    Community,
    CommunitySession,
    CommunitySessionOutcome,
    Feedback,
    FollowUp,
    Mobilizer,
    Recommendation,
    Visit,
)
from app.repositories.entities import get_record, record_audit
from app.schemas.entities import (
    AttendanceBatchRead,
    AttendanceRecordRead,
    AttendanceSessionCreate,
    AttendanceSessionRead,
    BeneficiaryCreate,
    BeneficiaryPatch,
    BeneficiaryRead,
    CommunityCreate,
    CommunityPatch,
    CommunityRead,
    CommunitySessionCreate,
    CommunitySessionOutcomeCreate,
    CommunitySessionOutcomeRead,
    CommunitySessionRead,
    Envelope,
    FeedbackCreate,
    FeedbackPatch,
    FeedbackRead,
    FollowUpCreate,
    FollowUpRead,
    FollowUpReassign,
    FollowUpReschedule,
    FollowUpTransition,
    MobilizerCreate,
    MobilizerPatch,
    MobilizerRead,
    RecommendationCreate,
    RecommendationRead,
    RecommendationReviewAction,
    VisitCreate,
    VisitRead,
)
from app.services import entities as service
from app.services.entities import (
    DuplicateFollowUp,
    InvalidReference,
    InvalidTransition,
    MissingRecord,
    ProtectedRecord,
)
from app.core.authorization import Permission, TenantContext, require_permission

router = APIRouter(tags=["entities"])


def _read(schema, record):
    return schema.model_validate(record)


def _list(session: Session, model, schema, *, limit: int, offset: int, filters: dict | None = None):
    records = service.list_entities(session, model, limit=limit, offset=offset, filters=filters)
    return {"data": [_read(schema, record) for record in records]}


def _missing_record() -> HTTPException:
    return HTTPException(status_code=404, detail="Record not found")


def _invalid_relationship(exc: InvalidReference) -> HTTPException:
    return HTTPException(status_code=422, detail=str(exc))


@router.get("/communities", response_model=Envelope[list[CommunityRead]])
def get_communities(
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
):
    return _list(session, Community, CommunityRead, limit=limit, offset=offset)


@router.post("/communities", response_model=Envelope[CommunityRead], status_code=201)
def post_community(payload: CommunityCreate, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    result = service.create_entity(session, Community, payload.model_dump(), entity_type="community")
    return {"data": _read(CommunityRead, result)}


@router.patch("/communities/{community_id}", response_model=Envelope[CommunityRead])
def patch_community(community_id: str, payload: CommunityPatch, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.update_entity(
            session, Community, community_id, payload.model_dump(exclude_unset=True), entity_type="community"
        )
    except MissingRecord:
        raise _missing_record()
    return {"data": _read(CommunityRead, result)}


@router.delete("/communities/{community_id}")
def remove_community(community_id: str, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        service.delete_community(session, community_id)
    except MissingRecord:
        raise _missing_record()
    return {"data": {"deleted": True}}


@router.get("/mobilizers", response_model=Envelope[list[MobilizerRead]])
def get_mobilizers(
    community_id: str | None = None,
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
):
    return _list(
        session, Mobilizer, MobilizerRead, limit=limit, offset=offset,
        filters={"community_id": community_id},
    )


@router.post("/mobilizers", response_model=Envelope[MobilizerRead], status_code=201)
def post_mobilizer(payload: MobilizerCreate, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        service.validate_community(session, payload.community_id)
        result = service.create_entity(session, Mobilizer, payload.model_dump(exclude_unset=True), entity_type="mobilizer")
    except InvalidReference as exc:
        raise _invalid_relationship(exc)
    return {"data": _read(MobilizerRead, result)}


@router.patch("/mobilizers/{mobilizer_id}", response_model=Envelope[MobilizerRead])
def patch_mobilizer(mobilizer_id: int, payload: MobilizerPatch, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    values = payload.model_dump(exclude_unset=True)
    if "community_id" in values:
        try:
            service.validate_community(session, values["community_id"])
        except InvalidReference as exc:
            raise _invalid_relationship(exc)
    try:
        result = service.update_entity(session, Mobilizer, mobilizer_id, values, entity_type="mobilizer")
    except MissingRecord:
        raise _missing_record()
    return {"data": _read(MobilizerRead, result)}


@router.get("/mobilizers/{mobilizer_id}", response_model=Envelope[MobilizerRead])
def get_mobilizer(mobilizer_id: int, session: Session = Depends(get_db)):
    record = get_record(session, Mobilizer, mobilizer_id)
    if record is None:
        raise _missing_record()
    return {"data": _read(MobilizerRead, record)}


@router.get("/beneficiaries", response_model=Envelope[list[BeneficiaryRead]])
def get_beneficiaries(
    community_id: str | None = None,
    dropped: bool | None = None,
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
):
    return _list(
        session, Beneficiary, BeneficiaryRead, limit=limit, offset=offset,
        filters={"community_id": community_id, "dropped": dropped},
    )


@router.get("/beneficiaries/{beneficiary_id}", response_model=Envelope[BeneficiaryRead])
def get_beneficiary(beneficiary_id: int, session: Session = Depends(get_db)):
    record = get_record(session, Beneficiary, beneficiary_id)
    if record is None:
        raise _missing_record()
    return {"data": _read(BeneficiaryRead, record)}


@router.post("/beneficiaries", response_model=Envelope[BeneficiaryRead], status_code=201)
def post_beneficiary(payload: BeneficiaryCreate, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.create_beneficiary(session, payload.model_dump())
    except InvalidReference as exc:
        raise _invalid_relationship(exc)
    return {"data": _read(BeneficiaryRead, result)}


@router.patch("/beneficiaries/{beneficiary_id}", response_model=Envelope[BeneficiaryRead])
def patch_beneficiary(beneficiary_id: int, payload: BeneficiaryPatch, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.update_beneficiary(beneficiary_id=beneficiary_id, session=session, values=payload.model_dump(exclude_unset=True))
    except MissingRecord:
        raise _missing_record()
    except InvalidReference as exc:
        raise _invalid_relationship(exc)
    return {"data": _read(BeneficiaryRead, result)}


@router.get("/attendance/sessions", response_model=Envelope[list[AttendanceSessionRead]])
def get_attendance_sessions(
    community_id: str | None = None,
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
):
    return _list(
        session, AttendanceSession, AttendanceSessionRead, limit=limit, offset=offset,
        filters={"community_id": community_id},
    )


@router.get("/attendance/records", response_model=Envelope[list[AttendanceRecordRead]])
def get_attendance_records(
    session_id: str | None = None,
    beneficiary_id: int | None = Query(default=None, ge=0),
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
):
    return _list(
        session, AttendanceRecord, AttendanceRecordRead, limit=limit, offset=offset,
        filters={"session_id": session_id, "beneficiary_id": beneficiary_id},
    )


@router.post("/attendance/sessions", response_model=Envelope[AttendanceBatchRead], status_code=201)
def post_attendance(payload: AttendanceSessionCreate, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.create_attendance(session, payload.model_dump())
    except InvalidReference as exc:
        raise _invalid_relationship(exc)
    return {
        "data": AttendanceBatchRead(
            session=_read(AttendanceSessionRead, result["session"]),
            records=[_read(AttendanceRecordRead, record) for record in result["records"]],
        )
    }


@router.get("/visits", response_model=Envelope[list[VisitRead]])
def get_visits(
    beneficiary_id: int | None = Query(default=None, ge=0),
    mobilizer_id: int | None = Query(default=None, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
):
    return _list(
        session, Visit, VisitRead, limit=limit, offset=offset,
        filters={"beneficiary_id": beneficiary_id, "mobilizer_id": mobilizer_id},
    )


@router.post("/visits", response_model=Envelope[VisitRead], status_code=201)
def post_visit(payload: VisitCreate, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.create_visit(session, payload.model_dump())
    except InvalidReference as exc:
        raise _invalid_relationship(exc)
    return {"data": _read(VisitRead, result)}


@router.get("/feedback", response_model=Envelope[list[FeedbackRead]])
def get_feedback(
    community_id: str | None = None,
    beneficiary_id: int | None = Query(default=None, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
):
    return _list(
        session, Feedback, FeedbackRead, limit=limit, offset=offset,
        filters={"community_id": community_id, "beneficiary_id": beneficiary_id},
    )


@router.get("/feedback/{feedback_id}", response_model=Envelope[FeedbackRead])
def get_feedback_record(feedback_id: str, session: Session = Depends(get_db)):
    record = get_record(session, Feedback, feedback_id)
    if record is None:
        raise _missing_record()
    return {"data": _read(FeedbackRead, record)}


@router.post("/feedback", response_model=Envelope[FeedbackRead], status_code=201)
def post_feedback(payload: FeedbackCreate, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.create_feedback(session, payload.model_dump())
    except InvalidReference as exc:
        raise _invalid_relationship(exc)
    return {"data": _read(FeedbackRead, result)}


@router.patch("/feedback/{feedback_id}", response_model=Envelope[FeedbackRead])
def patch_feedback(feedback_id: str, payload: FeedbackPatch, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.update_entity(session, Feedback, feedback_id, payload.model_dump(exclude_unset=True), entity_type="feedback")
    except MissingRecord:
        raise _missing_record()
    return {"data": _read(FeedbackRead, result)}


@router.delete("/feedback/{feedback_id}")
def remove_feedback(feedback_id: str, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        service.delete_feedback(session, feedback_id)
    except MissingRecord:
        raise _missing_record()
    except ProtectedRecord:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Feedback linked to a Voice Log entry cannot be deleted",
        )
    return {"data": {"deleted": True}}


@router.get("/follow-ups", response_model=Envelope[list[FollowUpRead]])
def get_follow_ups(
    beneficiary_id: int | None = Query(default=None, ge=0),
    state: str | None = Query(default=None, pattern="^(open|completed)$"),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
):
    statement = select(FollowUp).options(selectinload(FollowUp.history)).order_by(FollowUp.id)
    organization_id = session.info.get("organization_id")
    if organization_id is not None:
        statement = statement.where(FollowUp.organization_id == organization_id)
    if beneficiary_id is not None:
        statement = statement.where(FollowUp.beneficiary_id == beneficiary_id)
    if state:
        statement = statement.where(FollowUp.state == state)
    records = list(session.scalars(statement.offset(offset).limit(limit)))
    return {"data": [_read(FollowUpRead, record) for record in records]}


@router.post("/follow-ups", response_model=Envelope[FollowUpRead], status_code=201)
def post_follow_up(payload: FollowUpCreate, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.create_follow_up(session, payload.model_dump())
    except InvalidReference as exc:
        raise _invalid_relationship(exc)
    except DuplicateFollowUp:
        raise HTTPException(status_code=409, detail="An open follow-up already exists for this beneficiary and reason")
    return {"data": _read(FollowUpRead, result)}


@router.patch("/follow-ups/{follow_up_id}", response_model=Envelope[FollowUpRead])
def patch_follow_up(follow_up_id: str, payload: FollowUpTransition, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    values = {"notes": payload.note} if payload.note is not None else {}
    try:
        result = service.update_entity(session, FollowUp, follow_up_id, values, entity_type="follow_up")
    except MissingRecord:
        raise _missing_record()
    return {"data": _read(FollowUpRead, result)}


@router.post("/follow-ups/{follow_up_id}/complete", response_model=Envelope[FollowUpRead])
def complete_follow_up(follow_up_id: str, payload: FollowUpTransition, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.transition_follow_up(
            session, follow_up_id, "completed", actor="api", value=payload.note
        )
    except MissingRecord:
        raise _missing_record()
    except InvalidTransition:
        raise HTTPException(status_code=409, detail="Only an open follow-up can be completed")
    return {"data": _read(FollowUpRead, result)}


@router.post("/follow-ups/{follow_up_id}/reschedule", response_model=Envelope[FollowUpRead])
def reschedule_follow_up(follow_up_id: str, payload: FollowUpReschedule, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.transition_follow_up(
            session, follow_up_id, "rescheduled", actor="api", reason=payload.reason, value=payload.due_at
        )
    except MissingRecord:
        raise _missing_record()
    except InvalidTransition:
        raise HTTPException(status_code=409, detail="Only an open follow-up can be rescheduled")
    return {"data": _read(FollowUpRead, result)}


@router.post("/follow-ups/{follow_up_id}/reassign", response_model=Envelope[FollowUpRead])
def reassign_follow_up(follow_up_id: str, payload: FollowUpReassign, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.transition_follow_up(
            session, follow_up_id, "reassigned", actor="api", reason=payload.reason, value=payload.mobilizer_id
        )
    except MissingRecord:
        raise _missing_record()
    except InvalidReference as exc:
        raise _invalid_relationship(exc)
    except InvalidTransition:
        raise HTTPException(status_code=409, detail="Only an open follow-up can be reassigned")
    return {"data": _read(FollowUpRead, result)}


@router.get("/recommendations", response_model=Envelope[list[RecommendationRead]])
def get_recommendations(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
):
    statement = (
        select(Recommendation)
        .options(selectinload(Recommendation.review_history))
        .order_by(Recommendation.created_at.desc(), Recommendation.id)
    )
    organization_id = session.info.get("organization_id")
    if organization_id is not None:
        statement = statement.where(Recommendation.organization_id == organization_id)
    if status_filter is not None:
        if status_filter not in {"New", "Reviewed", "Accepted", "Dismissed", "Completed"}:
            raise HTTPException(status_code=422, detail="Unsupported recommendation status")
        statement = statement.where(Recommendation.status == status_filter)
    records = list(session.scalars(statement.offset(offset).limit(limit)))
    return {"data": [_read(RecommendationRead, record) for record in records]}


@router.post("/recommendations", response_model=Envelope[RecommendationRead], status_code=201)
def post_recommendation(payload: RecommendationCreate, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.create_recommendation(session, payload.model_dump())
    except InvalidReference as exc:
        raise _invalid_relationship(exc)
    return {"data": _read(RecommendationRead, result)}


def _recommendation_transition(action: str):
    def endpoint(
        recommendation_id: str,
        payload: RecommendationReviewAction,
        session: Session = Depends(get_db),
        _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS)),
    ):
        try:
            result = service.transition_recommendation(
                session, recommendation_id, action, actor="api", reason=payload.reason
            )
        except MissingRecord:
            raise _missing_record()
        except InvalidTransition:
            detail = "Dismissal requires a reason" if action == "dismissed" else "Invalid recommendation status transition"
            raise HTTPException(status_code=409, detail=detail)
        return {"data": _read(RecommendationRead, result)}

    return endpoint


router.post("/recommendations/{recommendation_id}/review", response_model=Envelope[RecommendationRead])(
    _recommendation_transition("reviewed")
)
router.post("/recommendations/{recommendation_id}/accept", response_model=Envelope[RecommendationRead])(
    _recommendation_transition("accepted")
)
router.post("/recommendations/{recommendation_id}/dismiss", response_model=Envelope[RecommendationRead])(
    _recommendation_transition("dismissed")
)
router.post("/recommendations/{recommendation_id}/complete", response_model=Envelope[RecommendationRead])(
    _recommendation_transition("completed")
)


@router.get("/community-sessions", response_model=Envelope[list[CommunitySessionRead]])
def get_community_sessions(
    community_id: str | None = None,
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
):
    statement = select(CommunitySession).options(selectinload(CommunitySession.outcome)).order_by(CommunitySession.id)
    organization_id = session.info.get("organization_id")
    if organization_id is not None:
        statement = statement.where(CommunitySession.organization_id == organization_id)
    if community_id is not None:
        statement = statement.where(CommunitySession.community_id == community_id)
    records = list(session.scalars(statement.offset(offset).limit(limit)))
    return {"data": [_read(CommunitySessionRead, record) for record in records]}


@router.post("/community-sessions", response_model=Envelope[CommunitySessionRead], status_code=201)
def post_community_session(payload: CommunitySessionCreate, session: Session = Depends(get_db), _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS))):
    try:
        result = service.create_community_session(session, payload.model_dump())
    except InvalidReference as exc:
        raise _invalid_relationship(exc)
    return {"data": _read(CommunitySessionRead, result)}


@router.post(
    "/community-sessions/{session_id}/outcome",
    response_model=Envelope[CommunitySessionOutcomeRead],
    status_code=201,
)
def post_community_session_outcome(
    session_id: str,
    payload: CommunitySessionOutcomeCreate,
    session: Session = Depends(get_db),
    _writer: TenantContext = Depends(require_permission(Permission.WRITE_OPERATIONS)),
):
    community_session = session.scalar(
        select(CommunitySession).options(selectinload(CommunitySession.outcome)).where(
            CommunitySession.id == session_id,
            CommunitySession.organization_id == session.info.get("organization_id"),
        )
    )
    if community_session is None:
        raise _missing_record()
    if community_session.status != "completed":
        raise HTTPException(status_code=409, detail="Only completed community sessions can have an outcome")
    if community_session.outcome is not None:
        raise HTTPException(status_code=409, detail="A community session outcome has already been recorded")
    values = payload.model_dump()
    result = CommunitySessionOutcome(
        session_id=session_id,
        organization_id=session.info.get("organization_id"),
        **values,
    )
    community_session.actual_attendance = values["actual_attendance"]
    session.add(result)
    session.flush()
    record_audit(session, action="community_session.outcome_recorded", entity_type="community_session", entity_id=session_id)
    session.commit()
    return {"data": _read(CommunitySessionOutcomeRead, result)}
