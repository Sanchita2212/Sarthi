from datetime import datetime
from typing import Generic, Literal, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

Program = Literal["Life Skills", "Livelihood"]
Priority = Literal["High", "Medium", "Low"]
FollowUpState = Literal["open", "completed"]
RecommendationStatus = Literal["New", "Reviewed", "Accepted", "Dismissed", "Completed"]
T = TypeVar("T")


class Envelope(BaseModel, Generic[T]):
    data: T


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


OrganizationStatus = Literal["active", "suspended", "archived"]
MembershipRole = Literal["owner", "admin", "supervisor", "mobilizer", "viewer"]
MembershipStatus = Literal["active", "inactive"]


class OrganizationCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    slug: str = Field(min_length=1, max_length=160)


class OrganizationPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    slug: str | None = Field(default=None, min_length=1, max_length=160)


class TransferOwnerInput(BaseModel):
    target_membership_id: UUID


class OrganizationRead(ORMModel):
    id: UUID
    name: str
    slug: str
    status: OrganizationStatus
    created_at: datetime
    updated_at: datetime


class MembershipCreate(BaseModel):
    user_id: str = Field(min_length=1, max_length=255)
    role: MembershipRole


class MembershipPatch(BaseModel):
    role: MembershipRole | None = None
    status: MembershipStatus | None = None


class MembershipRead(ORMModel):
    id: UUID
    organization_id: UUID
    user_id: str
    role: MembershipRole
    status: MembershipStatus
    created_at: datetime
    updated_at: datetime


class CommunityCreate(BaseModel):
    id: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=160)
    age_group: str | None = Field(default=None, max_length=32)
    interests: list[str] = Field(default_factory=list)
    issues: str | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class CommunityPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    age_group: str | None = Field(default=None, max_length=32)
    interests: list[str] | None = None
    issues: str | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class CommunityRead(ORMModel):
    id: str
    name: str
    age_group: str | None
    interests: list[str]
    issues: str | None
    latitude: float | None
    longitude: float | None
    created_at: datetime
    updated_at: datetime


class MobilizerCreate(BaseModel):
    id: int | None = Field(default=None, ge=0)
    external_id: str | None = Field(default=None, max_length=32)
    name: str = Field(min_length=1, max_length=160)
    community_id: str = Field(min_length=1, max_length=32)
    pocket: str | None = Field(default=None, max_length=160)
    active: bool = True
    user_id: str | None = Field(default=None, max_length=255)


class MobilizerPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    community_id: str | None = Field(default=None, min_length=1, max_length=32)
    pocket: str | None = Field(default=None, max_length=160)
    active: bool | None = None
    user_id: str | None = Field(default=None, max_length=255)


class MobilizerRead(ORMModel):
    id: int
    external_id: str | None
    name: str
    community_id: str
    pocket: str | None
    active: bool
    user_id: str | None
    created_at: datetime
    updated_at: datetime


class GuardianInput(BaseModel):
    id: str | None = Field(default=None, max_length=40)
    name: str = Field(min_length=1, max_length=160)
    relationship: str = Field(default="Guardian", max_length=64)
    phone: str | None = Field(default=None, max_length=32)
    language: str = Field(default="hi", min_length=2, max_length=8)


class GuardianRead(ORMModel):
    id: str
    beneficiary_id: int
    name: str
    relationship: str
    phone: str | None
    language: str
    created_at: datetime
    updated_at: datetime


class BeneficiaryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    community_id: str = Field(min_length=1, max_length=32)
    program: Program
    enrolled_at: datetime
    last_contact_at: datetime | None = None
    phone: str | None = Field(default=None, max_length=32)
    referrer: str | None = Field(default=None, max_length=160)
    referrer_beneficiary_id: int | None = Field(default=None, ge=0)
    language: str = Field(default="hi", min_length=2, max_length=8)
    dropped: bool = False
    mobilizer_id: int | None = Field(default=None, ge=0)
    note: str = ""
    guardian: GuardianInput | None = None


class BeneficiaryPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    community_id: str | None = Field(default=None, min_length=1, max_length=32)
    program: Program | None = None
    last_contact_at: datetime | None = None
    phone: str | None = Field(default=None, max_length=32)
    referrer: str | None = Field(default=None, max_length=160)
    referrer_beneficiary_id: int | None = Field(default=None, ge=0)
    language: str | None = Field(default=None, min_length=2, max_length=8)
    dropped: bool | None = None
    mobilizer_id: int | None = Field(default=None, ge=0)
    note: str | None = None
    guardian: GuardianInput | None = None


class BeneficiaryRead(ORMModel):
    id: int
    name: str
    community_id: str
    program: str
    enrolled_at: datetime
    last_contact_at: datetime | None
    phone: str | None
    referrer: str | None
    referrer_beneficiary_id: int | None
    language: str
    dropped: bool
    mobilizer_id: int | None
    note: str
    created_at: datetime
    updated_at: datetime
    guardian: GuardianRead | None = None


class AttendanceRow(BaseModel):
    beneficiary_id: int = Field(ge=0)
    present: bool


class AttendanceSessionCreate(BaseModel):
    id: str | None = Field(default=None, max_length=40)
    community_id: str = Field(min_length=1, max_length=32)
    session_date: datetime
    recorded_by_mobilizer_id: int | None = Field(default=None, ge=0)
    records: list[AttendanceRow] = Field(min_length=1, max_length=500)


class AttendanceRecordRead(ORMModel):
    id: int
    session_id: str
    beneficiary_id: int
    present: bool


class AttendanceSessionRead(ORMModel):
    id: str
    community_id: str
    session_date: datetime
    recorded_by_mobilizer_id: int | None
    created_at: datetime
    updated_at: datetime


class AttendanceBatchRead(BaseModel):
    session: AttendanceSessionRead
    records: list[AttendanceRecordRead]


class VisitCreate(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    beneficiary_id: int = Field(ge=0)
    mobilizer_id: int = Field(ge=0)
    visited_at: datetime
    visit_type: Literal["home", "phone", "school", "centre"]
    outcome: Literal["Met guardian", "Met child", "Phone answered", "Not home", "No answer"]
    note: str = ""


class VisitRead(ORMModel):
    id: str
    beneficiary_id: int
    mobilizer_id: int
    visited_at: datetime
    visit_type: str
    outcome: str
    note: str


class FeedbackCreate(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    community_id: str = Field(min_length=1, max_length=32)
    beneficiary_id: int | None = Field(default=None, ge=0)
    guardian_id: str | None = Field(default=None, max_length=40)
    mobilizer_id: int = Field(ge=0)
    category: Literal["safety", "timing", "transport", "family", "education", "financial", "accessibility", "positive", "other"]
    theme: str = Field(min_length=1, max_length=80)
    outcome: Literal["Interested", "Undecided", "Refused", "Re-engaged", "Safety concern", "Resolved"]
    source: Literal["visit", "phone", "meeting", "walkin", "survey", "voice_log", "other"] = "other"
    voice_log_id: str | None = Field(default=None, max_length=40)
    guardian_name_snapshot: str | None = Field(default=None, max_length=160)
    referrer: str = Field(default="", max_length=160)
    note: str = Field(min_length=1, max_length=300)
    recorded_at: datetime


class FeedbackPatch(BaseModel):
    category: Literal["safety", "timing", "transport", "family", "education", "financial", "accessibility", "positive", "other"] | None = None
    theme: str | None = Field(default=None, min_length=1, max_length=80)
    outcome: Literal["Interested", "Undecided", "Refused", "Re-engaged", "Safety concern", "Resolved"] | None = None
    guardian_name_snapshot: str | None = Field(default=None, max_length=160)
    referrer: str | None = Field(default=None, max_length=160)
    note: str | None = Field(default=None, min_length=1, max_length=300)
    recorded_at: datetime | None = None


class FeedbackRead(ORMModel):
    id: str
    community_id: str
    beneficiary_id: int | None
    guardian_id: str | None
    mobilizer_id: int
    category: str
    theme: str
    outcome: str
    source: str
    voice_log_id: str | None
    guardian_name_snapshot: str | None
    referrer: str
    note: str
    recorded_at: datetime
    created_at: datetime
    updated_at: datetime


class FollowUpCreate(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    beneficiary_id: int = Field(ge=0)
    guardian_id: str | None = Field(default=None, max_length=40)
    reason: Literal["absences", "lowAttendance", "noContact", "guardianConcern", "safety", "timing", "transport", "reengage", "welcome", "exam", "work", "other"]
    priority: Priority
    mobilizer_id: int | None = Field(default=None, ge=0)
    due_at: datetime
    notes: str = ""
    feedback_id: str | None = Field(default=None, max_length=40)


class FollowUpPatch(BaseModel):
    notes: str | None = None


class FollowUpTransition(BaseModel):
    note: str | None = None


class FollowUpReschedule(BaseModel):
    due_at: datetime
    reason: str | None = None


class FollowUpReassign(BaseModel):
    mobilizer_id: int
    reason: str | None = None


class FollowUpHistoryRead(ORMModel):
    id: int
    follow_up_id: str
    action: str
    occurred_at: datetime
    actor: str
    reason: str | None
    previous_value: dict | None
    next_value: dict | None


class FollowUpRead(ORMModel):
    id: str
    beneficiary_id: int
    guardian_id: str | None
    reason: str
    priority: str
    mobilizer_id: int | None
    due_at: datetime
    state: str
    notes: str
    feedback_id: str | None
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime
    history: list[FollowUpHistoryRead]


class CommunitySessionCreate(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    community_id: str = Field(min_length=1, max_length=32)
    mobilizer_id: int | None = Field(default=None, ge=0)
    format: str = Field(min_length=1, max_length=100)
    category: str | None = Field(default=None, max_length=80)
    scheduled_at: datetime
    expected_attendance: int | None = Field(default=None, ge=0)
    actual_attendance: int | None = Field(default=None, ge=0)
    status: Literal["scheduled", "completed", "cancelled"]


class CommunitySessionOutcomeCreate(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    result: Literal["High", "Low"]
    expected_attendance: int | None = Field(default=None, ge=0)
    actual_attendance: int | None = Field(default=None, ge=0)
    recorded_at: datetime
    note: str = ""


class CommunitySessionOutcomeRead(ORMModel):
    id: str
    session_id: str
    result: str
    expected_attendance: int | None
    actual_attendance: int | None
    recorded_at: datetime
    note: str


class CommunitySessionRead(ORMModel):
    id: str
    community_id: str
    mobilizer_id: int | None
    format: str
    category: str | None
    scheduled_at: datetime
    expected_attendance: int | None
    actual_attendance: int | None
    status: str
    created_at: datetime
    updated_at: datetime
    outcome: CommunitySessionOutcomeRead | None


class RecommendationCreate(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    issue_fingerprint: str = Field(min_length=1, max_length=128)
    category: str = Field(min_length=1, max_length=40)
    title: str = Field(min_length=1, max_length=240)
    description: str
    priority: Priority
    beneficiary_id: int | None = Field(default=None, ge=0)
    community_id: str | None = Field(default=None, max_length=32)
    evidence_snapshot: list[dict] = Field(default_factory=list)
    predecessor_id: str | None = Field(default=None, max_length=64)


class RecommendationReviewAction(BaseModel):
    reason: str | None = None


class RecommendationReviewRead(ORMModel):
    id: int
    recommendation_id: str
    previous_status: str
    new_status: str
    action: str
    reason: str | None
    actor: str
    occurred_at: datetime


class RecommendationRead(ORMModel):
    id: str
    issue_fingerprint: str
    category: str
    title: str
    description: str
    priority: str
    status: str
    beneficiary_id: int | None
    community_id: str | None
    evidence_snapshot: list
    predecessor_id: str | None
    current_dismissal_reason: str | None
    created_at: datetime
    updated_at: datetime
    review_history: list[RecommendationReviewRead]
