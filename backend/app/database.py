import json
import os
import ssl

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import get_settings


class Base(DeclarativeBase):
    pass


def _engine_configuration(database_url: str):
    parsed = make_url(database_url)

    if parsed.drivername in ("mysql", "mysql+pymysql"):
        query = dict(parsed.query)
        tls_value = query.pop("ssl", None)

        parsed = parsed.set(
            drivername="mysql+pymysql",
            query=query,
        )

        connect_args = {}

        if tls_value is not None:
            try:
                tls_options = (
                    json.loads(tls_value)
                    if isinstance(tls_value, str)
                    else tls_value
                )
            except json.JSONDecodeError as exc:
                raise RuntimeError(
                    "DATABASE_URL has an unsupported TLS configuration."
                ) from exc

            if not isinstance(tls_options, dict):
                raise RuntimeError(
                    "DATABASE_URL TLS option must be a JSON object."
                )

            if tls_options.get("rejectUnauthorized", True):
                paths = ssl.get_default_verify_paths()

                ca_file = (
                    paths.cafile
                    if paths.cafile and os.path.isfile(paths.cafile)
                    else None
                )

                ssl_options = {
                    "verify_mode": "required",
                    "check_hostname": True,
                }

                if ca_file:
                    ssl_options["ca"] = ca_file

                connect_args["ssl"] = ssl_options

            else:
                connect_args["ssl"] = {
                    "verify_mode": "none"
                }

        return parsed, connect_args

    return parsed, {}


# Load application settings
settings = get_settings()


# Initialize database engine
if settings.sqlalchemy_url:
    db_url, db_connect_args = _engine_configuration(
        settings.sqlalchemy_url
    )

    engine = create_engine(
        db_url,
        poolclass=NullPool,
        pool_pre_ping=True,
        connect_args=db_connect_args,
    )

else:
    engine = None


# Initialize session factory
SessionLocal = (
    sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
    )
    if engine is not None
    else None
)


# Database dependency for FastAPI routes
def get_db():
    if SessionLocal is None:
        raise RuntimeError(
            "Database is not configured; DATABASE_URL is required "
            "for data operations."
        )

    db = SessionLocal()

    try:
        yield db
    finally:
        db.close()
