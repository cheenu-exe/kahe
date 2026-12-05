
import json
import re
import time
import hashlib
from urllib.parse import urljoin

import requests


API_URL = "https://unstop.com/api/public/opportunity/search-result"
BASE_URL = "https://unstop.com/"
TIMEOUT = 25
PAGE_SIZE = 20
MAX_PAGES = 100
REQUEST_DELAY = 1

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
    ),
    "Accept": "application/json, text/html, */*",
    "Referer": BASE_URL,
}

FIELD_ALIASES = {
    "event_name": [
        "title",
        "name",
        "opportunity_title",
        "event_name",
        "hackathon_name",
    ],
    "location": [
        "location",
        "locations",
        "venue",
        "city",
        "displayed_location",
    ],
    "mode": [
        "mode",
        "event_mode",
        "participation_mode",
        "event_type",
    ],
    "event_start_date": [
        "event_start_date",
        "start_date",
        "startDate",
        "event_start",
        "start_time",
    ],
    "event_end_date": [
        "event_end_date",
        "end_date",
        "endDate",
        "event_end",
        "end_time",
    ],
    "registration_start": [
        "registration_start",
        "registration_start_date",
        "registrationStartDate",
        "registration_start_at",
        "reg_start_date",
        "reg_start",
        "registration_open_date",
        "application_start_date",
    ],
    "registration_end": [
        "registration_end",
        "registration_end_date",
        "registrationEndDate",
        "registration_end_at",
        "reg_end_date",
        "reg_end",
        "registration_deadline",
        "last_date_to_register",
        "application_end_date",
    ],
    "organizer": [
        "organizer_name",
        "organisation_name",
        "organization_name",
        "organizer",
        "organisation",
        "organization",
        "host_name",
        "host",
    ],
    "team_size": [
        "team_size",
        "teamSize",
        "min_team_size",
        "max_team_size",
        "minimum_team_size",
        "maximum_team_size",
        "participation_limit",
        "team_limit",
    ],
    "eligibility": [
        "eligibility",
        "eligibility_criteria",
        "eligible_for",
        "who_can_apply",
        "participant_eligibility",
        "qualification",
    ],
    "prize_pool": [
        "prize_pool",
        "total_prize",
        "prize_amount",
        "total_prize_amount",
        "prizes",
        "rewards",
        "prize",
    ],
    "event_url": [
        "public_url",
        "event_url",
        "opportunity_url",
        "seo_url",
        "url",
    ],
}


def clean(value):
    if value is None:
        return None

    if isinstance(value, str):
        value = re.sub(r"<[^>]*>", " ", value)
        value = re.sub(r"\s+", " ", value).strip()
        return value or None

    if isinstance(value, (int, float)):
        return str(value)

    if isinstance(value, list):
        values = [clean(item) for item in value]
        values = [item for item in values if item]
        return ", ".join(values) if values else None

    if isinstance(value, dict):
        for key in (
            "name",
            "title",
            "value",
            "label",
            "amount",
            "display_name",
            "text",
        ):
            if value.get(key) not in (None, "", [], {}):
                return clean(value[key])

        return json.dumps(value, ensure_ascii=False)

    return str(value)


def find_event_list(data):
    preferred_keys = [
        "opportunities",
        "hackathons",
        "results",
        "items",
        "content",
        "data",
    ]

    if isinstance(data, dict):
        for key in preferred_keys:
            value = data.get(key)

            if isinstance(value, list) and value:
                if any(isinstance(item, dict) for item in value):
                    return value

            if isinstance(value, (dict, list)):
                result = find_event_list(value)

                if result:
                    return result

    elif isinstance(data, list):
        if data and all(isinstance(item, dict) for item in data):
            return data

        for item in data:
            result = find_event_list(item)

            if result:
                return result

    return []


def find_field(data, aliases):
    """
    Search nested dictionaries for a matching field.
    Alias order determines priority.
    """

    if not isinstance(data, (dict, list)):
        return None

    if isinstance(data, dict):
        for alias in aliases:
            if alias in data:
                value = data[alias]

                if value not in (None, "", [], {}):
                    return value

        for value in data.values():
            result = find_field(value, aliases)

            if result not in (None, "", [], {}):
                return result

    elif isinstance(data, list):
        for item in data:
            result = find_field(item, aliases)

            if result not in (None, "", [], {}):
                return result

    return None


def extract_event_url(value):
    value = clean(value)

    if not value:
        return None

    return urljoin(BASE_URL, value)


def make_event_id(source_id, title, event_url):
    identity = source_id or event_url or title

    return hashlib.sha256(
        str(identity).lower().encode("utf-8")
    ).hexdigest()[:16]


def extract_fields(item):
    extracted = {}

    for field, aliases in FIELD_ALIASES.items():
        extracted[field] = clean(
            find_field(item, aliases)
        )

    extracted["event_url"] = extract_event_url(
        extracted["event_url"]
    )

    return extracted


def validate_event(event):
    required_fields = list(FIELD_ALIASES.keys())

    missing = [
        field
        for field in required_fields
        if event.get(field) in (None, "", [], {})
    ]

    available = len(required_fields) - len(missing)

    return {
        "is_valid": bool(event.get("event_name")),
        "is_publish_ready": len(missing) == 0,
        "available_fields": available,
        "total_fields": len(required_fields),
        "coverage_percentage": round(
            available / len(required_fields) * 100,
            2,
        ),
        "missing_fields": missing,
    }


def normalize_event(item):
    fields = extract_fields(item)

    if not fields["event_name"]:
        return None

    source_id = (
        item.get("id")
        or item.get("opportunity_id")
    )

    event = {
        "id": make_event_id(
            source_id,
            fields["event_name"],
            fields["event_url"],
        ),
        "source": "Unstop",
        "source_id": str(source_id) if source_id else None,
        **fields,
        "raw_data": item,
    }

    event["validation"] = validate_event(event)

    return event


def scrape(session=None, max_pages=MAX_PAGES):
    client = session or requests.Session()
    client.headers.update(HEADERS)

    events = []
    seen = set()

    for page in range(1, max_pages + 1):
        params = {
            "opportunity": "hackathons",
            "per_page": PAGE_SIZE,
            "oppstatus": "open",
            "page": page,
        }

        print(f"[Unstop] Fetching page {page}")

        try:
            response = client.get(
                API_URL,
                params=params,
                timeout=TIMEOUT,
            )

            response.raise_for_status()
            payload = response.json()

        except requests.RequestException as error:
            print(f"[Unstop] Request failed: {error}")
            break

        except ValueError as error:
            print(f"[Unstop] Invalid JSON response: {error}")
            break

        items = find_event_list(payload)

        if not items:
            print("[Unstop] No more events found.")
            break

        page_added = 0

        for item in items:
            event = normalize_event(item)

            if not event:
                continue

            unique_key = (
                event["source_id"]
                or event["event_url"]
                or event["event_name"].lower()
            )

            if unique_key in seen:
                continue

            seen.add(unique_key)
            events.append(event)
            page_added += 1

        print(
            f"[Unstop] Page {page}: "
            f"{page_added} new events"
        )

        if len(items) < PAGE_SIZE or page_added == 0:
            break

        time.sleep(REQUEST_DELAY)

    return events


def print_report(events):
    fields = list(FIELD_ALIASES.keys())

    print("\n" + "=" * 65)
    print("UNSTOP EXTRACTION REPORT")
    print("=" * 65)

    print(f"Total events: {len(events)}")

    publish_ready = sum(
        1 for event in events
        if event["validation"]["is_publish_ready"]
    )

    print(f"Publish-ready events: {publish_ready}")
    print(f"Needs enrichment: {len(events) - publish_ready}")

    print("\nFIELD COVERAGE")

    for field in fields:
        populated = sum(
            1 for event in events
            if event.get(field) not in (None, "", [], {})
        )

        print(
            f"{field:25} "
            f"{populated}/{len(events)}"
        )

    print("\nEVENT VALIDATION")

    for event in events:
        validation = event["validation"]

        print(
            f"{event['event_name'][:40]:40} "
            f"{validation['available_fields']}/11 "
            f"{'READY' if validation['is_publish_ready'] else 'INCOMPLETE'}"
        )

        if validation["missing_fields"]:
            print(
                "  Missing: "
                + ", ".join(validation["missing_fields"])
            )


def save_results(events):
    output = {
        "source": "Unstop",
        "total_events": len(events),
        "publish_ready": sum(
            1 for event in events
            if event["validation"]["is_publish_ready"]
        ),
        "events": events,
    }

    with open(
        "output/unstop.json",
        "w",
        encoding="utf-8",
    ) as file:
        json.dump(
            output,
            file,
            indent=2,
            ensure_ascii=False,
        )

    incomplete = [
        event for event in events
        if not event["validation"]["is_publish_ready"]
    ]

    with open(
        "output/unstop_incomplete.json",
        "w",
        encoding="utf-8",
    ) as file:
        json.dump(
            incomplete,
            file,
            indent=2,
            ensure_ascii=False,
        )

    print("\nSaved:")
    print("output/unstop.json")
    print("output/unstop_incomplete.json")


def main():
    events = scrape()

    print_report(events)
    save_results(events)


if __name__ == "__main__":
    import os

    os.makedirs("output", exist_ok=True)
    main()
