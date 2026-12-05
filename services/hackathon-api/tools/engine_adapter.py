"""Fetch events with the scrapers in engine/ and map them to the portal's event fields.

The engine files are kept as supplied; field fixes happen here, mostly from raw_data.
"""
import html
import re
import time
from datetime import datetime
from urllib.parse import urlsplit, urljoin

from engine import devfolio, devnovate, devpost, hack2skill, mlh, unstop

UNSTOP_MAX_PAGES = 10
_CURRENCY = {"INR": "₹", "USD": "$"}


def _text(value):
    if value is None:
        return None
    return re.sub(r"\s+", " ", str(value)).strip() or None


def _plain(value):
    """HTML or Markdown to readable plain text, keeping line breaks."""
    if not value:
        return None
    text = re.sub(r"(?i)<br\s*/?>|</(p|div|li|h[1-6])>", "\n", str(value))
    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    text = re.sub(r"(?m)^\s*(#{1,6}|>)\s*", "", text).replace("**", "")
    text = re.sub(r"[^\S\n]+", " ", text)
    text = re.sub(r"(?m)^ | $", "", text)
    return re.sub(r"\n\s*\n+", "\n\n", text).strip() or None


def _mode(value):
    text = str(value or "").lower().replace("_", " ")
    if "hybrid" in text:
        return "hybrid"
    if any(term in text for term in ("online", "virtual")):
        return "online"
    if any(term in text for term in ("offline", "in person", "physical")):
        return "offline"
    return None


def _join(*parts):
    return ", ".join(dict.fromkeys(p for p in map(_text, parts) if p)) or None


def _team(minimum, maximum):
    low, high = minimum or maximum, maximum or minimum
    if not low:
        return None
    return str(low) if low == high else f"{low}–{high}"


def _money(amount, currency):
    if not amount:
        return None
    if currency == "INR":  # Indian digit grouping: 12,00,000
        whole = str(int(amount))
        head, tail = whole[:-3], whole[-3:]
        head = re.sub(r"(?<=\d)(?=(\d\d)+$)", ",", head)
        return f"₹{head},{tail}" if head else f"₹{tail}"
    symbol = _CURRENCY.get(currency, f"{currency} " if currency else "")
    return f"{symbol}{round(amount):,}"


def _poster_url(*values, base=None):
    """Read explicit event media fields, including nested variants and relative URLs."""
    def walk(value, depth=0):
        if depth > 5:
            return None
        if isinstance(value, dict):
            for key in ("original", "full", "large", "desktop", "1200x630", "1000x500", "800x400", "600x300", "url", "src", "secure_url", "path", "imageUrl", "image_url", "image", "urls", "sizes", "variants", "data", "300x200"):
                if key in value:
                    result = walk(value[key], depth+1)
                    if result:
                        return result
            # Numeric dimension keys are commonly used for CDN image variants.
            keys = sorted((key for key in value if re.fullmatch(r"\d+x\d+", str(key))), key=lambda key: int(key.split("x")[0])*int(key.split("x")[1]), reverse=True)
            for key in keys:
                result = walk(value[key], depth+1)
                if result:
                    return result
            return None
        if isinstance(value, list):
            for item in value[:20]:
                result = walk(item, depth+1)
                if result:
                    return result
            return None
        if not isinstance(value, str):
            return None
        value = html.unescape(value.strip())
        if not value or any(c.isspace() or ord(c)<32 for c in value):
            return None
        if value.startswith("//"):
            value = "https:" + value
        elif base and value.startswith(("/", "./", "../")):
            value = urljoin(base, value)
        try:
            parsed = urlsplit(value)
            if parsed.scheme == "https" and parsed.hostname and not parsed.username and not parsed.password:
                return value
        except ValueError:
            pass
        return None
    for value in values:
        result=walk(value)
        if result:
            return result
    return None


def _event_poster(raw, base=None):
    keys = ("poster_url","posterUrl","poster","banner_url","bannerUrl","banner","bannerImage","banner_image","banner_image_url","cover_img","coverImage","cover_image","coverImageUrl","cover_image_url","cover","eventImage","event_image","eventBanner","event_banner","image_url","imageUrl","image","thumbnail_url","thumbnailUrl","thumbnail","featuredImage","featured_image")
    values=[raw.get(key) for key in keys]
    for group in ("images","media","assets"):
        item=raw.get(group)
        if isinstance(item,dict):
            values.extend(item.get(key) for key in keys)
    return _poster_url(*values,base=base)


def map_unstop(event):
    raw = event.get("raw_data") or {}
    rules = raw.get("regnRequirements") or {}
    address = raw.get("address_with_country_logo") or {}
    cash = {}
    for prize in raw.get("prizes") or []:
        if prize.get("cash"):
            currency = prize.get("currencyCode") or ("INR" if prize.get("currency") == "fa-rupee" else None)
            cash[currency] = cash.get(currency, 0) + prize["cash"]
    return {
        "poster_url": _event_poster(raw, base="https://unstop.com/"),
        "external_id": event.get("source_id"),
        "title": event.get("event_name"),
        "event_url": event.get("event_url"),
        "mode": _mode(raw.get("region")),
        "location": _join(address.get("city"), address.get("state")),
        "event_start_date": raw.get("start_date"),
        "event_end_date": raw.get("end_date"),
        "registration_start": rules.get("start_regn_dt"),
        "registration_end": rules.get("end_regn_dt"),
        "organizer": _text((raw.get("organisation") or {}).get("name")),
        "team_size": _team(rules.get("min_team_size"), rules.get("max_team_size")),
        "eligibility": _join(*(f.get("name") for f in raw.get("filters") or [] if f.get("type") == "eligible")),
        "prize": " + ".join(_money(amount, currency) for currency, amount in cash.items()) or None,
        "description": _plain(raw.get("details")),
    }


def map_devfolio(event):
    place = event.get("location") or {}
    dates = event.get("dates") or {}
    registration = event.get("registration") or {}
    pool = event.get("prize_pool") or {}
    online = place.get("is_online")
    return {
        "poster_url": _poster_url((event.get("images") or {}).get("cover"), base=event.get("url")),
        "external_id": event.get("event_id"),
        "title": event.get("name"),
        "event_url": event.get("url"),
        "registration_url": registration.get("external_url"),
        "mode": None if online is None else "online" if online else "offline",
        "location": place.get("address") or _join(place.get("city"), place.get("country")),
        "event_start_date": dates.get("starts_at"),
        "event_end_date": dates.get("ends_at"),
        "registration_start": registration.get("starts_at"),
        "registration_end": registration.get("ends_at"),
        "prize": _money(pool.get("amount"), pool.get("currency")),
        "description": _plain(event.get("description") or event.get("tagline")),
        "tags": [t for t in event.get("themes") or [] if t and t != "No Restrictions"],
    }


def _devpost_period(value):
    """'Oct 30 - Dec 04, 2026', 'Dec 01 - 15, 2026' or 'Dec 01, 2026 - Jan 05, 2027'."""
    match = re.fullmatch(
        r"(\w{3}) (\d{1,2})(?:, (\d{4}))? - (?:(\w{3}) )?(\d{1,2}), (\d{4})", str(value or "").strip()
    )
    if not match:
        return None, None
    month, day, year, end_month, end_day, end_year = match.groups()
    try:
        return tuple(
            datetime.strptime(f"{m} {d} {y}", "%b %d %Y").date().isoformat()
            for m, d, y in ((month, day, year or end_year), (end_month or month, end_day, end_year))
        )
    except ValueError:
        return None, None


def map_devpost(event):
    place = event.get("location") or {}
    start, end = _devpost_period((event.get("dates") or {}).get("submission_period"))
    amount = _text((event.get("prizes") or {}).get("amount"))
    amount = re.sub(r"^(\D+?)\s+(?=\d)", r"\1", amount) if amount else None
    return {
        "poster_url": _poster_url((event.get("images") or {}).get("thumbnail"), base=event.get("url")),
        "external_id": event.get("platform_id"),
        "title": event.get("title"),
        "event_url": event.get("url"),
        "mode": "online" if place.get("is_online") else "offline" if place.get("display") else None,
        "location": place.get("display"),
        "event_start_date": start,
        "event_end_date": end,
        "organizer": _text(event.get("organization")),
        "prize": amount if amount and re.search(r"[1-9]", amount) else None,
        "tags": event.get("themes") or [],
    }


def map_hack2skill(event):
    registration = event.get("registration") or {}
    team = event.get("team_size") or {}
    return {
        "poster_url": _poster_url(event.get("thumbnail"), base=event.get("url")),
        "external_id": event.get("platform_id"),
        "title": event.get("title"),
        "event_url": event.get("url"),
        "registration_url": event.get("external_url"),
        "mode": _mode((event.get("location") or {}).get("mode")),
        "registration_start": registration.get("start"),
        "registration_end": registration.get("end"),
        "team_size": _team(team.get("min"), team.get("max")),
    }


def map_mlh(event):
    raw = event.get("raw_data") or {}
    return {
        "poster_url": _poster_url(event.get("image"), _event_poster(raw, base=event.get("event_url")), base=event.get("event_url")),
        "external_id": event.get("source_id"),
        "title": event.get("event_name"),
        "event_url": event.get("event_url"),
        "registration_url": raw.get("websiteUrl"),
        "mode": _mode(raw.get("formatLabel")),
        "location": _text(event.get("location")),
        "event_start_date": raw.get("startsAt"),
        "event_end_date": raw.get("endsAt"),
        "organizer": _text(raw.get("organizationName")),
    }


def map_devnovate(event):
    raw = event.get("raw_data") or {}
    pool = _text((event.get("prize_pool") or {}).get("display"))
    return {
        "poster_url": _event_poster(raw, base="https://devnovate.co/"),
        "external_id": event.get("source_id"),
        "title": event.get("event_name"),
        "event_url": event.get("event_url"),
        "mode": _mode(event.get("mode")),
        "location": None if str(event.get("location")).lower() == "online" else event.get("location"),
        "event_start_date": event.get("event_start_date"),
        "event_end_date": event.get("event_end_date"),
        "registration_end": event.get("registration_end"),
        "organizer": event.get("organizer"),
        "team_size": (event.get("team_size") or {}).get("display"),
        "eligibility": _plain(event.get("eligibility")),
        "prize": None if pool and pool.lower() in {"0", "tba", "tbd", "n/a", "none", "to be announced"} else pool,
        "description": _plain(event.get("description")),
        "tags": event.get("themes") or [],
    }



def iter_unstop_events():
    """Yield Unstop records page-by-page instead of waiting for all pages."""
    session = unstop.requests.Session()
    session.headers.update(unstop.HEADERS)
    seen = set()
    try:
        for page in range(1, UNSTOP_MAX_PAGES + 1):
            response = session.get(
                unstop.API_URL,
                params={"opportunity": "hackathons", "per_page": unstop.PAGE_SIZE, "oppstatus": "open", "page": page},
                timeout=unstop.TIMEOUT,
            )
            response.raise_for_status()
            items = unstop.find_event_list(response.json())
            if not items:
                break
            added = 0
            for item in items:
                normalized = unstop.normalize_event(item)
                if not normalized:
                    continue
                identity = normalized.get("source_id") or normalized.get("event_url") or normalized.get("event_name", "").lower()
                if identity in seen:
                    continue
                seen.add(identity)
                yield map_unstop(normalized)
                added += 1
            if len(items) < unstop.PAGE_SIZE or added == 0:
                break
            time.sleep(unstop.REQUEST_DELAY)
    finally:
        session.close()


def _fetch_unstop():
    return [map_unstop(e) for e in unstop.scrape(max_pages=UNSTOP_MAX_PAGES)]


def _fetch_devfolio():
    data, build_id = devfolio.fetch_listing()
    events = filter(None, map(devfolio.normalize_event, devfolio.find_hackathon_lists(data)))
    return [map_devfolio(devfolio.enrich_event(e, build_id)) for e in events]


def _fetch_devpost():
    events, _stats = devpost.fetch_all_hackathons()
    return [map_devpost(e) for e in events]


def _fetch_hack2skill():
    # Not hack2skill.scrape(): it sleeps 0.5s per event although it makes no per-event request.
    raw = hack2skill.fetch_events(hack2skill.create_session())
    return [map_hack2skill(hack2skill.normalize_event(e, collection)) for e, collection in raw]


def _fetch_mlh():
    data = mlh.MLHScraper().scrape()
    if data is None:
        raise RuntimeError("MLH page could not be fetched or parsed")
    return [map_mlh(e) for e in data["events"]]


def _fetch_devnovate():
    # Not DevnovateScraper.scrape(): it also writes JSON files to disk.
    scraper = devnovate.DevnovateScraper()
    return [
        map_devnovate(scraper.normalize_event(raw))
        for raw in scraper.fetch_events()
        if str(raw.get("eventType", "")).lower() in ("", "hackathon")
    ]


FETCHERS = {
    "unstop": _fetch_unstop,
    "devfolio": _fetch_devfolio,
    "devpost": _fetch_devpost,
    "hack2skill": _fetch_hack2skill,
    "mlh": _fetch_mlh,
    "devnovate": _fetch_devnovate,
}
