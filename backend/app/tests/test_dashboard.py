from datetime import datetime, timezone
import unittest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.database import Base
from app.models.auth import User
from app.models.participation import StudentProfile, EvidenceSubmission, VerifiedParticipation
from app.routes.dashboard import summarize_participation
from app.routes.auth import require_roles
from fastapi import HTTPException

class DashboardTests(unittest.TestCase):
    def setUp(self):
        self.engine=create_engine("sqlite://")
        Base.metadata.create_all(self.engine,tables=[User.__table__,StudentProfile.__table__,EvidenceSubmission.__table__,VerifiedParticipation.__table__])
        self.db=Session(self.engine)
        self.db.add_all([User(id=i,email=f"student{i}@example.org",display_name=f"Student {i}",role="student",password_hash="test") for i in (1,2)])
        self.db.add(StudentProfile(student_id=1,department="CSBS"))
        self.db.add_all([EvidenceSubmission(id=1,student_id=1,event_id="a",event_title="A",method="email",status="verified"),EvidenceSubmission(id=2,student_id=2,event_id="b",event_title="B",method="certificate",status="ai_verified")])
        self.db.add(VerifiedParticipation(student_id=1,event_id="a",submission_id=1))
        self.db.commit()
    def tearDown(self):
        self.db.close()
        self.engine.dispose()
    def test_student_isolation(self):
        result=summarize_participation(self.db,2)
        self.assertEqual((result["submissions"],result["verified"],result["pending"]),(1,0,1))
        self.assertEqual([r["event_title"] for r in result["recent_submissions"]],["B"])
        self.assertIsNone(result["department_performance"])
    def test_admin_aggregation(self):
        result=summarize_participation(self.db)
        self.assertEqual((result["submissions"],result["verified"],result["pending"]),(2,1,1))
        self.assertEqual(result["department_performance"],[{"department":"CSBS","verified":1}])
    def test_student_cannot_access_admin(self):
        with self.assertRaises(HTTPException) as exc:
            require_roles("admin")((self.db.get(User,1),object()))
        self.assertEqual(exc.exception.status_code,403)
