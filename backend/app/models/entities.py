from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship as orm_relationship


class Base(DeclarativeBase):
    pass


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class Organization(TimestampMixin, Base):
    __tablename__ = "organizations"
    __table_args__ = (CheckConstraint("status IN ('active', 'suspended', 'archived')", name="ck_organization_status"),)

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="active", nullable=False)
    memberships: Mapped[list["OrganizationMembership"]] = orm_relationship(back_populates="organization", cascade="all, delete-orphan")


class OrganizationMembership(TimestampMixin, Base):
    __tablename__ = "organization_memberships"
    __table_args__ = (
        UniqueConstraint("organization_id", "user_id", name="uq_org_membership_org_user"),
        CheckConstraint("role IN ('owner', 'admin', 'supervisor', 'mobilizer', 'viewer')", name="ck_membership_role"),
        CheckConstraint("status IN ('active', 'inactive')", name="ck_membership_status"),
        Index("ix_org_memberships_user_status", "user_id", "status"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True)
    organization_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="active", nullable=False)
    organization: Mapped[Organization] = orm_relationship(back_populates="memberships")


class Community(TimestampMixin, Base):
    __tablename__ = "communities"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    age_group: Mapped[str | None] = mapped_column(String(32))
    interests: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    issues: Mapped[str | None] = mapped_column(Text)
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    beneficiaries: Mapped[list["Beneficiary"]] = orm_relationship(back_populates="community")
    mobilizers: Mapped[list["Mobilizer"]] = orm_relationship(back_populates="community")


class Mobilizer(TimestampMixin, Base):
    __tablename__ = "mobilizers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    external_id: Mapped[str | None] = mapped_column(String(32), unique=True)
    user_id: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    community_id: Mapped[str] = mapped_column(ForeignKey("communities.id", ondelete="RESTRICT"), nullable=False, index=True)
    pocket: Mapped[str | None] = mapped_column(String(160))
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    community: Mapped[Community] = orm_relationship(back_populates="mobilizers")
    beneficiaries: Mapped[list["Beneficiary"]] = orm_relationship(back_populates="mobilizer")


class Beneficiary(TimestampMixin, Base):
    __tablename__ = "beneficiaries"
    __table_args__ = (
        CheckConstraint("program IN ('Life Skills', 'Livelihood')", name="ck_beneficiary_program"),
        Index("ix_beneficiaries_community_dropped", "community_id", "dropped"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    community_id: Mapped[str] = mapped_column(ForeignKey("communities.id", ondelete="RESTRICT"), nullable=False)
    program: Mapped[str] = mapped_column(String(32), nullable=False)
    enrolled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_contact_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    phone: Mapped[str | None] = mapped_column(String(32))
    referrer: Mapped[str | None] = mapped_column(String(160))
    referrer_beneficiary_id: Mapped[int | None] = mapped_column(ForeignKey("beneficiaries.id", ondelete="SET NULL"))
    language: Mapped[str] = mapped_column(String(8), default="hi", nullable=False)
    dropped: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    mobilizer_id: Mapped[int | None] = mapped_column(ForeignKey("mobilizers.id", ondelete="SET NULL"), index=True)
    note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    community: Mapped[Community] = orm_relationship(back_populates="beneficiaries")
    mobilizer: Mapped["Mobilizer | None"] = orm_relationship(back_populates="beneficiaries")
    guardian: Mapped["Guardian | None"] = orm_relationship(back_populates="beneficiary", uselist=False, cascade="all, delete-orphan")
    attendance_records: Mapped[list["AttendanceRecord"]] = orm_relationship(back_populates="beneficiary")
    visits: Mapped[list["Visit"]] = orm_relationship(back_populates="beneficiary")


class Guardian(TimestampMixin, Base):
    __tablename__ = "guardians"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    beneficiary_id: Mapped[int] = mapped_column(ForeignKey("beneficiaries.id", ondelete="CASCADE"), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    relationship: Mapped[str] = mapped_column(String(64), default="Guardian", nullable=False)
    phone: Mapped[str | None] = mapped_column(String(32))
    language: Mapped[str] = mapped_column(String(8), default="hi", nullable=False)
    beneficiary: Mapped[Beneficiary] = orm_relationship(back_populates="guardian")


class AttendanceSession(TimestampMixin, Base):
    __tablename__ = "attendance_sessions"
    __table_args__ = (UniqueConstraint("community_id", "session_date", name="uq_attendance_community_date"),)

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    community_id: Mapped[str] = mapped_column(ForeignKey("communities.id", ondelete="RESTRICT"), nullable=False)
    session_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    recorded_by_mobilizer_id: Mapped[int | None] = mapped_column(ForeignKey("mobilizers.id", ondelete="SET NULL"))
    records: Mapped[list["AttendanceRecord"]] = orm_relationship(back_populates="session", cascade="all, delete-orphan")


class AttendanceRecord(Base):
    __tablename__ = "attendance_records"
    __table_args__ = (
        UniqueConstraint("session_id", "beneficiary_id", name="uq_attendance_session_beneficiary"),
        Index("ix_attendance_records_beneficiary", "beneficiary_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("attendance_sessions.id", ondelete="CASCADE"), nullable=False)
    beneficiary_id: Mapped[int] = mapped_column(ForeignKey("beneficiaries.id", ondelete="RESTRICT"), nullable=False)
    present: Mapped[bool] = mapped_column(Boolean, nullable=False)
    session: Mapped[AttendanceSession] = orm_relationship(back_populates="records")
    beneficiary: Mapped[Beneficiary] = orm_relationship(back_populates="attendance_records")


class Visit(Base):
    __tablename__ = "visits"
    __table_args__ = (Index("ix_visits_beneficiary_time", "beneficiary_id", "visited_at"),)

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    beneficiary_id: Mapped[int] = mapped_column(ForeignKey("beneficiaries.id", ondelete="RESTRICT"), nullable=False)
    mobilizer_id: Mapped[int] = mapped_column(ForeignKey("mobilizers.id", ondelete="RESTRICT"), nullable=False)
    visited_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    visit_type: Mapped[str] = mapped_column(String(24), nullable=False)
    outcome: Mapped[str] = mapped_column(String(40), nullable=False)
    note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    beneficiary: Mapped[Beneficiary] = orm_relationship(back_populates="visits")


class Feedback(TimestampMixin, Base):
    __tablename__ = "feedback"
    __table_args__ = (Index("ix_feedback_community_created", "community_id", "recorded_at"),)

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    community_id: Mapped[str] = mapped_column(ForeignKey("communities.id", ondelete="RESTRICT"), nullable=False)
    beneficiary_id: Mapped[int | None] = mapped_column(ForeignKey("beneficiaries.id", ondelete="SET NULL"))
    guardian_id: Mapped[str | None] = mapped_column(ForeignKey("guardians.id", ondelete="SET NULL"))
    mobilizer_id: Mapped[int] = mapped_column(ForeignKey("mobilizers.id", ondelete="RESTRICT"), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    theme: Mapped[str] = mapped_column(String(80), nullable=False)
    outcome: Mapped[str] = mapped_column(String(40), nullable=False)
    source: Mapped[str] = mapped_column(String(24), default="other", nullable=False)
    voice_log_id: Mapped[str | None] = mapped_column(String(40), index=True)
    guardian_name_snapshot: Mapped[str | None] = mapped_column(String(160))
    referrer: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    note: Mapped[str] = mapped_column(Text, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class FollowUp(TimestampMixin, Base):
    __tablename__ = "follow_ups"
    __table_args__ = (
        CheckConstraint("priority IN ('High', 'Medium', 'Low')", name="ck_followup_priority"),
        CheckConstraint("state IN ('open', 'completed')", name="ck_followup_state"),
        Index("ix_followups_beneficiary_state", "beneficiary_id", "state"),
        Index(
            "uq_followups_open_beneficiary_reason",
            "beneficiary_id",
            "reason",
            unique=True,
            postgresql_where=text("state = 'open'"),
            sqlite_where=text("state = 'open'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    beneficiary_id: Mapped[int] = mapped_column(ForeignKey("beneficiaries.id", ondelete="RESTRICT"), nullable=False)
    guardian_id: Mapped[str | None] = mapped_column(ForeignKey("guardians.id", ondelete="SET NULL"))
    reason: Mapped[str] = mapped_column(String(32), nullable=False)
    priority: Mapped[str] = mapped_column(String(12), nullable=False)
    mobilizer_id: Mapped[int | None] = mapped_column(ForeignKey("mobilizers.id", ondelete="SET NULL"))
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    state: Mapped[str] = mapped_column(String(16), default="open", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    feedback_id: Mapped[str | None] = mapped_column(ForeignKey("feedback.id", ondelete="SET NULL"))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    history: Mapped[list["FollowUpHistory"]] = orm_relationship(back_populates="follow_up", cascade="all, delete-orphan")


class FollowUpHistory(Base):
    __tablename__ = "follow_up_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    follow_up_id: Mapped[str] = mapped_column(ForeignKey("follow_ups.id", ondelete="CASCADE"), nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(24), nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    actor: Mapped[str] = mapped_column(String(120), default="system", nullable=False)
    reason: Mapped[str | None] = mapped_column(Text)
    previous_value: Mapped[dict | None] = mapped_column(JSON)
    next_value: Mapped[dict | None] = mapped_column(JSON)
    follow_up: Mapped[FollowUp] = orm_relationship(back_populates="history")


class CommunitySession(TimestampMixin, Base):
    __tablename__ = "community_sessions"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    community_id: Mapped[str] = mapped_column(ForeignKey("communities.id", ondelete="RESTRICT"), nullable=False, index=True)
    mobilizer_id: Mapped[int | None] = mapped_column(ForeignKey("mobilizers.id", ondelete="SET NULL"))
    format: Mapped[str] = mapped_column(String(100), nullable=False)
    category: Mapped[str | None] = mapped_column(String(80))
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expected_attendance: Mapped[int | None] = mapped_column(Integer)
    actual_attendance: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    outcome: Mapped["CommunitySessionOutcome | None"] = orm_relationship(back_populates="session", uselist=False, cascade="all, delete-orphan")


class CommunitySessionOutcome(Base):
    __tablename__ = "community_session_outcomes"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("community_sessions.id", ondelete="CASCADE"), unique=True, nullable=False)
    result: Mapped[str] = mapped_column(String(24), nullable=False)
    expected_attendance: Mapped[int | None] = mapped_column(Integer)
    actual_attendance: Mapped[int | None] = mapped_column(Integer)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    session: Mapped[CommunitySession] = orm_relationship(back_populates="outcome")


class Recommendation(TimestampMixin, Base):
    __tablename__ = "recommendations"
    __table_args__ = (Index("ix_recommendations_status_priority", "status", "priority"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    issue_fingerprint: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    priority: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="New", nullable=False)
    beneficiary_id: Mapped[int | None] = mapped_column(ForeignKey("beneficiaries.id", ondelete="SET NULL"))
    community_id: Mapped[str | None] = mapped_column(ForeignKey("communities.id", ondelete="SET NULL"))
    evidence_snapshot: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    predecessor_id: Mapped[str | None] = mapped_column(ForeignKey("recommendations.id", ondelete="SET NULL"))
    current_dismissal_reason: Mapped[str | None] = mapped_column(Text)
    review_history: Mapped[list["RecommendationReview"]] = orm_relationship(back_populates="recommendation", cascade="all, delete-orphan", order_by="RecommendationReview.id")


class RecommendationReview(Base):
    __tablename__ = "recommendation_reviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    recommendation_id: Mapped[str] = mapped_column(ForeignKey("recommendations.id", ondelete="CASCADE"), nullable=False, index=True)
    previous_status: Mapped[str] = mapped_column(String(16), nullable=False)
    new_status: Mapped[str] = mapped_column(String(16), nullable=False)
    action: Mapped[str] = mapped_column(String(16), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text)
    actor: Mapped[str] = mapped_column(String(120), default="supervisor", nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    recommendation: Mapped[Recommendation] = orm_relationship(back_populates="review_history")


class AuditEvent(Base):
    __tablename__ = "audit_events"
    __table_args__ = (Index("ix_audit_events_entity", "entity_type", "entity_id", "occurred_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    organization_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(64), nullable=False)
    previous_value: Mapped[dict | None] = mapped_column(JSON)
    next_value: Mapped[dict | None] = mapped_column(JSON)
    actor: Mapped[str] = mapped_column(String(120), default="api", nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
