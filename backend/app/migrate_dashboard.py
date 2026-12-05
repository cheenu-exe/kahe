"""Run once with the configured DATABASE_URL before deploying dashboard routes."""
from app.database import Base, engine
from app.models.auth import User, AuthSession
from app.models.participation import StudentProfile, EvidenceSubmission, VerifiedParticipation

def upgrade():
    if engine is None:
        raise RuntimeError("DATABASE_URL is required")
    Base.metadata.create_all(engine, tables=[StudentProfile.__table__, EvidenceSubmission.__table__, VerifiedParticipation.__table__], checkfirst=True)

if __name__ == "__main__":
    upgrade()
