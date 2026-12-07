import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.api.routes import core_router, health_router, organizations_router
from app.core.config import Settings, get_settings
from app.core.auth import require_authenticated_user
from app.core.authorization import Permission, require_permission, require_tenant_context
from app.services.entities import (
    DuplicateFollowUp,
    InvalidReference,
    InvalidTransition,
    MissingRecord,
    ProtectedRecord,
)

logger = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    configured = settings or get_settings()

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        yield

    application = FastAPI(
        title="Sarthi API",
        version="1.0.0",
        description="Versioned REST API for the Sarthi 2.0 data layer.",
        lifespan=lifespan,
        docs_url="/docs" if configured.app_env in {"development", "test"} else None,
        redoc_url=None,
    )
    application.dependency_overrides[get_settings] = lambda: configured
    application.add_middleware(
        CORSMiddleware,
        allow_origins=configured.allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "Accept"],
    )
    application.include_router(health_router, prefix="/api/v1")
    application.include_router(
        organizations_router,
        prefix="/api/v1",
        dependencies=[Depends(require_authenticated_user)],
    )
    application.include_router(
        core_router,
        prefix="/api/v1",
        dependencies=[
            Depends(require_authenticated_user),
            Depends(require_tenant_context),
            Depends(require_permission(Permission.VIEW_OPERATIONS)),
        ],
    )

    @application.exception_handler(IntegrityError)
    async def integrity_error_handler(_: Request, __: IntegrityError):
        return JSONResponse(
            status_code=409,
            content={"detail": "The request conflicts with existing or referenced data"},
        )

    @application.exception_handler(SQLAlchemyError)
    async def database_error_handler(_: Request, error: SQLAlchemyError):
        logger.error("Database operation failed (%s)", type(error).__name__)
        return JSONResponse(
            status_code=503,
            content={"detail": "The database operation could not be completed"},
        )

    @application.exception_handler(MissingRecord)
    async def missing_record_handler(_: Request, __: MissingRecord):
        return JSONResponse(status_code=404, content={"detail": "Record not found"})

    @application.exception_handler(InvalidReference)
    async def invalid_reference_handler(_: Request, error: InvalidReference):
        return JSONResponse(status_code=422, content={"detail": str(error)})

    @application.exception_handler(DuplicateFollowUp)
    async def duplicate_follow_up_handler(_: Request, __: DuplicateFollowUp):
        return JSONResponse(
            status_code=409,
            content={"detail": "An open follow-up already exists for this beneficiary and reason"},
        )

    @application.exception_handler(ProtectedRecord)
    async def protected_record_handler(_: Request, __: ProtectedRecord):
        return JSONResponse(
            status_code=409,
            content={"detail": "Feedback linked to a Voice Log entry cannot be deleted"},
        )

    @application.exception_handler(InvalidTransition)
    async def invalid_transition_handler(_: Request, __: InvalidTransition):
        return JSONResponse(status_code=409, content={"detail": "Invalid record status transition"})

    return application


app = create_app()
