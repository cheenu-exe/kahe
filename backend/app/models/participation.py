"""Minimal relational foundation for dashboard and future evidence workflows."""
from datetime import datetime
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column
from app.database import Base

class StudentProfile(Base):
    __tablename__ = "student_profiles"
    student_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    department: Mapped[str | None] = mapped_column(String(160), index=True)
    academic_year: Mapped[str | None] = mapped_column(String(32))

class EvidenceSubmission(Base):
    __tablename__ = "verification_submissions"
    __table_args__ = (
        CheckConstraint("status IN ('pending','ai_verified','verified','rejected')", name="ck_submission_status"),
        Index("ix_submission_student_status", "student_id", "status"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    event_id: Mapped[str] = mapped_column(String(255), nullable=False)
    event_title: Mapped[str] = mapped_column(String(500), nullable=False)
    method: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending", nullable=False)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

class VerifiedParticipation(Base):
    __tablename__ = "verified_participations"
    __table_args__ = (UniqueConstraint("student_id","event_id",name="uq_verified_student_event"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    event_id: Mapped[str] = mapped_column(String(255), nullable=False)
    submission_id: Mapped[int] = mapped_column(ForeignKey("verification_submissions.id"), unique=True, nullable=False)
    approved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)
