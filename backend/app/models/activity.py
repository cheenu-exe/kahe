"""Confirmed activity claims, distinct from evidence verification status."""
from datetime import datetime
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column
from app.database import Base

class StudentEventActivity(Base):
    __tablename__ = "student_event_activity"
    __table_args__ = (
        UniqueConstraint("student_id", "event_id", "stage", name="uq_activity_student_event_stage"),
        CheckConstraint("stage IN ('registered','participated','achievement')", name="ck_activity_stage"),
        Index("ix_activity_event_stage", "event_id", "stage"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    event_id: Mapped[str] = mapped_column(String(255), nullable=False)
    event_title: Mapped[str] = mapped_column(String(500), nullable=False)
    stage: Mapped[str] = mapped_column(String(20), nullable=False)
    achievement: Mapped[str | None] = mapped_column(String(160))
    source: Mapped[str] = mapped_column(String(32), nullable=False)
    source_reference: Mapped[str] = mapped_column(String(500), nullable=False)
    confirmed_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    confirmed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
