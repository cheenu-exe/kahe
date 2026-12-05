
import json
import requests
from bs4 import BeautifulSoup
from datetime import datetime, timezone
from pathlib import Path


BASE_URL = "https://devfolio.co"
LISTING_URL = f"{BASE_URL}/hackathons"

OUTPUT_FILE = "devfolio.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Accept": "text/html,application/xhtml+xml",
}

SESSION = requests.Session()
SESSION.headers.update(HEADERS)


def fetch_listing():
    print("[*] Fetching Devfolio listing page...")

    response = SESSION.get(LISTING_URL, timeout=30)

    print(f"[+] Status: {response.status_code}")
    response.raise_for_status()

    soup = BeautifulSoup(response.text, "html.parser")
    script = soup.find("script", id="__NEXT_DATA__")

    if not script or not script.string:
        raise RuntimeError(
            "Could not find __NEXT_DATA__. "
            "The listing page structure may have changed."
        )

    data = json.loads(script.string)

    build_id = data.get("buildId")

    print("[+] Next.js data found")
    print(f"[+] Build ID: {build_id}")

    return data, build_id


def find_hackathon_lists(data):
    """
    Search nested Next.js data for hackathon collections.
    Supports the open_hackathons structure used by
    the reference Go repository and other hackathons arrays.
    """

    found = []

    def walk(obj):
        if isinstance(obj, dict):
            for key, value in obj.items():

                if key in ("open_hackathons", "hackathons"):
                    if isinstance(value, list):
                        found.extend(
                            item for item in value
                            if isinstance(item, dict)
                            and item.get("slug")
                        )

                walk(value)

        elif isinstance(obj, list):
            for item in obj:
                walk(item)

    walk(data)

    # Remove duplicates by slug
    unique = {}

    for event in found:
        unique[event["slug"]] = event

    return list(unique.values())


def normalize_event(event):
    slug = event.get("slug")

    if not slug:
        return None

    is_online = event.get("is_online")

    return {
        "source": "Devfolio",
        "event_id": event.get("uuid"),
        "slug": slug,
        "name": event.get("name"),
        "tagline": event.get("tagline"),
        "description": event.get("desc"),

        "event_type": event.get("type"),

        "location": {
            "city": event.get("city"),
            "country": event.get("country"),
            "address": event.get("location"),
            "is_online": is_online,
        },

        "dates": {
            "starts_at": event.get("starts_at"),
            "ends_at": event.get("ends_at"),
            "timezone": event.get("timezone"),
        },

        "registration": {
            "starts_at": event.get("settings", {}).get(
                "reg_starts_at"
            ),
            "ends_at": event.get("settings", {}).get(
                "reg_ends_at"
            ),
            "external_url": event.get("settings", {}).get(
                "external_apply_url"
            ),
            "apply_mode": event.get("apply_mode"),
        },

        "images": {
            "cover": event.get("cover_img"),
            "logo": event.get("settings", {}).get("logo"),
            "favicon": event.get("favicon"),
        },

        "themes": [
            item.get("theme", {}).get("name")
            for item in event.get("themes", [])
            if isinstance(item, dict)
        ],

        "tracks": event.get("tracks", []),

        "url": f"https://{slug}.devfolio.co",

        "prizes": [],
    }


def fetch_event_details(slug, build_id):
    """
    Fetch an individual event's Next.js prize/details data.

    Uses the endpoint pattern discovered from the
    Hack For Tomorrow 2026 event page.
    """

    if not build_id:
        return None

    url = (
        f"https://{slug}.devfolio.co"
        f"/_next/data/{build_id}"
        f"/hackathon3/{slug}.devfolio.co/prizes.json"
    )

    try:
        response = SESSION.get(url, timeout=20)

        if response.status_code != 200:
            print(
                f"[!] Details unavailable for {slug}: "
                f"HTTP {response.status_code}"
            )
            return None

        return response.json()

    except requests.RequestException as error:
        print(f"[!] Detail request failed for {slug}: {error}")
        return None

    except ValueError:
        print(f"[!] Invalid JSON for {slug}")
        return None



def enrich_event(event, build_id):
    slug = event["slug"]

    details = fetch_event_details(slug, build_id)

    if not details:
        return event

    page_props = details.get("pageProps", {})

    queries = (
        page_props
        .get("dehydratedState", {})
        .get("queries", [])
    )

    for query in queries:

        query_key = query.get("queryKey", [])

        if not query_key or query_key[0] != "hackathonMicrositeHeader":
            continue

        datasets = query.get("state", {}).get("data", [])

        for dataset in datasets:

            if not isinstance(dataset, dict):
                continue

            hackathons = dataset.get("hackathons", [])

            for detailed in hackathons:

                if detailed.get("slug") != slug:
                    continue

                settings = detailed.get("settings", {})

                event.update({
    "event_id": detailed.get("uuid"),
    "name": detailed.get("name"),
    "tagline": detailed.get("tagline"),
    "description": detailed.get("desc"),
    "event_type": detailed.get("type"),

    "location": {
        "city": detailed.get("city"),
        "country": detailed.get("country"),
        "address": detailed.get("location"),
        "is_online": detailed.get("is_online")
    },

    "dates": {
        "starts_at": detailed.get("starts_at"),
        "ends_at": detailed.get("ends_at"),
        "timezone": detailed.get("timezone")
    },

    "registration": {
        "starts_at": settings.get("reg_starts_at"),
        "ends_at": settings.get("reg_ends_at"),
        "external_url": settings.get("external_apply_url"),
        "apply_mode": detailed.get("apply_mode")
    },

    "images": {
        "cover": detailed.get("cover_img"),
        "logo": settings.get("logo"),
        "favicon": detailed.get("favicon")
    },

    "themes": [
        item.get("theme", {}).get("name")
        for item in detailed.get("themes", [])
        if isinstance(item, dict)
    ],

    "tracks": detailed.get("tracks", []),
    "prizes": page_props.get("prizeDetails", []),

    "prize_pool": {
        "amount": page_props.get("aggregatePrizeValue"),
        "currency": page_props.get("aggregatePrizeCurrency")
    }
})

    return event


    return event

def save_results(events):
    output = {
        "source": "Devfolio",
        "total_events": len(events),
        "scraped_at": datetime.now(timezone.utc).isoformat(),
        "events": events,
    }

    Path(OUTPUT_FILE).write_text(
        json.dumps(output, indent=4, ensure_ascii=False),
        encoding="utf-8",
    )

    print(f"\n[+] Saved {len(events)} events to {OUTPUT_FILE}")


def main():
    try:
        data, build_id = fetch_listing()

        raw_events = find_hackathon_lists(data)

        print(f"[+] Events discovered: {len(raw_events)}")

        if not raw_events:
            print(
                "[!] No hackathon collection found. "
                "Inspect the listing page's __NEXT_DATA__ structure."
            )
            return

        events = []

        for index, raw in enumerate(raw_events, start=1):
            event = normalize_event(raw)

            if not event:
                continue

            events.append(event)

            print(
                f"[{index}/{len(raw_events)}] "
                f"{event['name']} | {event['slug']}"
            )

        # Save listing results first.
        save_results(events)

        # Optional: enable this after validating the listing scraper.
        ENRICH_DETAILS = True

        if ENRICH_DETAILS:
            print("\n[*] Enriching individual event details...")

            enriched = []

            for event in events:
                enriched.append(
                    enrich_event(event, build_id)
                )

            events = enriched
            save_results(events)

    except requests.RequestException as error:
        print(f"[ERROR] Network error: {error}")

    except (ValueError, KeyError, TypeError) as error:
        print(f"[ERROR] Parsing error: {error}")


if __name__ == "__main__":
    main()
