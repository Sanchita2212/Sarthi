from fastapi import APIRouter, Depends, HTTPException, status

from app.core.config import Settings, get_settings
from app.core.database import check_database

router = APIRouter(tags=["health"])


@router.get("/health")
def health():
    return {"data": {"status": "ok"}}


@router.get("/health/database")
def database_health(settings: Settings = Depends(get_settings)):
    if not check_database(settings):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is not configured or is unavailable",
        )
    return {"data": {"status": "ok", "database": "connected"}}
