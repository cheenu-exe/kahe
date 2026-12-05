
import os

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import engine
from app.models.auth import User
from app.services.auth_service import hash_password
from app.utils.identity import normalize_institutional_email


INITIAL_PAIRS = [
    (
        "INITIAL_STUDENT_ONE_EMAIL",
        "INITIAL_STUDENT_ONE_PASSWORD",
        "KAHE Student 1",
        "student",
    ),
    (
        "INITIAL_STUDENT_TWO_EMAIL",
        "INITIAL_STUDENT_TWO_PASSWORD",
        "KAHE Student 2",
        "student",
    ),
    (
        "INITIAL_ADMIN_EMAIL",
        "INITIAL_ADMIN_PASSWORD",
        "KAHE Administrator",
        "admin",
    ),
]


def initialize_accounts() -> int:
    if engine is None:
        return 0

    created = 0

    with Session(engine) as db, db.begin():
        for email_key, password_key, display_name, role in INITIAL_PAIRS:
            raw_email = os.getenv(email_key)
            raw_password = os.getenv(password_key)

            if not raw_email and not raw_password:
                continue

            if not raw_email or not raw_password:
                raise RuntimeError(
                    f"Bootstrap configuration is incomplete for {email_key}."
                )

            email = normalize_institutional_email(raw_email)

            existing = db.scalar(
                select(User).where(User.email == email)
            )

            if existing:
                continue

            db.add(
                User(
                    email=email,
                    display_name=display_name,
                    role=role,
                    password_hash=hash_password(raw_password),
                    is_active=True,
                )
            )

            created += 1

    return created
