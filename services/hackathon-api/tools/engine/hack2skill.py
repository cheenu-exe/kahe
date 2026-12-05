
import requests
import json
import time

from datetime import datetime, timezone
from pathlib import Path


API_URL = "https://hack2skill.com/api/v1/innovator/public/event/list"

OUTPUT_FILE = Path("hack2skill.json")

REQUEST_DELAY = 0.5


def create_session():
    session = requests.Session()

    session.headers.update({
        "User-Agent": "Mozilla/5.0",
        "Accept": "application/json",
        "Referer": "https://hack2skill.com/"
    })

    return session


def fetch_events(session):
    params = {
        "page": 1,
        "records": 100
    }

    response = session.get(
        API_URL,
        params=params,
        timeout=30
    )

    response.raise_for_status()

    result = response.json()

    if not result.get("success"):
        raise RuntimeError(
            f"Hack2Skill API returned failure: {result.get('message')}"
        )

    data = result.get("data", {})

    flagship = data.get("flagshipEvents", [])
    community = data.get("communityEvents", [])

    print(f"Flagship events: {len(flagship)}")
    print(f"Community events: {len(community)}")

    return [
        (event, "FLAGSHIP") for event in flagship
    ] + [
        (event, "COMMUNITY") for event in community
    ]


def calculate_registration_status(start, end):
    now = datetime.now(timezone.utc)

    def parse_date(value):
        if not value:
            return None

        return datetime.fromisoformat(
            value.replace("Z", "+00:00")
        )

    start_date = parse_date(start)
    end_date = parse_date(end)

    if not start_date or not end_date:
        return "UNKNOWN"

    if now < start_date:
        return "UPCOMING"

    if now > end_date:
        return "CLOSED"

    return "OPEN"


def get_tag_value(tags, key):
    return tags.get(key, {}).get("value")


def normalize_event(event, collection):
    tags = event.get("tags", {})

    registration_start = event.get("registrationStart")
    registration_end = event.get("registrationEnd")

    return {
        "platform": "Hack2Skill",

        "platform_id": event.get("_id"),

        "title": event.get("title"),

        "url": (
            f"https://hack2skill.com/hack/{event.get('eventUrl')}"
            if event.get("eventUrl")
            else None
        ),

        "external_url": event.get("customEventUrl") or None,

        "category": collection,

        "location": {
            "mode": get_tag_value(tags, "mode"),
            "city": None,
            "country": None,
            "address": None
        },

        "registration": {
            "start": registration_start,
            "end": registration_end,
            "status": calculate_registration_status(
                registration_start,
                registration_end
            ),
            "ticket_type": get_tag_value(tags, "ticket")
        },

        "team_size": {
            "min": tags.get("teamSize", {}).get("min"),
            "max": tags.get("teamSize", {}).get("max")
        },

        "eligibility": {
            "age_min": tags.get("age", {}).get("min"),
            "age_max": tags.get("age", {}).get("max"),
            "age_hidden": tags.get("age", {}).get("isHidden")
        },

        "statistics": {
            "registrations": tags.get("registrations", {}).get("value"),
            "registrations_hidden": tags.get("registrations", {}).get("isHidden"),
            "impressions": tags.get("impressions", {}).get("value"),
            "impressions_hidden": tags.get("impressions", {}).get("isHidden")
        },

        "themes": get_tag_value(tags, "technology") or [],

        "thumbnail": event.get("thumbnail"),

        "approval_status": event.get("status"),

        "metadata": {
            "event_url_slug": event.get("eventUrl"),
            "flag": event.get("flag"),
            "finale": get_tag_value(tags, "finale"),
            "source_collection": collection
        }
    }


def scrape():
    session = create_session()

    raw_events = fetch_events(session)

    normalized_events = []
    seen_ids = set()

    for event, collection in raw_events:

        event_id = event.get("_id")

        if not event_id or event_id in seen_ids:
            continue

        seen_ids.add(event_id)

        normalized = normalize_event(
            event,
            collection
        )

        normalized_events.append(normalized)

        time.sleep(REQUEST_DELAY)

    return normalized_events


def save_results(events):
    output = {
        "platform": "Hack2Skill",
        "total_events": len(events),
        "scraped_at": datetime.now(
            timezone.utc
        ).isoformat(),
        "events": events
    }

    with OUTPUT_FILE.open("w", encoding="utf-8") as file:
        json.dump(
            output,
            file,
            indent=4,
            ensure_ascii=False
        )

    print(f"\nSaved: {OUTPUT_FILE.resolve()}")


def main():
    print("=" * 55)
    print("HACK2SKILL SCRAPER")
    print("=" * 55)

    try:
        events = scrape()

        save_results(events)

        print("\nSCRAPING SUMMARY")
        print("-" * 35)
        print(f"Total events: {len(events)}")

        open_events = sum(
            event["registration"]["status"] == "OPEN"
            for event in events
        )

        upcoming_events = sum(
            event["registration"]["status"] == "UPCOMING"
            for event in events
        )

        closed_events = sum(
            event["registration"]["status"] == "CLOSED"
            for event in events
        )

        print(f"Open: {open_events}")
        print(f"Upcoming: {upcoming_events}")
        print(f"Closed: {closed_events}")

        if events:
            print("\nSAMPLE EVENT:")
            print(json.dumps(events[0], indent=4))

    except requests.RequestException as error:
        print(f"Network error: {error}")

    except (ValueError, KeyError, RuntimeError) as error:
        print(f"Scraper error: {error}")


if __name__ == "__main__":
    main()
