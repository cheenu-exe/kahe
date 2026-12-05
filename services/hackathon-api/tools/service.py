import hashlib
import json
import os
import re
import threading
import queue
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import StreamingResponse

import all_platforms_report as scraper
import engine_adapter

app = FastAPI(title="KAHE Python Hackathon Scraper", docs_url=None, redoc_url=None)
SOURCE_NAMES = {
    "unstop": "Unstop",
    "devfolio": "Devfolio",
    "devpost": "Devpost",
    "hack2skill": "Hack2Skill",
    "mlh": "MLH",
    "hackerearth": "HackerEarth",
    "devnovate": "Devnovate",
}
VALID_PLATFORMS = set(SOURCE_NAMES)
CACHE_TTL_SECONDS = max(30, int(os.getenv("HACKATHON_CACHE_TTL_SECONDS", "900")))
# Keep the synchronous API within the portal proxy's request timeout.
scraper.TIMEOUT = max(1, float(os.getenv("HACKATHON_SOURCE_TIMEOUT_SECONDS", "3")))
scraper.MAX_PAGES = max(1, int(os.getenv("HACKATHON_MAX_PAGES", "2")))
# Stay below the portal proxy's 55-second timeout.
FETCH_DEADLINE_SECONDS = 45
_money = re.compile(r"^\s*(?:(?:₹)|(?:INR\s*)|(?:Rs\.?\s*))?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:(?:₹)|(?:INR)|(?:Rs\.?))?\s*$", re.IGNORECASE)
_cache_lock = threading.Lock()
_cache = None
_cache_created = 0.0
_refreshing = False
_last_refresh_attempt = 0.0
_refresh_state_lock = threading.Lock()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _text(value):
    if value is None:
        return None
    cleaned = scraper.clean_text(value)
    if not cleaned or cleaned.lower() in {"not provided", "none", "null"}:
        return None
    return cleaned


def _json_value(value):
    if isinstance(value, (dict, list)):
        return value
    text = _text(value)
    if text and text[:1] in {"{", "["}:
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            return None
    return None


def _organizer(value):
    parsed = _json_value(value)
    if isinstance(parsed, dict):
        for key in ("name", "organization_name", "organisation_name", "organizer_name", "display_name"):
            label = _text(parsed.get(key))
            if label:
                return label
        return None
    return _text(value)


def _location(value):
    parsed = _json_value(value)
    if isinstance(parsed, dict):
        parts = []
        for key in ("venue", "address", "district", "city", "state", "region", "country", "name", "location"):
            item = parsed.get(key)
            if isinstance(item, (dict, list)):
                nested = _location(item)
                if nested:
                    parts.extend(part.strip() for part in nested.split(","))
            else:
                text = _text(item)
                if text:
                    parts.append(text)
        return ", ".join(dict.fromkeys(parts)) or None
    if isinstance(parsed, list):
        parts = [_location(item) for item in parsed]
        return ", ".join(dict.fromkeys(part for part in parts if part)) or None
    return _text(value)


def _date(value):
    text = _text(value)
    if not text:
        return None
    try:
        return date.fromisoformat(text).isoformat()
    except ValueError:
        pass
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).isoformat()
    except ValueError:
        pass
    for date_format in ("%b %d, %Y", "%B %d, %Y", "%d %b %Y", "%d %B %Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(text, date_format).date().isoformat()
        except ValueError:
            continue
    return None


def _http_url(value):
    text = _text(value)
    if not text:
        return None
    parsed = urlparse(text)
    return text if parsed.scheme in {"http", "https"} and parsed.netloc else None


def _mode(value):
    text = (_text(value) or "").lower()
    if "hybrid" in text:
        return "hybrid"
    if any(term in text for term in ("online", "virtual", "remote")):
        return "online"
    if any(term in text for term in ("offline", "in-person", "in person", "on-campus", "on campus")):
        return "offline"
    return None


def _prize_total(value):
    text = _text(value)
    if not text or not re.search(r"₹|\bINR\b|\bRs\.?", text, re.IGNORECASE):
        return None
    match = _money.fullmatch(text)
    if not match:
        return None
    try:
        amount = Decimal(match.group(1).replace(",", ""))
    except InvalidOperation:
        return None
    return int(amount) if amount == amount.to_integral_value() else float(amount)


def _numeric_amount(value):
    if isinstance(value, bool) or value is None:
        return None
    try:
        amount = Decimal(str(value).replace(",", "").strip())
    except (InvalidOperation, ValueError):
        return None
    if not amount.is_finite() or amount < 0:
        return None
    return amount


def _is_inr(currency):
    text = (_text(currency) or "").lower().strip()
    return text in {"inr", "₹", "rs", "rupee", "rupees", "fa-rupee", "indian rupee"}


def _prize_details(value):
    parsed = _json_value(value)
    if isinstance(parsed, dict):
        items = parsed.get("distribution") or parsed.get("prizes")
        if isinstance(items, list):
            parsed = items
        else:
            currency = parsed.get("currencyCode") or parsed.get("currency_code") or parsed.get("currency")
            amount = _numeric_amount(parsed.get("total_prize_pool"))
            if amount is not None and _is_inr(currency):
                return (int(amount) if amount == amount.to_integral_value() else float(amount)), []
    if isinstance(parsed, list):
        distribution = []
        total = Decimal(0)
        all_inr_amounts_known = bool(parsed)
        for award in parsed:
            if not isinstance(award, dict):
                all_inr_amounts_known = False
                continue
            currency = award.get("currencyCode") or award.get("currency_code") or award.get("currency")
            amount = _numeric_amount(award.get("cash", award.get("amount", award.get("value"))))
            if amount is None or not _is_inr(currency):
                all_inr_amounts_known = False
                continue
            total += amount
            if amount > 0:
                distribution.append({
                    "position": _text(award.get("rank") or award.get("position") or award.get("name")),
                    "amount": int(amount) if amount == amount.to_integral_value() else float(amount),
                })
        total_value = int(total) if all_inr_amounts_known and total == total.to_integral_value() else float(total) if all_inr_amounts_known else None
        return total_value, distribution
    return _prize_total(value), []


def _event_id(platform: str, event_url: str | None, external_id: str | None, title: str) -> str:
    identity = event_url or external_id or title
    digest = hashlib.sha256(f"{platform}|{identity}".encode("utf-8")).hexdigest()[:24]
    return f"{platform}-{digest}"


def _normalize_event(raw: dict) -> dict:
    source_name = _text(raw.get("source")) or "Unknown"
    platform = source_name.lower().replace(" ", "")
    title = _text(raw.get("title")) or "Untitled hackathon"
    event_url = _http_url(raw.get("event_url"))
    external_id = _text(raw.get("external_id"))
    start_date_text = _text(raw.get("start_date"))
    event_end_date_text = _text(raw.get("event_end_date"))
    registration_start_text = _text(raw.get("registration_start"))
    deadline_text = _text(raw.get("registration_deadline"))
    start_date = _date(start_date_text)
    event_end_date = _date(event_end_date_text)
    registration_start = _date(registration_start_text)
    deadline = _date(deadline_text)
    prize_text = _text(raw.get("prize"))
    total_prize, distribution = _prize_details(raw.get("prize"))
    organizer = _organizer(raw.get("organizer"))
    location = _location(raw.get("location"))
    team_size = _text(raw.get("team_size"))
    prize_pool = {"total_prize_pool": total_prize, "distribution": distribution}
    optional_fields = {
        "organizer": organizer,
        "location": location,
        "team_size": team_size,
        "registration_start": registration_start,
        "registration_deadline": deadline,
        "event_start_date": start_date,
        "event_end_date": event_end_date,
        "mode": _mode(raw.get("mode")),
        "eligibility": _text(raw.get("eligibility")),
        "total_prize_pool": total_prize,
        "description": _text(raw.get("description")),
        "event_url": event_url,
    }
    missing = [key for key, value in optional_fields.items() if value is None]
    fields = [key for key, value in optional_fields.items() if value is not None]
    return {
        "id": _event_id(platform, event_url, external_id, title),
        "title": title,
        "platform": platform,
        "external_id": external_id,
        "mode": _mode(raw.get("mode")) or "",
        "location": location,
        "country": None,
        "start_date": start_date,
        "end_date": event_end_date,
        "registration_end": deadline,
        "url": event_url or "",
        "event_url": event_url,
        "event_start_date": start_date,
        "event_start_date_text": start_date_text,
        "event_end_date": event_end_date,
        "event_end_date_text": event_end_date_text,
        "registration_start": registration_start,
        "registration_start_text": registration_start_text,
        "registration_deadline": deadline,
        "registration_deadline_text": deadline_text,
        "organizer": organizer,
        "organizer_name": organizer,
        "team_size": team_size,
        "eligibility": _text(raw.get("eligibility")),
        "prize_pool": prize_pool,
        "prize_pool_details": prize_pool,
        "prize_pool_text": prize_text,
        "prizes": [],
        "description_text": _text(raw.get("description")),
        "description_html": None,
        "summary": None,
        "sections": [],
        "registration_url": None,
        "poster_url": engine_adapter._poster_url(raw.get("poster_url"), raw.get("banner_url")),
        "banner_url": engine_adapter._poster_url(raw.get("poster_url"), raw.get("banner_url")),
        "source_url": event_url,
        "source_updated_at": None,
        "venue": None,
        "address": None,
        "city": None,
        "state": None,
        "latitude": None,
        "longitude": None,
        "map_url": None,
        "min_team_size": None,
        "max_team_size": None,
        "participation_type": None,
        "format": None,
        "tags": [],
        "fields_extracted": fields,
        "fields_missing": missing,
        "extraction_errors": [],
        "extraction_status": "partial" if missing else "success",
        "raw_data": raw,
    }


def _engine_event(platform: str, fields: dict) -> dict:
    title = _text(fields.get("title")) or "Untitled hackathon"
    event_url = _http_url(fields.get("event_url"))
    external_id = _text(fields.get("external_id"))
    start = _date(fields.get("event_start_date"))
    end = _date(fields.get("event_end_date"))
    deadline = _date(fields.get("registration_end"))
    return {
        "id": _event_id(platform, event_url, external_id, title),
        "title": title,
        "platform": platform,
        "external_id": external_id,
        "mode": fields.get("mode") or "",
        "location": fields.get("location"),
        "start_date": start,
        "end_date": end,
        "event_start_date": start,
        "event_end_date": end,
        "registration_start": _date(fields.get("registration_start")),
        "registration_end": deadline,
        "registration_deadline": deadline,
        "url": event_url or "",
        "event_url": event_url,
        "registration_url": _http_url(fields.get("registration_url")),
        "poster_url": engine_adapter._poster_url(fields.get("poster_url")),
        "banner_url": engine_adapter._poster_url(fields.get("poster_url")),
        "organizer": fields.get("organizer"),
        "team_size": fields.get("team_size"),
        "eligibility": fields.get("eligibility"),
        "prize_pool_text": fields.get("prize"),
        "description_text": fields.get("description"),
        "tags": fields.get("tags") or [],
    }


def _is_current(event: dict) -> bool:
    """Drop events whose end date (or, without one, registration deadline) has passed."""
    last_day = event.get("end_date") or event.get("registration_deadline")
    return not last_day or last_day[:10] >= date.today().isoformat()


def _fetch_hackerearth() -> list[dict]:
    # No replacement engine was supplied for HackerEarth.
    scraper.ALL_EVENTS.clear()
    scraper.SOURCE_STATUS.clear()
    scraper.scrape_hackerearth()
    message = scraper.SOURCE_STATUS.get("HackerEarth", {}).get("message", "")
    if message.lower().startswith("failed:"):
        raise RuntimeError(message[7:].strip())
    return [_normalize_event(raw) for raw in scraper.remove_duplicates()]


def _fetch_platform(platform: str) -> list[dict]:
    if platform == "hackerearth":
        return _fetch_hackerearth()
    return [_engine_event(platform, fields) for fields in engine_adapter.FETCHERS[platform]()]


def _scrape_all(generated_at: str) -> tuple[list[dict], list[dict]]:
    global _cache
    pool = ThreadPoolExecutor(max_workers=len(SOURCE_NAMES))
    futures = {pool.submit(_fetch_platform, key): key for key in SOURCE_NAMES}
    pending = set(futures)
    events, reports = [], []
    deadline = time.monotonic() + FETCH_DEADLINE_SECONDS

    def publish_partial() -> None:
        global _cache
        counts = {key: 0 for key in SOURCE_NAMES}
        for event in events:
            counts[event["platform"]] = counts.get(event["platform"], 0) + 1
        # Publish each completed source so the UI can render before every source finishes.
        _cache = {
            "status": "success",
            "count": len(events),
            "data": list(events),
            "platform_counts": counts,
            "generated_at": generated_at,
            "sources": list(reports),
            "loading": True,
            "stale": False,
        }

    try:
        while pending:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            done, pending = wait(pending, timeout=min(remaining, 0.5), return_when=FIRST_COMPLETED)
            for future in done:
                platform = futures[future]
                found, error = [], None
                if future.exception() is not None:
                    error = str(future.exception())
                else:
                    found = [event for event in future.result() if _is_current(event)]
                events.extend(found)
                reports.append({
                    "platform": platform,
                    "status": "failed" if error else "success" if found else "empty",
                    "events_discovered": len(found),
                    "events_enriched": 0,
                    "failed_extractions": 0,
                    "error_message": error,
                    "duration_ms": 0,
                    "last_successful_sync": None if error else generated_at,
                    "message": f"Failed: {error}" if error else "Success",
                })
                publish_partial()
    finally:
        for future in pending:
            future.cancel()
        pool.shutdown(wait=False, cancel_futures=True)

    for future in pending:
        platform = futures[future]
        reports.append({
            "platform": platform,
            "status": "failed",
            "events_discovered": 0,
            "events_enriched": 0,
            "failed_extractions": 0,
            "error_message": "Timed out",
            "duration_ms": 0,
            "last_successful_sync": None,
            "message": "Failed: Timed out",
        })
    return events, reports


def _refresh_snapshot_in_background() -> None:
    global _refreshing
    try:
        _get_snapshot(force=True)
    except Exception as exc:
        print(f"[discovery] Background refresh failed: {exc}")
    finally:
        with _refresh_state_lock:
            _refreshing = False


def _get_fast_snapshot(force_refresh: bool = False) -> dict:
    """Return cached data immediately and refresh it outside the request thread."""
    global _refreshing, _last_refresh_attempt
    now = time.monotonic()
    cache_is_fresh = _cache is not None and now - _cache_created < CACHE_TTL_SECONDS
    should_refresh = force_refresh or (not cache_is_fresh and now - _last_refresh_attempt >= 30)
    if should_refresh:
        with _refresh_state_lock:
            if not _refreshing and (force_refresh or now - _last_refresh_attempt >= 30):
                _refreshing = True
                _last_refresh_attempt = now
                threading.Thread(target=_refresh_snapshot_in_background, daemon=True).start()
    if _cache is not None:
        result = dict(_cache)
        result["loading"] = _refreshing
        result["stale"] = not cache_is_fresh
        return result
    return {
        "status": "success",
        "count": 0,
        "data": [],
        "platform_counts": {key: 0 for key in SOURCE_NAMES},
        "generated_at": None,
        "sources": [],
        "loading": True,
        "stale": False,
    }


def _get_snapshot(force: bool = False) -> dict:
    global _cache, _cache_created
    if not force and _cache is not None and time.monotonic() - _cache_created < CACHE_TTL_SECONDS:
        return _cache
    with _cache_lock:
        if not force and _cache is not None and time.monotonic() - _cache_created < CACHE_TTL_SECONDS:
            return _cache
        generated_at = _now()
        events, reports = _scrape_all(generated_at)
        counts = {key: 0 for key in SOURCE_NAMES}
        for event in events:
            counts[event["platform"]] = counts.get(event["platform"], 0) + 1
        _cache = {
            "status": "success",
            "count": len(events),
            "data": events,
            "platform_counts": counts,
            "generated_at": generated_at,
            "sources": reports,
        }
        _cache_created = time.monotonic()
        return _cache



def _iter_platform(platform: str):
    if platform == "unstop":
        yield from (
            _engine_event(platform, fields)
            for fields in engine_adapter.iter_unstop_events()
        )
        return
    for event in _fetch_platform(platform):
        yield event


def _stream_discovery_events():
    """Emit each discovered event immediately while all source workers continue."""
    global _cache, _cache_created
    updates = queue.Queue()
    generated_at = _now()
    workers = len(SOURCE_NAMES)
    merged = {event.get("id"): event for event in ((_cache or {}).get("data") or []) if event.get("id")}
    reports = []

    def run_source(platform):
        try:
            count = 0
            poster_count = 0
            for event in _iter_platform(platform):
                if not _is_current(event):
                    continue
                updates.put(("event", platform, event))
                count += 1
                poster_count += bool(event.get("poster_url"))
            print(f"[posters] {platform}: {poster_count}/{count} events have poster URLs", flush=True)
            updates.put(("source_done", platform, {"count": count, "poster_count": poster_count, "status": "success" if count else "empty"}))
        except Exception as exc:
            updates.put(("source_done", platform, {"count": 0, "status": "failed", "error": str(exc)}))

    pool = ThreadPoolExecutor(max_workers=workers)
    for platform in SOURCE_NAMES:
        pool.submit(run_source, platform)

    finished = 0
    try:
        while finished < workers:
            try:
                kind, platform, payload = updates.get(timeout=15)
            except queue.Empty:
                yield f"event: heartbeat\ndata: {{}}\n\n"
                continue
            if kind == "event":
                event = payload
                event_id = event.get("id")
                if event_id:
                    merged[event_id] = {**merged.get(event_id, {}), **event}
                events = list(merged.values())
                counts = {key: sum(1 for item in events if item.get("platform") == key) for key in SOURCE_NAMES}
                _cache = {
                    "status": "success", "count": len(events), "data": events,
                    "platform_counts": counts, "generated_at": generated_at,
                    "sources": list(reports), "loading": True, "stale": False,
                }
                yield "event: hackathon\ndata: " + json.dumps(event, ensure_ascii=False) + "\n\n"
            else:
                reports.append({"platform": platform, **payload})
                finished += 1
                yield "event: source_done\ndata: " + json.dumps({"platform": platform, **payload}) + "\n\n"
        events = list(merged.values())
        counts = {key: sum(1 for item in events if item.get("platform") == key) for key in SOURCE_NAMES}
        _cache = {
            "status": "success", "count": len(events), "data": events,
            "platform_counts": counts, "generated_at": generated_at,
            "sources": reports, "loading": False, "stale": False,
        }
        _cache_created = time.monotonic()
        yield "event: complete\ndata: " + json.dumps({"count": len(events), "generated_at": generated_at}) + "\n\n"
    finally:
        pool.shutdown(wait=False, cancel_futures=True)


@app.get("/api/v1/hackathons/stream")
def stream_hackathons():
    return StreamingResponse(_stream_discovery_events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/health")
def health():
    return {"status": "healthy", "service": "python-hackathon-scraper"}


@app.get("/api/v1/hackathons")
def list_hackathons(
    platform: str | None = Query(default=None),
    mode: str | None = Query(default=None),
    refresh: bool = Query(default=False),
):
    if platform:
        unknown = [value.strip().lower() for value in platform.split(",") if value.strip().lower() not in VALID_PLATFORMS]
        if unknown:
            raise HTTPException(status_code=422, detail="Unsupported hackathon platform filter.")
    if mode and mode.lower() not in {"online", "offline", "hybrid"}:
        raise HTTPException(status_code=422, detail="Unsupported hackathon mode filter.")
    snapshot = _get_fast_snapshot(force_refresh=refresh)
    selected_platforms = {value.strip().lower() for value in platform.split(",")} if platform else None
    selected_mode = mode.lower() if mode else None
    data = [
        event for event in snapshot["data"]
        if (selected_platforms is None or event["platform"] in selected_platforms)
        and (selected_mode is None or event["mode"] == selected_mode)
    ]
    result = dict(snapshot)
    result["count"] = len(data)
    result["data"] = data
    return result


@app.get("/api/v1/hackathons/{event_id}")
def get_hackathon(event_id: str):
    for event in _get_snapshot()["data"]:
        if event["id"] == event_id:
            return {"status": "success", "data": event}
    raise HTTPException(status_code=404, detail="Event not found.")


@app.get("/api/v1/sources")
def get_sources():
    return {"status": "success", "data": _get_snapshot()["sources"]}


@app.get("/api/v1/stats")
def get_stats():
    snapshot = _get_snapshot()
    return {
        "status": "success",
        "count": snapshot["count"],
        "platform_counts": snapshot["platform_counts"],
        "sources": snapshot["sources"],
        "generated_at": snapshot["generated_at"],
    }
