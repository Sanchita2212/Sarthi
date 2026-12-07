from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import (
    Community,
    Beneficiary,
    Mobilizer,
    Organization,
    OrganizationMembership,
)


def test_user_lists_only_owned_active_organizations(client, db_engine):
    response = client.get("/api/v1/organizations")
    assert response.status_code == 200
    assert len(response.json()["data"]) == 1


def test_multiple_memberships_require_explicit_context(client, db_engine):
    with Session(db_engine) as session:
        first = session.scalar(select(Organization).where(Organization.slug == "test-org"))
        first_id = first.id
        second = Organization(id=uuid4(), name="Second", slug="second", status="active")
        membership = OrganizationMembership(
            id=uuid4(),
            organization=second,
            user_id="test-user",
            role="viewer",
            status="active",
        )
        session.add_all([second, membership])
        session.commit()

    assert client.get("/api/v1/organizations/current").status_code == 409
    response = client.get(
        "/api/v1/organizations/current",
        headers={"X-Organization-ID": str(first_id)},
    )
    assert response.status_code == 200
    assert response.json()["data"]["slug"] == "test-org"


def test_inactive_and_unknown_membership_are_denied(client, db_engine):
    with Session(db_engine) as session:
        membership = session.scalar(
            select(OrganizationMembership).where(
                OrganizationMembership.user_id == "test-user"
            )
        )
        membership.status = "inactive"
        session.commit()
    assert client.get("/api/v1/organizations").status_code == 200
    assert client.get("/api/v1/organizations/current").status_code == 403

    with Session(db_engine) as session:
        membership = session.scalar(
            select(OrganizationMembership).where(
                OrganizationMembership.user_id == "test-user"
            )
        )
        membership.status = "active"
        session.commit()
    assert client.get(
        "/api/v1/organizations/current",
        headers={"X-Organization-ID": str(uuid4())},
    ).status_code == 403


def test_viewer_cannot_write(client, db_engine):
    with Session(db_engine) as session:
        membership = session.scalar(
            select(OrganizationMembership).where(
                OrganizationMembership.user_id == "test-user"
            )
        )
        membership.role = "viewer"
        session.commit()
    response = client.post(
        "/api/v1/communities",
        json={"id": "viewer-denied", "name": "Denied"},
    )
    assert response.status_code == 403


def test_admin_cannot_grant_owner_or_admin(client, db_engine):
    with Session(db_engine) as session:
        membership = session.scalar(
            select(OrganizationMembership).where(
                OrganizationMembership.user_id == "test-user"
            )
        )
        membership.role = "admin"
        organization = session.get(Organization, membership.organization_id)
        organization_id = organization.id
        session.commit()

    owner_response = client.post(
        f"/api/v1/organizations/{organization_id}/members",
        json={"user_id": "target-user", "role": "owner"},
    )
    assert owner_response.status_code == 403


def test_cross_tenant_record_access_is_denied(client, db_engine):
    with Session(db_engine) as session:
        first = session.scalar(select(Organization).where(Organization.slug == "test-org"))
        first_id = first.id
        second = Organization(id=uuid4(), name="Other", slug="other", status="active")
        second_membership = OrganizationMembership(
            id=uuid4(),
            organization=second,
            user_id="test-user",
            role="owner",
            status="active",
        )
        first_member = session.scalar(
            select(OrganizationMembership).where(
                OrganizationMembership.user_id == "test-user",
                OrganizationMembership.organization_id == first.id,
            )
        )
        session.add_all([second, second_membership])
        session.flush()
        foreign = Community(
            id="foreign-community",
            name="Foreign",
            organization_id=second.id,
        )
        session.add(foreign)
        session.commit()

    list_response = client.get(
        "/api/v1/communities",
        headers={"X-Organization-ID": str(first_id)},
    )
    assert "foreign-community" not in [item["id"] for item in list_response.json()["data"]]
    update_response = client.patch(
        "/api/v1/communities/foreign-community",
        json={"name": "Changed"},
        headers={"X-Organization-ID": str(first_id)},
    )
    assert update_response.status_code == 404
    delete_response = client.delete(
        "/api/v1/communities/foreign-community",
        headers={"X-Organization-ID": str(first_id)},
    )
    assert delete_response.status_code == 404


def test_owner_membership_cannot_be_demoted(client, db_engine):
    with Session(db_engine) as session:
        organization = session.scalar(select(Organization).where(Organization.slug == "test-org"))
        organization_id = organization.id
        membership = session.scalar(
            select(OrganizationMembership).where(
                OrganizationMembership.organization_id == organization.id,
                OrganizationMembership.user_id == "test-user",
            )
        )
        membership_id = membership.id

    response = client.patch(
        f"/api/v1/organizations/{organization_id}/members/{membership_id}",
        json={"role": "viewer"},
    )
    assert response.status_code == 403


def test_mobilizer_read_scope_is_limited_to_assigned_records(client, db_engine):
    with Session(db_engine) as session:
        organization = session.scalar(select(Organization).where(Organization.slug == "test-org"))
        membership = session.scalar(
            select(OrganizationMembership).where(
                OrganizationMembership.organization_id == organization.id,
                OrganizationMembership.user_id == "test-user",
            )
        )
        membership.role = "mobilizer"
        community = Community(
            id="scope-community",
            name="Scope Community",
            organization_id=organization.id,
        )
        assigned = Mobilizer(
            id=91,
            name="Assigned",
            community=community,
            user_id="test-user",
            organization_id=organization.id,
            active=True,
        )
        other = Mobilizer(
            id=92,
            name="Other",
            community=community,
            organization_id=organization.id,
            active=True,
        )
        session.add_all([community, assigned, other])
        session.flush()
        assigned_child = Beneficiary(
            name="Assigned Child",
            community_id=community.id,
            organization_id=organization.id,
            program="Life Skills",
            enrolled_at=__import__("datetime").datetime.now(__import__("datetime").timezone.utc),
            mobilizer_id=assigned.id,
        )
        other_child = Beneficiary(
            name="Other Child",
            community_id=community.id,
            organization_id=organization.id,
            program="Life Skills",
            enrolled_at=__import__("datetime").datetime.now(__import__("datetime").timezone.utc),
            mobilizer_id=other.id,
        )
        session.add_all([assigned_child, other_child])
        session.commit()

    response = client.get("/api/v1/beneficiaries")
    assert response.status_code == 200
    names = [item["name"] for item in response.json()["data"]]
    assert "Assigned Child" in names
    assert "Other Child" not in names

    write = client.post(
        "/api/v1/beneficiaries",
        json={
            "name": "Mob Write",
            "community_id": "scope-community",
            "program": "Life Skills",
            "enrolled_at": "2026-01-01T10:00:00Z",
            "mobilizer_id": 92,
        },
    )
    assert write.status_code in {403, 422}


def test_mobilizer_without_mapping_is_denied(client, db_engine):
    with Session(db_engine) as session:
        membership = session.scalar(
            select(OrganizationMembership).where(
                OrganizationMembership.user_id == "test-user"
            )
        )
        membership.role = "mobilizer"
        session.commit()
    response = client.get("/api/v1/beneficiaries")
    assert response.status_code == 403


def test_owner_transfer_and_suspension(client, db_engine):
    with Session(db_engine) as session:
        organization = session.scalar(select(Organization).where(Organization.slug == "test-org"))
        organization_id = organization.id
        target = OrganizationMembership(
            id=uuid4(),
            organization_id=organization_id,
            user_id="target-owner",
            role="admin",
            status="active",
        )
        session.add(target)
        session.commit()
        target_id = target.id

    transfer = client.post(
        f"/api/v1/organizations/{organization_id}/transfer-owner",
        json={"target_membership_id": str(target_id)},
    )
    assert transfer.status_code == 200

    with Session(db_engine) as session:
        old_owner = session.scalar(
            select(OrganizationMembership).where(
                OrganizationMembership.organization_id == organization_id,
                OrganizationMembership.user_id == "test-user",
            )
        )
        new_owner = session.scalar(
            select(OrganizationMembership).where(
                OrganizationMembership.organization_id == organization_id,
                OrganizationMembership.user_id == "target-owner",
            )
        )
        assert old_owner.role == "admin"
        assert new_owner.role == "owner"

    suspend = client.post(f"/api/v1/organizations/{organization_id}/suspend")
    assert suspend.status_code == 200
