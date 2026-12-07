from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import String, ForeignKey, select
from sqlalchemy.orm import Mapped, mapped_column, Session
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
import logging
from sqlalchemy import inspect
from app.database import Base, get_db
from app.models.auth import User
from app.models.participation import StudentProfile
from app.routes.auth import require_roles, require_csrf
from app.services.auth_service import hash_password
from app.utils.identity import normalize_institutional_email, InstitutionalEmailError

router = APIRouter(prefix='/api/students', tags=['Student registry'])

class StudentRoster(Base):
    __tablename__ = 'student_roster'
    student_id: Mapped[int] = mapped_column(ForeignKey('users.id'), primary_key=True)
    roll_number: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    batch: Mapped[str] = mapped_column(String(160), nullable=False)

class StudentCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=160)
    email: str = Field(min_length=5, max_length=254)
    roll_number: str = Field(min_length=3, max_length=64, pattern=r'^[A-Za-z0-9_-]+$')
    department: str = Field(min_length=1, max_length=160)
    academic_year: str = Field(pattern=r'^20[0-9]{2}$')
    batch: str = Field(min_length=1, max_length=160)

def record(user, profile, roster):
    return dict(id=user.id, name=user.display_name, email=user.email,
                department=profile.department if profile else None,
                academic_year=profile.academic_year if profile else None,
                roll_number=roster.roll_number if roster else None,
                batch=roster.batch if roster else None,
                is_active=user.is_active, must_change_password=user.must_change_password)

@router.get('')
def list_students(_admin=Depends(require_roles('admin')), db: Session=Depends(get_db)):
    rows = db.execute(select(User, StudentProfile, StudentRoster)
        .outerjoin(StudentProfile, StudentProfile.student_id == User.id)
        .outerjoin(StudentRoster, StudentRoster.student_id == User.id)
        .where(User.role == 'student').order_by(User.display_name, User.id))
    return [record(*row) for row in rows]

@router.post('', status_code=201)
def create_student(payload: StudentCreate, _admin=Depends(require_roles('admin')),
                   _csrf=Depends(require_csrf), db: Session=Depends(get_db)):
    try:
        email = normalize_institutional_email(payload.email)
    except InstitutionalEmailError as exc:
        raise HTTPException(422, str(exc)) from exc
    roll = payload.roll_number.upper()
    if db.scalar(select(User.id).where(User.email == email)) or db.scalar(select(StudentRoster.student_id).where(StudentRoster.roll_number == roll)):
        raise HTTPException(409, 'Email or roll number already exists.')
    try:
        user = User(email=email, display_name=payload.name, role='student',
                    password_hash=hash_password(roll), is_active=True, must_change_password=True)
        db.add(user)
        db.flush()
        profile = StudentProfile(student_id=user.id, department=payload.department, academic_year=payload.academic_year)
        roster = StudentRoster(student_id=user.id, roll_number=roll, batch=payload.batch)
        db.add_all([profile, roster])
        db.commit()
        return record(user, profile, roster)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, 'Email or roll number already exists.') from exc


from sqlalchemy import delete
from app.models.auth import AuthSession
from app.models.participation import EvidenceSubmission, VerifiedParticipation

@router.get('/{student_id}')
def student_overview(student_id: int, _admin=Depends(require_roles('admin')), db: Session=Depends(get_db)):
    row = db.execute(select(User, StudentProfile, StudentRoster)
        .outerjoin(StudentProfile, StudentProfile.student_id == User.id)
        .outerjoin(StudentRoster, StudentRoster.student_id == User.id)
        .where(User.id == student_id, User.role == 'student')).first()
    if not row:
        raise HTTPException(404, 'Student not found.')
    history = db.execute(select(VerifiedParticipation.event_id, EvidenceSubmission.event_title, VerifiedParticipation.approved_at)
        .join(EvidenceSubmission, EvidenceSubmission.id == VerifiedParticipation.submission_id)
        .where(VerifiedParticipation.student_id == student_id)
        .order_by(VerifiedParticipation.approved_at.desc())).mappings().all()
    return dict(student=record(*row), registered=None, upcoming=None, achievements=None,
                participated=len(history), history=[dict(item) for item in history])

class RemoveStudent(BaseModel):
    roll_number: str = Field(min_length=1, max_length=64)
    confirmation: str = Field(max_length=16)

@router.post('/{student_id}/remove')
def remove_student(student_id: int, payload: RemoveStudent, _admin=Depends(require_roles('admin')),
                   _csrf=Depends(require_csrf), db: Session=Depends(get_db)):
    user = db.scalar(select(User).where(User.id == student_id, User.role == 'student').with_for_update())
    roster = db.get(StudentRoster, student_id)
    if not user:
        raise HTTPException(404, 'Student not found.')
    if not roster or payload.roll_number != roster.roll_number or payload.confirmation != 'CONFIRM':
        raise HTTPException(400, 'Enter the exact student roll number and CONFIRM.')
    user.is_active = False
    db.execute(delete(AuthSession).where(AuthSession.user_id == student_id))
    db.commit()
    return {'removed': True}


from typing import Literal
from app.models.discovery import SavedHackathon

class AccountActionItem(BaseModel):
    id: int
    roll_number: str = Field(max_length=64)

class AccountAction(BaseModel):
    action: Literal['activate', 'deactivate', 'delete']
    students: list[AccountActionItem] = Field(min_length=1, max_length=500)
    confirmation: Literal['CONFIRM']

@router.post('/actions')
def account_actions(payload: AccountAction, _admin=Depends(require_roles('admin')),
                    _csrf=Depends(require_csrf), db: Session=Depends(get_db)):
    ids = [item.id for item in payload.students]
    if len(set(ids)) != len(ids):
        raise HTTPException(400, 'Duplicate student selection.')
    users = db.scalars(select(User).where(User.id.in_(ids), User.role == 'student').order_by(User.id).with_for_update()).all()
    if len(users) != len(ids):
        raise HTTPException(404, 'One or more students no longer exist.')
    rolls = {item.id: item.roll_number for item in payload.students}
    for user in users:
        roster = db.get(StudentRoster, user.id)
        if not roster or roster.roll_number != rolls[user.id]:
            raise HTTPException(400, 'Every selected roll number must match exactly.')
    try:
        if payload.action == 'delete':
            inspector = inspect(db.connection())
            for model in (EvidenceSubmission, VerifiedParticipation):
                if inspector.has_table(model.__tablename__) and db.scalar(select(model.id).where(model.student_id.in_(ids)).limit(1)) is not None:
                    raise HTTPException(409, 'Academic records exist. Deactivate these accounts instead.')
        db.execute(delete(AuthSession).where(AuthSession.user_id.in_(ids)))
        if payload.action in ('activate', 'deactivate'):
            for user in users:
                user.is_active = payload.action == 'activate'
        else:
            for model in (SavedHackathon, StudentRoster, StudentProfile):
                if inspector.has_table(model.__tablename__):
                    db.execute(delete(model).where(model.student_id.in_(ids)))
            for user in users:
                db.delete(user)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, 'Related records prevent deletion. Deactivate instead.') from exc
    except SQLAlchemyError as exc:
        db.rollback()
        logging.getLogger(__name__).exception('Student account action failed')
        raise HTTPException(500, 'Database account action failed. Check backend logs and schema.') from exc
    return {'affected': len(ids), 'action': payload.action}
