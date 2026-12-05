"""Read-only admin overview backed by the existing discovery snapshot."""
from datetime import datetime, time, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, Response
from app.routes.auth import require_roles
from app.routes.discovery import _get_upstream

router = APIRouter(prefix="/api/admin", tags=["Admin overview"])
IST = timezone(timedelta(hours=5, minutes=30))

def parse_date(value, end=False):
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if len(value) == 10 and end:
            parsed = datetime.combine(parsed.date(), time.max)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=IST)
        return parsed.astimezone(timezone.utc)
    except (ValueError, OverflowError):
        return None

def summarize_discovery(payload, now):
    result = {"total": None, "active": None, "unknown_registration": None,
              "status": "unavailable", "generated_at": None, "upcoming_deadlines": []}
    if payload.get("status") != "success" or not isinstance(payload.get("data"), list):
        return result
    result["generated_at"] = payload.get("generated_at")
    if payload.get("loading"):
        result["status"] = "refreshing"
        return result
    if not result["generated_at"]:
        return result
    events = {str(e["id"]): e for e in payload["data"] if isinstance(e, dict) and e.get("id")}
    active = unknown = 0
    deadlines = []
    for identifier, event in events.items():
        deadline = parse_date(event.get("registration_end"), end=True)
        opens = parse_date(event.get("registration_start"))
        if deadline is None:
            unknown += 1
        elif deadline >= now:
            if opens is not None and opens > now:
                pass
            elif opens is None:
                unknown += 1
            else:
                active += 1
            deadlines.append({"id": identifier, "title": event.get("title") or "Untitled hackathon",
                              "deadline": deadline.isoformat()})
    sources = payload.get("sources") or []
    coverage_uncertain = not sources or any(not isinstance(s, dict) or not s.get("last_successful_sync") for s in sources)
    result.update(total=len(events), active=active, unknown_registration=unknown,
                  status="stale" if payload.get("stale") else "partial coverage" if coverage_uncertain else "ready",
                  upcoming_deadlines=sorted(deadlines, key=lambda e:e["deadline"])[:5])
    return result

@router.get("/overview")
def overview(response: Response, _admin=Depends(require_roles("admin"))):
    response.headers["Cache-Control"] = "private, no-store"
    try:
        payload = _get_upstream("/api/v1/hackathons", timeout=5.0)
    except HTTPException:
        payload = {}
    return {"discovery": summarize_discovery(payload, datetime.now(timezone.utc)),
            "participation": {"status": "not_connected", "submissions": None,
                              "verified": None, "pending": None,
                              "department_performance": None, "trends": None,
                              "recent_submissions": None}}
