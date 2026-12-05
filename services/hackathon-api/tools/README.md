# Python discovery scraper and report CLI

The user-supplied Python scraper is now the active discovery service for the KAHE portal. The Go project retained in `services/hackathon-api/` is an inactive reference; it is no longer built or launched by the portal.

## Supported coverage

The scraper queries seven public sources. Unstop, Devfolio, Devpost, Hack2Skill, MLH, and Devnovate use the scrapers in `engine/`, mapped to portal fields by `engine_adapter.py`. HackerEarth still uses `all_platforms_report.py`. ReSkilll and WhereUElevate are not covered. Events whose end date (or, without one, registration deadline) has passed are dropped. The API-mapping notes below about `_normalize_event` apply to HackerEarth only; the standalone report still uses the older scraper for its own six sources.

## Runtime API

`service.py` wraps `all_platforms_report.py` and serves the existing scraper-side contract on port 8080:

- `GET /health`
- `GET /api/v1/hackathons` with optional `platform`, `mode`, and explicit `refresh=true`
- `GET /api/v1/hackathons/{id}`
- `GET /api/v1/sources`
- `GET /api/v1/stats`

List responses include `status`, `count`, `data`, `platform_counts`, `generated_at`, and source status. Event IDs are stable hashes of the platform plus source URL (or title when a URL is absent). The KAHE FastAPI proxy remains session-protected. Discovery listings are separate from student registrations and evidence verification.

The adapter maps supplied fields into the portal's detail-page aliases. Only absolute, parseable dates are exposed as date values; relative source text is retained separately rather than shown as a verified deadline. Exact numeric prize amounts are exposed in `prize_pool.total_prize_pool`; original prize wording remains in `prize_pool_text`. The supplied script has no verified prize-distribution structure, so `distribution` is empty. Missing dates, locations, team limits, registration starts, venue, coordinates, and other detail fields stay absent/null; the adapter does not infer them from placeholders or fabricate event facts.

Responses are cached for 15 minutes for routine API reads. The first discovery-page load, a full page reload, or an explicit manual refresh sends `refresh=true`; returning from an event detail view does not trigger a new upstream scrape. Server-side source limits default to a 3-second request timeout and at most two API pages per source. Override with `HACKATHON_CACHE_TTL_SECONDS`, `HACKATHON_SOURCE_TIMEOUT_SECONDS`, and `HACKATHON_MAX_PAGES` as needed.

## Local development

From the repository root, install dependencies and start the Vite frontend, FastAPI backend, and Python scraper with:

```bash
python3 -m pip install -r backend/requirements.txt -r services/hackathon-api/tools/requirements.txt
pnpm dev
```

The local development command starts the scraper at `127.0.0.1:8080`. The Docker runtime installs the isolated scraper `requests` dependency and launches the same ASGI service alongside FastAPI.

## Standalone text report

The script remains directly runnable and still writes its report to the current working directory:

```bash
python3 -m pip install -r services/hackathon-api/tools/requirements.txt
python services/hackathon-api/tools/all_platforms_report.py
```

It generates `all_hackathons.txt` and lists per-source counts. Some sources are represented only by public listing-page links, and unavailable fields may be rendered as `Not provided` in the report; those placeholders are not verified facts. The report CLI and API runtime share the six source functions and have offline tests under `test_all_platforms_report.py` and `test_service.py`.
