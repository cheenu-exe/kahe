# Deterministic verification engine

The parser extracts evidence without granting approval. The shared validator evaluates event-specific configuration and server-provided identity, team, duplicate and authenticity checks.

Run from backend: python -m unittest app.tests.test_verification

Configuration must come from a trusted event administrator, not the uploaded email. Uploaded Authentication-Results and From headers do not establish authenticity. No DKIM or organizer-token verifier is implemented yet; default decisions are pending. Do not pass trusted_authenticity=True without a real trusted verifier.

Current scope: reusable engine and synthetic unit tests. The existing repository has no participation/team models or verification submission workflow. Database persistence, private evidence storage, admin configuration/review, audit records, upload endpoint and frontend wiring remain follow-up integration work. No existing application behavior is changed.
