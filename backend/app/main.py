from contextlib import asynccontextmanager
import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from app.routes import auth, discovery, health, admin_overview, dashboard, students
from app.database import engine
from app.models.participation import StudentProfile
from app.services.bootstrap import initialize_accounts

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Idempotent baseline for the fresh managed schema; migration history will replace this
    # bootstrap call as the model set expands. Existing account rows are never overwritten.
    if engine is not None:
        StudentProfile.__table__.create(engine, checkfirst=True)
        students.StudentRoster.__table__.create(engine, checkfirst=True)
    initialize_accounts()
    yield

app = FastAPI(title='KAHE Hackathon Portal API', version='0.3.0', description='Institutional hackathon participation management API.', lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=['http://localhost:3000'], allow_credentials=True, allow_methods=['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], allow_headers=['Content-Type', 'X-CSRF-Token'])
app.include_router(health.router)
app.include_router(auth.router)
app.include_router(discovery.router)
app.include_router(admin_overview.router)
app.include_router(dashboard.router)
app.include_router(students.router)

frontend_dist = os.getenv('FRONTEND_DIST_DIR', '')
if frontend_dist and os.path.isfile(os.path.join(frontend_dist, 'index.html')):
    asset_dir = os.path.join(frontend_dist, 'assets')
    if os.path.isdir(asset_dir):
        app.mount('/assets', StaticFiles(directory=asset_dir), name='frontend-assets')

    @app.get('/', include_in_schema=False)
    def frontend_index():
        return FileResponse(os.path.join(frontend_dist, 'index.html'))
