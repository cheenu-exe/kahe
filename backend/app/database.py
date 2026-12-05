
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

# Keep your existing Base, _engine_configuration,
# settings, and get_db implementation.

settings = get_settings()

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

SessionLocal = (
    sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
    )
    if engine
    else None
)
