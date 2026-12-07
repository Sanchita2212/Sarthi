from datetime import datetime, timezone

import pytest
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.models.entities import Beneficiary, Community, Guardian, Mobilizer
from app.schemas.entities import BeneficiaryCreate, FeedbackCreate, RecommendationReviewAction


def test_beneficiary_guardian_and_community_relationships(db_engine):
    now = datetime.now(timezone.utc)
    with Session(db_engine) as session:
        community = Community(id="m", name="Mandala")
        mobilizer = Mobilizer(id=0, external_id="M-001", name="Mobilizer", community=community)
        beneficiary = Beneficiary(
            name="Sample beneficiary",
            community=community,
            program="Life Skills",
            enrolled_at=now,
            mobilizer=mobilizer,
        )
        beneficiary.guardian = Guardian(id="G-TEST", name="Sample guardian", language="hi")
        session.add_all([community, mobilizer, beneficiary])
        session.commit()
        loaded = session.get(Beneficiary, beneficiary.id)
        assert loaded.community.name == "Mandala"
        assert loaded.guardian.beneficiary_id == loaded.id
        assert loaded.mobilizer_id == 0


def test_request_schemas_reject_invalid_core_values():
    with pytest.raises(ValidationError):
        BeneficiaryCreate(
            name="",
            community_id="m",
            program="Unknown",
            enrolled_at=datetime.now(timezone.utc),
        )
    with pytest.raises(ValidationError):
        FeedbackCreate(
            id="FB-1",
            community_id="m",
            mobilizer_id=0,
            category="unknown",
            theme="Safety",
            outcome="Undecided",
            note="Concern",
            recorded_at=datetime.now(timezone.utc),
        )
    assert RecommendationReviewAction.model_validate({"reason": "Not applicable"}).reason == "Not applicable"
