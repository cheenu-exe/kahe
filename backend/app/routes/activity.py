"""Institutional registry and confirmed student-event activity."""
import csv
import io
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.auth import User
from app.models.participation import StudentProfile
from app.models.activity import StudentEventActivity as Activity
from app.routes.auth import require_roles, require_csrf
from app.routes.discovery import get_hackathon
from app.utils.identity import normalize_institutional_email, InstitutionalEmailError

router = APIRouter(prefix="/api/activity", tags=["Student activity"])
staff = require_roles("admin","coordinator","trainer")
STAGES = ("registered","participated","achievement")
MAX_CSV = 1024 * 1024
MAX_ROWS = 1000

def totals(rows):
    return {stage: sum(1 for row in rows if row.stage == stage) for stage in STAGES}

def no_cache(response):
    response.headers["Cache-Control"] = "private, no-store"

def serialize_activity(row):
    return {"event_id":row.event_id,"event_title":row.event_title,"stage":row.stage,
            "achievement":row.achievement,"confirmed_at":row.confirmed_at,"source":row.source}

@router.get("/students")
def registry(response: Response, search: str = Query("",max_length=160), department: str = Query("",max_length=160), year: str = Query("",max_length=32), offset: int = Query(0,ge=0), limit: int = Query(50,ge=1,le=100), user=Depends(staff), db: Session=Depends(get_db)):
    no_cache(response)
    counts = select(Activity.student_id, *[func.sum(case((Activity.stage==stage,1),else_=0)).label(stage) for stage in STAGES]).group_by(Activity.student_id).subquery()
    q = select(User.id,User.display_name,User.email,StudentProfile.department,StudentProfile.academic_year,*[func.coalesce(getattr(counts.c,stage),0).label(stage) for stage in STAGES]).outerjoin(StudentProfile,StudentProfile.student_id==User.id).outerjoin(counts,counts.c.student_id==User.id).where(User.role=="student")
    if search:
        q=q.where(func.lower(User.display_name).contains(search.lower(),autoescape=True)|func.lower(User.email).contains(search.lower(),autoescape=True))
    if department: q=q.where(StudentProfile.department==department)
    if year: q=q.where(StudentProfile.academic_year==year)
    total=db.scalar(select(func.count()).select_from(q.subquery())) or 0
    return {"total":total,"students":[dict(row) for row in db.execute(q.order_by(User.display_name,User.id).offset(offset).limit(limit)).mappings()]}

def profile(db, student_id):
    user=db.get(User,student_id)
    if not user or user.role!="student": raise HTTPException(404,"Student not found")
    p=db.get(StudentProfile,student_id)
    rows=list(db.scalars(select(Activity).where(Activity.student_id==student_id).order_by(Activity.confirmed_at.desc(),Activity.id.desc())))
    return {"id":user.id,"display_name":user.display_name,"email":user.email,"department":p.department if p else None,"academic_year":p.academic_year if p else None,"counts":totals(rows),"history":[serialize_activity(row) for row in rows]}

@router.get("/me")
def my_activity(response: Response,user=Depends(require_roles("student")),db: Session=Depends(get_db)):
    no_cache(response)
    return profile(db,user.id)

@router.get("/students/{student_id}")
def student_profile(student_id: int,response: Response,user=Depends(staff),db: Session=Depends(get_db)):
    no_cache(response)
    return profile(db,student_id)

@router.get("/events/{event_id}")
def event_activity(event_id: str,response: Response,user=Depends(staff),db: Session=Depends(get_db)):
    no_cache(response)
    rows=db.execute(select(Activity,User.display_name,StudentProfile.department).join(User,User.id==Activity.student_id).outerjoin(StudentProfile,StudentProfile.student_id==Activity.student_id).where(Activity.event_id==event_id,User.role=="student").order_by(User.display_name,Activity.id)).all()
    students={}
    for activity,name,department in rows:
        entry=students.setdefault(activity.student_id,{"student_id":activity.student_id,"name":name,"department":department,"registered":False,"participated":False,"achievement":False,"achievement_name":None})
        entry[activity.stage]=True
        if activity.stage=="achievement": entry["achievement_name"]=activity.achievement
    return {"counts":totals([r[0] for r in rows]),"students":list(students.values())}

def parse_roster(raw,db,event_id,stage):
    try:
        reader=csv.DictReader(io.StringIO(raw.decode("utf-8-sig"),newline=""))
        if not reader.fieldnames or len(set(reader.fieldnames))!=len(reader.fieldnames) or "email" not in reader.fieldnames:
            raise ValueError("CSV requires an email column")
        if stage=="achievement" and "achievement" not in reader.fieldnames:
            raise ValueError("Achievement CSV requires an achievement column")
        rows=[];seen=set()
        for index,row in enumerate(reader,2):
            if index>MAX_ROWS+1: raise ValueError("Maximum 1000 rows")
            try:
                if None in row: raise ValueError("Unexpected columns")
                email=normalize_institutional_email((row.get("email") or "").strip())
                achievement=(row.get("achievement") or "").strip() if stage=="achievement" else None
                if stage=="achievement" and (not achievement or len(achievement)>160): raise ValueError("Invalid achievement")
                student=db.scalar(select(User).where(User.email==email,User.role=="student",User.is_active.is_(True)))
                if not student: raise ValueError("No active student account")
                if student.id in seen: raise ValueError("Duplicate in file")
                seen.add(student.id)
                exists=db.scalar(select(Activity.id).where(Activity.student_id==student.id,Activity.event_id==event_id,Activity.stage==stage))
                rows.append({"row":index,"email":email,"student_id":student.id,"achievement":achievement,"result":"duplicate" if exists else "ready"})
            except (ValueError,InstitutionalEmailError) as exc:
                rows.append({"row":index,"result":"invalid","reason":str(exc)})
        return rows
    except (UnicodeError,csv.Error,ValueError) as exc:
        raise HTTPException(422,str(exc))

@router.post("/import")
async def import_activity(event_id: str=Form(...,min_length=1,max_length=255),stage: str=Form(...),source_reference: str=Form(...,min_length=1,max_length=500),confirm: bool=Form(False),file: UploadFile=File(...),identity=Depends(require_csrf),db: Session=Depends(get_db)):
    user,_=identity
    if user.role not in ("admin","coordinator","trainer"): raise HTTPException(403,"Import permission required")
    if stage not in STAGES or not source_reference.strip(): raise HTTPException(422,"Invalid stage or source reference")
    if not (file.filename or "").lower().endswith(".csv"): raise HTTPException(422,"CSV files only")
    raw=await file.read(MAX_CSV+1)
    if len(raw)>MAX_CSV: raise HTTPException(413,"CSV exceeds 1 MB")
    event=get_hackathon(event_id,_identity=identity)["event"]
    if not event.get("id") or str(event["id"])!=event_id or not event.get("title"): raise HTTPException(422,"Invalid event")
    rows=parse_roster(raw,db,event_id,stage)
    inserted=0
    if confirm:
        for row in rows:
            if row["result"]!="ready": continue
            try:
                with db.begin_nested():
                    db.add(Activity(student_id=row["student_id"],event_id=event_id,event_title=str(event["title"])[:500],stage=stage,achievement=row["achievement"],source="official_csv",source_reference=source_reference.strip(),confirmed_by=user.id))
                    db.flush()
                row["result"]="imported";inserted+=1
            except IntegrityError:
                # Only treat an actual existing student/event/stage as a duplicate.
                existing=db.scalar(select(Activity.id).where(Activity.student_id==row["student_id"],Activity.event_id==event_id,Activity.stage==stage))
                if not existing: raise
                row["result"]="duplicate"
        db.commit()
    return {"event_title":event["title"],"stage":stage,"inserted":inserted,"rows":rows}
