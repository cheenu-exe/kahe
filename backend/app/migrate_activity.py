from app.database import Base, engine
from app.models.auth import User, AuthSession
from app.models.activity import StudentEventActivity

if __name__ == "__main__":
    if engine is None: raise RuntimeError("DATABASE_URL is required")
    Base.metadata.create_all(engine,tables=[StudentEventActivity.__table__],checkfirst=True)
