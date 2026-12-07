from app.api.routes.core import router as core_router
from app.api.routes.health import router as health_router
from app.api.routes.organizations import router as organizations_router

__all__ = ["core_router", "health_router", "organizations_router"]
