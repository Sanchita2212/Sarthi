from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthenticatedUser, require_authenticated_user
from app.core.authorization import (
    OrganizationRole,
    Permission,
    TenantContext,
    require_permission,
    require_tenant_context,
)
from app.core.database import get_db
from app.repositories.entities import record_audit
from app.models.entities import Organization, OrganizationMembership
from app.schemas.entities import (
    Envelope,
    MembershipCreate,
    MembershipPatch,
    MembershipRead,
    OrganizationCreate,
    OrganizationPatch,
    OrganizationRead,
    TransferOwnerInput,
)

router = APIRouter(prefix="/organizations", tags=["organizations"])


@router.get("", response_model=Envelope[list[OrganizationRead]])
def list_my_organizations(
    user: AuthenticatedUser = Depends(require_authenticated_user),
    session: Session = Depends(get_db),
):
    memberships = list(session.scalars(
        select(OrganizationMembership)
        .where(
            OrganizationMembership.user_id == user.subject,
            OrganizationMembership.status == "active",
        )
        .order_by(OrganizationMembership.created_at)
    ))
    organization_ids = [membership.organization_id for membership in memberships]
    organizations = list(session.scalars(
        select(Organization).where(
            Organization.id.in_(organization_ids),
            Organization.status == "active",
        )
    )) if organization_ids else []
    return {"data": [_read(OrganizationRead, organization) for organization in organizations]}


@router.get("/current", response_model=Envelope[OrganizationRead])
def get_current_organization(context: TenantContext = Depends(require_tenant_context)):
    return {"data": _read(OrganizationRead, context.organization)}


@router.post("", response_model=Envelope[OrganizationRead], status_code=201)
def create_organization(
    payload: OrganizationCreate,
    user: AuthenticatedUser = Depends(require_authenticated_user),
    session: Session = Depends(get_db),
):
    existing = session.scalar(select(Organization.id).where(Organization.slug == payload.slug))
    if existing is not None:
        raise HTTPException(status_code=409, detail="Organization slug already exists")
    organization = Organization(id=uuid4(), name=payload.name, slug=payload.slug, status="active")
    session.add(organization)
    session.flush()
    session.info["organization_id"] = organization.id
    session.info["user_id"] = user.subject
    if session.bind.dialect.name == "postgresql":
        from sqlalchemy import text
        session.execute(
            text("SELECT set_config('app.organization_id', :organization_id, true), set_config('app.user_id', :user_id, true)"),
            {"organization_id": str(organization.id), "user_id": user.subject},
        )
    membership = OrganizationMembership(
        id=uuid4(),
        organization=organization,
        user_id=user.subject,
        role=OrganizationRole.OWNER.value,
        status="active",
    )
    session.add(membership)
    session.commit()
    session.refresh(organization)
    return {"data": _read(OrganizationRead, organization)}


@router.patch("/{organization_id}", response_model=Envelope[OrganizationRead])
def update_organization(
    organization_id: UUID,
    payload: OrganizationPatch,
    context: TenantContext = Depends(require_permission(Permission.MANAGE_ORGANIZATION)),
    session: Session = Depends(get_db),
):
    if organization_id != context.organization_id:
        raise HTTPException(status_code=403, detail="Organization context denied")
    organization = context.organization
    values = payload.model_dump(exclude_unset=True)
    if "slug" in values:
        duplicate = session.scalar(
            select(Organization.id).where(
                Organization.slug == values["slug"],
                Organization.id != organization_id,
            )
        )
        if duplicate is not None:
            raise HTTPException(status_code=409, detail="Organization slug already exists")
    for key, value in values.items():
        setattr(organization, key, value)
    session.commit()
    session.refresh(organization)
    return {"data": _read(OrganizationRead, organization)}


@router.post("/{organization_id}/transfer-owner", response_model=Envelope[OrganizationRead])
def transfer_owner(
    organization_id: UUID,
    payload: TransferOwnerInput,
    context: TenantContext = Depends(require_permission(Permission.MANAGE_ROLES)),
    session: Session = Depends(get_db),
):
    if organization_id != context.organization_id:
        raise HTTPException(status_code=403, detail="Organization context denied")
    if context.role != OrganizationRole.OWNER:
        raise HTTPException(status_code=403, detail="Only the owner can transfer ownership")

    current_owner = session.scalar(
        select(OrganizationMembership).where(
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.user_id == context.membership.user_id,
            OrganizationMembership.role == OrganizationRole.OWNER.value,
            OrganizationMembership.status == "active",
        )
    )
    target = session.scalar(
        select(OrganizationMembership).where(
            OrganizationMembership.id == payload.target_membership_id,
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.status == "active",
        )
    )
    if current_owner is None:
        raise HTTPException(status_code=409, detail="Organization has no eligible owner")
    if target is None:
        raise HTTPException(status_code=404, detail="Target active membership not found")
    if target.id == current_owner.id:
        raise HTTPException(status_code=409, detail="Target is already the owner")

    old_owner_id = current_owner.user_id
    current_owner.role = OrganizationRole.ADMIN.value
    target.role = OrganizationRole.OWNER.value
    record_audit(
        session,
        action="organization.owner_transferred",
        entity_type="organization",
        entity_id=organization_id,
        previous_value={"owner_user_id": old_owner_id},
        next_value={"owner_user_id": target.user_id},
        actor=context.membership.user_id,
    )
    session.commit()
    session.refresh(context.organization)
    return {"data": _read(OrganizationRead, context.organization)}


@router.post("/{organization_id}/suspend", response_model=Envelope[OrganizationRead])
def suspend_organization(
    organization_id: UUID,
    context: TenantContext = Depends(require_permission(Permission.MANAGE_ORGANIZATION)),
    session: Session = Depends(get_db),
):
    if organization_id != context.organization_id:
        raise HTTPException(status_code=403, detail="Organization context denied")
    organization = context.organization
    if organization.status == "archived":
        raise HTTPException(status_code=409, detail="Archived organizations cannot be suspended")
    owner_count = session.scalar(
        select(OrganizationMembership.id)
        .where(
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.role == OrganizationRole.OWNER.value,
            OrganizationMembership.status == "active",
        )
        .limit(1)
    )
    if owner_count is None:
        raise HTTPException(status_code=409, detail="Organization has no eligible owner")
    organization.status = "suspended"
    record_audit(
        session,
        action="organization.suspended",
        entity_type="organization",
        entity_id=organization_id,
        previous_value={"status": "active"},
        next_value={"status": "suspended"},
        actor=context.membership.user_id,
    )
    session.commit()
    session.refresh(organization)
    return {"data": _read(OrganizationRead, organization)}


@router.post("/{organization_id}/archive", response_model=Envelope[OrganizationRead])
def archive_organization(
    organization_id: UUID,
    context: TenantContext = Depends(require_permission(Permission.MANAGE_ORGANIZATION)),
    session: Session = Depends(get_db),
):
    if organization_id != context.organization_id:
        raise HTTPException(status_code=403, detail="Organization context denied")
    if context.role not in {OrganizationRole.OWNER, OrganizationRole.ADMIN}:
        raise HTTPException(status_code=403, detail="Organization archive is restricted")
    owner_count = session.scalar(
        select(OrganizationMembership.id)
        .where(
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.role == OrganizationRole.OWNER.value,
            OrganizationMembership.status == "active",
        )
        .limit(1)
    )
    if owner_count is None:
        raise HTTPException(status_code=409, detail="Organization has no eligible owner")
    organization = context.organization
    previous_status = organization.status
    organization.status = "archived"
    record_audit(
        session,
        action="organization.archived",
        entity_type="organization",
        entity_id=organization_id,
        previous_value={"status": previous_status},
        next_value={"status": "archived"},
        actor=context.membership.user_id,
    )
    session.commit()
    session.refresh(organization)
    return {"data": _read(OrganizationRead, organization)}


@router.get("/{organization_id}/members", response_model=Envelope[list[MembershipRead]])
def list_members(
    organization_id: UUID,
    user: AuthenticatedUser = Depends(require_authenticated_user),
    context: TenantContext = Depends(require_permission(Permission.MANAGE_MEMBERSHIPS)),
    session: Session = Depends(get_db),
):
    if organization_id != context.organization_id:
        raise HTTPException(status_code=403, detail="Organization context denied")
    records = list(session.scalars(
        select(OrganizationMembership)
        .where(OrganizationMembership.organization_id == organization_id)
        .order_by(OrganizationMembership.created_at)
    ))
    return {"data": [_read(MembershipRead, record) for record in records]}


@router.post("/{organization_id}/members", response_model=Envelope[MembershipRead], status_code=201)
def create_membership(
    organization_id: UUID,
    payload: MembershipCreate,
    context: TenantContext = Depends(require_permission(Permission.MANAGE_MEMBERSHIPS)),
    session: Session = Depends(get_db),
):
    if organization_id != context.organization_id:
        raise HTTPException(status_code=403, detail="Organization context denied")
    if payload.role == OrganizationRole.OWNER.value:
        if context.role != OrganizationRole.OWNER:
            raise HTTPException(status_code=403, detail="Only an owner can grant owner role")
    if context.role == OrganizationRole.ADMIN and payload.role in {
        OrganizationRole.OWNER.value,
        OrganizationRole.ADMIN.value,
    }:
        raise HTTPException(status_code=403, detail="Admin cannot grant owner or admin role")
    if payload.user_id == context.membership.user_id:
        raise HTTPException(status_code=403, detail="Users cannot assign roles to themselves")
    existing = session.scalar(
        select(OrganizationMembership).where(
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.user_id == payload.user_id,
        )
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="Membership already exists")
    membership = OrganizationMembership(
        id=uuid4(),
        organization_id=organization_id,
        user_id=payload.user_id,
        role=payload.role,
        status="active",
    )
    session.add(membership)
    session.commit()
    session.refresh(membership)
    return {"data": _read(MembershipRead, membership)}


@router.patch("/{organization_id}/members/{membership_id}", response_model=Envelope[MembershipRead])
def update_membership(
    organization_id: UUID,
    membership_id: UUID,
    payload: MembershipPatch,
    context: TenantContext = Depends(require_permission(Permission.MANAGE_MEMBERSHIPS)),
    session: Session = Depends(get_db),
):
    if organization_id != context.organization_id:
        raise HTTPException(status_code=403, detail="Organization context denied")
    membership = session.scalar(
        select(OrganizationMembership).where(
            OrganizationMembership.id == membership_id,
            OrganizationMembership.organization_id == organization_id,
        )
    )
    if membership is None:
        raise HTTPException(status_code=404, detail="Membership not found")
    if membership.user_id == context.membership.user_id:
        raise HTTPException(status_code=403, detail="Users cannot change their own role or status")
    if membership.role == OrganizationRole.OWNER.value:
        if payload.role is not None or payload.status is not None:
            raise HTTPException(status_code=403, detail="Owner membership cannot be changed through ordinary management")
    if payload.role == OrganizationRole.OWNER.value and context.role != OrganizationRole.OWNER:
        raise HTTPException(status_code=403, detail="Only an owner can grant owner role")
    if context.role == OrganizationRole.ADMIN and payload.role in {
        OrganizationRole.OWNER.value,
        OrganizationRole.ADMIN.value,
    }:
        raise HTTPException(status_code=403, detail="Admin cannot grant owner or admin role")
    if payload.role is not None:
        membership.role = payload.role
    if payload.status is not None:
        membership.status = payload.status
    session.commit()
    session.refresh(membership)
    return {"data": _read(MembershipRead, membership)}


def _read(schema, record):
    return schema.model_validate(record)
