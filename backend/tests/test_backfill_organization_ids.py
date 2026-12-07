import json
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models import Base
from app.models.entities import Community, Organization


SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "backfill_organization_ids.py"


def test_backfill_dry_run_reports_unmapped_without_writing(tmp_path):
    database_path = tmp_path / "backfill.sqlite3"
    url = f"sqlite:///{database_path}"
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    organization_id = uuid4()
    with Session(engine) as session:
        session.add_all([
            Organization(id=organization_id, name="Backfill", slug="backfill", status="active"),
            Community(id="community-a", name="Community A"),
        ])
        session.commit()

    mapping_path = tmp_path / "mapping.json"
    mapping_path.write_text(json.dumps({}), encoding="utf-8")
    result = subprocess.run(
        [
            sys.executable,
            str(SCRIPT),
            "--database-url",
            url,
            "--mapping",
            str(mapping_path),
            "--dry-run",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 1
    report = json.loads(result.stdout)
    assert report["mode"] == "dry-run"
    assert report["unmapped"]

    with Session(engine) as session:
        community = session.get(Community, "community-a")
        assert community.organization_id is None
