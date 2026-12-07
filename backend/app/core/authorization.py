from dataclasses import dataclass
from enum import Enum
from uuid import UUID

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthenticatedUser, require_authenticated_user
from app.core.database import get_db
from app.models.entities import Mobilizer, Organization, OrganizationMembership


class OrganizationRole(str, Enum):
    OWNER = "owner"
    ADMIN = "admin"
    SUPERVISOR = "supervisor"
    MOBILIZER = "mobilizer"
    VIEWER = "viewer"


class Permission(str, Enum):
    VIEW_ORGANIZATION = "view_organization"
    MANAGE_ORGANIZATION = "manage_organization"
    MANAGE_MEMBERSHIPS = "manage_memberships"
    VIEW_OPERATIONS = "view_operations"
    WRITE_OPERATIONS = "write_operations"
    MANAGE_ROLES = "manage_roles"


ROLE_PERMISSIONS: dict[OrganizationRole, frozenset[Permission]] = {
    OrganizationRole.OWNER: frozenset(Permission),
    OrganizationRole.ADMIN: frozenset({
        Permission.VIEW_ORGANIZATION,
        Permission.MANAGE_ORGANIZATION,
        Permission.MANAGE_MEMBERSHIPS,
        Permission.VIEW_OPERATIONS,
        Permission.WRITE_OPERATIONS,
        Permission.MANAGE_ROLES,
    }),
    OrganizationRole.SUPERVISOR: frozenset({
        Permission.VIEW_ORGANIZATION,
        Permission.VIEW_OPERATIONS,
        Permission.WRITE_OPERATIONS,
    }),
    OrganizationRole.MOBILIZER: frozenset({
        Permission.VIEW_OPERATIONS,
        Permission.WRITE_OPERATIONS,
    }),
    OrganizationRole.VIEWER: frozenset({
        Permission.VIEW_ORGANIZATION,
        Permission.VIEW_OPERATIONS,
    }),
}


@dataclass(frozen=True)
class TenantContext:
    organization: Organization
    membership: OrganizationMembership

    @property
    def organization_id(self) -> UUID:
        return self.organization.id

    @property
    def role(self) -> OrganizationRole:
        return OrganizationRole(self.membership.role)

    def permits(self, permission: Permission) -> bool:
        return permission in ROLE_PERMISSIONS[self.role]


class TenantSelectionRequired(HTTPException):
    pass


def require_tenant_context(
    user: AuthenticatedUser = Depends(require_authenticated_user),
    session: Session = Depends(get_db),
    x_organization_id: str | None = Header(default=None, alias="X-Organization-ID"),
) -> TenantContext:
    memberships = list(session.scalars(
        select(OrganizationMembership)
        .where(
            OrganizationMembership.user_id == user.subject,
            OrganizationMembership.status == "active",
        )
        .order_by(OrganizationMembership.created_at)
    ))
    if not memberships:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No active organization membership")

    selected = None
    if x_organization_id:
        try:
            requested = UUID(str(x_organization_id))
        except ValueError:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid organization context")
        selected = next((item for item in memberships if item.organization_id == requested), None)
        if selected is None:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Organization context denied")
    elif len(memberships) == 1:
        selected = memberships[0]
    else:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Organization context required")

    organization = session.get(Organization, selected.organization_id)
    if organization is None or organization.status != "active":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Organization is not active")

    try:
        role = OrganizationRole(selected.role)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unknown organization role")

    if role == OrganizationRole.MOBILIZER:
        mobilizer = session.scalar(
            select(Mobilizer).where(
                Mobilizer.organization_id == organization.id,
                Mobilizer.user_id == user.subject,
                Mobilizer.active.is_(True),
            )
        )
        if mobilizer is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Mobilizer assignment is not configured",
            )
        session.info["mobilizer_id"] = mobilizer.id

    session.info["organization_id"] = organization.id
    session.info["user_id"] = user.subject
    from sqlalchemy import text
    if session.bind.dialect.name == "postgresql":
        session.execute(text("SELECT set_config('app.organization_id', :organization_id, true)"),
                        {"organization_id": str(organization.id)})
        session.execute(text("SELECT set_config('app.user_id', :user_id, true)"),
                        {"user_id": user.subject})
    return TenantContext(organization=organization, membership=selected)


def require_permission(permission: Permission):
    def dependency(context: TenantContext = Depends(require_tenant_context)) -> TenantContext:
        if not context.permits(permission):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient organization permissions")
        return context
    return dependency
