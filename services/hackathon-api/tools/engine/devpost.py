
import json
import math
import time
import requests

from bs4 import BeautifulSoup
from datetime import datetime, timezone
from urllib.parse import urljoin


BASE_URL = "https://devpost.com/api/hackathons"
OUTPUT_FILE = "devpost.json"

# Start with 3 pages for testing.
# Set to None when ready to fetch all pages.
MAX_PAGES = 3

REQUESTED_PER_PAGE = 48
REQUEST_DELAY = 0.5
MAX_RETRIES = 3

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) "
        "AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json",
}


def create_session():
    session = requests.Session()
    session.headers.update(HEADERS)
    return session


def fetch_page(session, page):
    params = {
        "page": page,
        "per_page": REQUESTED_PER_PAGE,
    }

    for attempt in range(MAX_RETRIES):
        try:
            response = session.get(
                BASE_URL,
                params=params,
                timeout=30,
            )

            if response.status_code == 429 or response.status_code >= 500:
                if attempt < MAX_RETRIES - 1:
                    wait = 2 ** attempt
                    print(f"Retrying page {page} in {wait}s...")
                    time.sleep(wait)
                    continue

            response.raise_for_status()
            return response.json()

        except requests.RequestException as error:
            if attempt == MAX_RETRIES - 1:
                raise RuntimeError(
                    f"Failed to fetch page {page}: {error}"
                ) from error

            time.sleep(2 ** attempt)

    return None


def clean_html(value):
    if not value:
        return None

    return BeautifulSoup(
        str(value),
        "html.parser"
    ).get_text(" ", strip=True)


def normalize_event(event):
    displayed_location = event.get("displayed_location") or {}

    if not isinstance(displayed_location, dict):
        displayed_location = {}

    location_text = displayed_location.get("location")

    is_online = (
        str(location_text).strip().lower() == "online"
        or displayed_location.get("icon") == "globe"
    )

    thumbnail = event.get("thumbnail_url")

    if thumbnail and thumbnail.startswith("//"):
        thumbnail = "https:" + thumbnail

    themes = [
        theme.get("name")
        for theme in event.get("themes", [])
        if isinstance(theme, dict) and theme.get("name")
    ]

    return {
        "platform": "Devpost",
        "platform_id": str(event.get("id")),
        "title": event.get("title"),
        "url": event.get("url"),

        "organization": event.get("organization_name"),

        "location": {
            "city": None,
            "country": None,
            "address": None if is_online else location_text,
            "display": location_text,
            "is_online": is_online,
        },

        "dates": {
            "submission_period": event.get("submission_period_dates"),
            "time_left": event.get("time_left_to_submission"),
        },

        "registration": {
            "open_state": event.get("open_state"),
            "invite_only": event.get("invite_only"),
            "winners_announced": event.get("winners_announced"),
        },

        "submission": {
            "start_url": event.get("start_a_submission_url"),
            "gallery_url": event.get("submission_gallery_url"),
        },

        "prizes": {
            "amount": clean_html(event.get("prize_amount")),
            "cash_count": (event.get("prizes_counts") or {}).get("cash"),
            "other_count": (event.get("prizes_counts") or {}).get("other"),
        },

        "themes": themes,

        "images": {
            "thumbnail": thumbnail,
        },

        "statistics": {
            "registrations_count": event.get("registrations_count"),
        },

        "metadata": {
            "featured": event.get("featured"),
            "managed_by_devpost": event.get("managed_by_devpost_badge"),
            "analytics_identifier": event.get("analytics_identifier"),
        },
    }


def fetch_all_hackathons():
    session = create_session()

    all_events = {}
    total_count = 0
    per_page = 0

    first_page = fetch_page(session, 1)

    if not isinstance(first_page, dict):
        raise ValueError("Unexpected API response format")

    meta = first_page.get("meta") or {}

    total_count = meta.get("total_count", 0)
    per_page = meta.get("per_page", 0)

    if not per_page:
        raise ValueError("API did not return a valid per_page value")

    total_pages = math.ceil(total_count / per_page)

    pages_to_fetch = (
        min(total_pages, MAX_PAGES)
        if MAX_PAGES is not None
        else total_pages
    )

    print("Total Events:", total_count)
    print("Records Per Page:", per_page)
    print("Total Pages:", total_pages)
    print("Pages To Fetch:", pages_to_fetch)
    print("-" * 45)

    def process_page(data, page_number):
        records = data.get("hackathons", [])

        for event in records:
            event_id = event.get("id")

            if event_id is None:
                continue

            all_events[str(event_id)] = normalize_event(event)

        print(
            f"Page {page_number}/{pages_to_fetch} | "
            f"Fetched: {len(records)} | "
            f"Unique: {len(all_events)}"
        )

    process_page(first_page, 1)

    for page in range(2, pages_to_fetch + 1):
        time.sleep(REQUEST_DELAY)

        data = fetch_page(session, page)

        if not isinstance(data, dict):
            print(f"Skipping page {page}: invalid response")
            continue

        process_page(data, page)

    session.close()

    return list(all_events.values()), {
        "total_available": total_count,
        "pages_requested": pages_to_fetch,
        "unique_events": len(all_events),
    }


def save_results(events, stats):
    output = {
        "source": "Devpost",
        "scraped_at": datetime.now(timezone.utc).isoformat(),
        "statistics": stats,
        "events": events,
    }

    with open(OUTPUT_FILE, "w", encoding="utf-8") as file:
        json.dump(
            output,
            file,
            indent=4,
            ensure_ascii=False,
        )

    print("\nSaved:", OUTPUT_FILE)


def main():
    print("Starting Devpost scraper...\n")

    events, stats = fetch_all_hackathons()

    save_results(events, stats)

    print("\nScraping Summary")
    print("-" * 45)
    print("Total Available:", stats["total_available"])
    print("Pages Requested:", stats["pages_requested"])
    print("Unique Events:", stats["unique_events"])

    if events:
        print("\nSample Event:")
        print(json.dumps(events[0], indent=4, ensure_ascii=False))


if __name__ == "__main__":
    main()
