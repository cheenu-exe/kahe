"""Role-scoped dashboard statistics. No writes or evidence file access."""
from collections import Counter
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.auth import User
from app.models.participation import EvidenceSubmission as Submission, StudentProfile, VerifiedParticipation as Participation
from app.routes.auth import require_roles

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])

def summarize_participation(db: Session, student_id: int | None = None):
    submissions = select(Submission)
    verified = select(Participation)
    if student_id is not None:
        submissions = submissions.where(Submission.student_id == student_id)
        verified = verified.where(Participation.student_id == student_id)
    s = submissions.subquery()
    v = verified.subquery()
    count = lambda query: db.scalar(query) or 0
    result = {
        "status": "ready",
        "submissions": count(select(func.count()).select_from(s)),
        "verified": count(select(func.count()).select_from(v)),
        "pending": count(select(func.count()).select_from(s).where(s.c.status.in_(["pending","ai_verified"]))),
        "recent_submissions": [],
        "department_performance": None,
        "trends": None,
    }
    recent = select(s.c.id,s.c.event_title,s.c.method,s.c.status,s.c.submitted_at)
    if student_id is None:
        recent = recent.add_columns(User.display_name.label("student_name")).join(User, User.id == s.c.student_id)
    for row in db.execute(recent.order_by(s.c.submitted_at.desc(), s.c.id.desc()).limit(5)).mappings():
        result["recent_submissions"].append(dict(row))
    if student_id is None:
        department = func.coalesce(StudentProfile.department, "Unassigned")
        rows = db.execute(select(department,func.count(v.c.id)).select_from(v).outerjoin(StudentProfile,StudentProfile.student_id==v.c.student_id).group_by(department).order_by(func.count(v.c.id).desc(),department))
        result["department_performance"] = [{"department":name,"verified":n} for name,n in rows]
        # Six calendar months, UTC; approvals counted on approval date, not submission date.
        now = datetime.now(timezone.utc)
        months = []
        for offset in range(5,-1,-1):
            index = now.year*12 + now.month-1-offset
            months.append(f"{index//12:04d}-{index%12+1:02d}")
        start = datetime.fromisoformat(months[0]+"-01T00:00:00+00:00")
        submitted = Counter(d.strftime("%Y-%m") for d in db.scalars(select(s.c.submitted_at).where(s.c.submitted_at>=start)))
        approved = Counter(d.strftime("%Y-%m") for d in db.scalars(select(v.c.approved_at).where(v.c.approved_at>=start)))
        result["trends"] = [{"month":month,"submissions":submitted[month],"verified":approved[month]} for month in months]
    return result

def read_summary(response, db, student_id):
    response.headers["Cache-Control"] = "private, no-store"
    try:
        return summarize_participation(db, student_id)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(503,"Dashboard records are temporarily unavailable.")

@router.get("/student")
def student_dashboard(response: Response, user: User = Depends(require_roles("student")), db: Session = Depends(get_db)):
    return read_summary(response,db,user.id)

@router.get("/admin")
def admin_dashboard(response: Response, user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    return read_summary(response,db,None)
