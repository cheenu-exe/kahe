from datetime import datetime, timezone
from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from app.routes.auth import require_roles
from app.routes.admin_overview import summarize_discovery

NOW = datetime(2026,12,5,12,tzinfo=timezone.utc)

def test_counts_and_unknowns():
    events = [
        {"id":"a","title":"A","registration_start":"2026-12-01","registration_end":"2026-12-05"},
        {"id":"a","title":"A","registration_start":"2026-12-01","registration_end":"2026-12-05"},
        {"id":"b","registration_end":"2026-12-04"},
        {"id":"c","registration_end":"2026-12-09"},
        {"id":"d","registration_start":"2026-12-07","registration_end":"2026-12-10"},
        {"id":"e"}]
    result = summarize_discovery({"status":"success","data":events,"generated_at":"2026-12-05T12:00:00Z"}, NOW)
    assert result["total"] == 5
    assert result["active"] == 1
    assert result["unknown_registration"] == 2
    assert [e["id"] for e in result["upcoming_deadlines"]] == ["a","c","d"]

def test_loading_is_not_zero():
    assert summarize_discovery({"status":"success","data":[],"loading":True}, NOW)["total"] is None

def test_unavailable():
    assert summarize_discovery({}, NOW)["status"] == "unavailable"

def test_role_guard():
    guard = require_roles("admin")
    with pytest.raises(HTTPException) as exc:
        guard((SimpleNamespace(role="student"), object()))
    assert exc.value.status_code == 403
    admin = SimpleNamespace(role="admin")
    assert guard((admin, object())) is admin
