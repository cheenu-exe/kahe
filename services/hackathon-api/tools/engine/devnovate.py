
import json
import re
import time
from pathlib import Path
from datetime import datetime

import requests


API_URL = "https://devnovate.co/api/v1/events"
BASE_URL = "https://devnovate.co"

OUTPUT_DIR = Path("output")
OUTPUT_DIR.mkdir(exist_ok=True)

HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Accept": "application/json",
}

REQUIRED_CATEGORIES = {
    "event_name": ["event_name"],
    "location": ["location"],
    "mode": ["mode"],
    "event_dates": ["event_start_date", "event_end_date"],
    "event_url": ["event_url"],
    "registration_start": ["registration_start"],
    "registration_end": ["registration_end"],
    "organizer": ["organizer"],
    "team_size": ["team_size"],
    "eligibility": ["eligibility"],
    "prize_pool": ["prize_pool"],
}


class DevnovateScraper:

    def __init__(self):
        self.session = requests.Session()
        self.session.headers.update(HEADERS)

    def fetch_events(self):
        response = self.session.get(API_URL, timeout=40)
        response.raise_for_status()

        data = response.json()

        if isinstance(data, list):
            return data

        if isinstance(data, dict):
            for key in ("data", "events", "results"):
                if isinstance(data.get(key), list):
                    return data[key]

        raise ValueError("Unknown Devnovate API response structure")

    @staticmethod
    def clean(value):
        if value is None:
            return None

        value = re.sub(r"\s+", " ", str(value)).strip()

        return value or None

    @staticmethod
    def parse_date(value):
        if not value:
            return None

        value = str(value).strip()

        formats = [
            "%d-%m-%Y",
            "%Y-%m-%d",
            "%Y-%m-%dT%H:%M",
            "%Y-%m-%dT%H:%M:%S",
            "%Y-%m-%dT%H:%M:%S.%fZ",
        ]

        for fmt in formats:
            try:
                return datetime.strptime(value, fmt).isoformat()
            except ValueError:
                continue

        return None

    @staticmethod
    def normalize_mode(status, location):
        status = (status or "").strip().lower()
        location = (location or "").strip().lower()

        mapping = {
            "online": "Online",
            "offline": "Offline",
            "hybrid": "Hybrid",
        }

        if status in mapping:
            return mapping[status]

        if location == "online":
            return "Online"

        if location == "hybrid":
            return "Hybrid"

        if location == "offline":
            return "Offline"

        return None

    @staticmethod
    def normalize_team_size(value):
        if not value:
            return None

        original = str(value).strip()
        normalized = original.lower()

        if normalized in ("individual", "solo", "individuals"):
            return {
                "minimum": 1,
                "maximum": 1,
                "display": "Individual",
                "source_value": original,
            }

        numbers = re.findall(r"\d+", normalized)

        if len(numbers) >= 2:
            minimum, maximum = int(numbers[0]), int(numbers[1])
        elif len(numbers) == 1:
            minimum = maximum = int(numbers[0])
        else:
            return {
                "minimum": None,
                "maximum": None,
                "display": original,
                "source_value": original,
            }

        return {
            "minimum": minimum,
            "maximum": maximum,
            "display": (
                str(minimum)
                if minimum == maximum
                else f"{minimum}-{maximum}"
            ),
            "source_value": original,
        }

    @staticmethod
    def extract_eligibility(event):
        faq = event.get("faq") or []

        for item in faq:
            question = str(item.get("question", "")).lower()

            if any(word in question for word in (
                "who can participate",
                "eligibility",
                "eligible",
                "who is allowed",
            )):
                answer = item.get("answer")

                if answer:
                    return answer

        return None

    @staticmethod
    def extract_prizes(event):
        prizes = event.get("prizes") or []

        structured = []

        for prize in prizes:
            structured.append({
                "place": prize.get("place"),
                "amount": prize.get("amount"),
                "extras": prize.get("extras"),
            })

        pool = event.get("prizePool")

        if pool and str(pool).strip().lower() not in (
            "tba", "to be announced", "n/a", "none"
        ):
            display = str(pool).strip()
        elif structured:
            display = None
        else:
            display = None

        return {
            "display": display,
            "prizes": structured,
            "announced": display is not None or any(
                p["amount"] or p["extras"] for p in structured
            ),
        }

    def normalize_event(self, raw):
        slug = raw.get("hackathon") or raw.get("eventName")

        event_url = (
            f"{BASE_URL}/event/{slug}"
            if slug
            else None
        )

        start_date = self.parse_date(raw.get("startDate"))
        end_date = self.parse_date(raw.get("endDate"))

        registration_end = self.parse_date(
            raw.get("registrationDeadline")
        )

        mode = self.normalize_mode(
            raw.get("status"),
            raw.get("location"),
        )

        team_size = self.normalize_team_size(
            raw.get("teamSize")
        )

        eligibility = self.extract_eligibility(raw)
        prize_data = self.extract_prizes(raw)

        event = {
            "source": "Devnovate",
            "source_id": raw.get("_id"),

            "event_name": self.clean(raw.get("name")),
            "location": self.clean(raw.get("location")),
            "mode": mode,

            "event_start_date": start_date,
            "event_end_date": end_date,
            "event_url": event_url,

            "registration_start": None,
            "registration_end": registration_end,

            "organizer": self.clean(
                raw.get("organizationName")
            ),

            "team_size": team_size,
            "eligibility": self.clean(eligibility),
            "prize_pool": prize_data,

            "description": self.clean(raw.get("subtitle")),
            "themes": raw.get("theme") or [],
            "skill_level": raw.get("skillLevel"),

            "rules": raw.get("rules") or [],
            "faq": raw.get("faq") or [],
            "schedule": raw.get("schedule") or [],

            "registration_status": raw.get("registrationStatus"),
            "event_status": raw.get("openStatus"),

            "field_sources": {
                "event_name": "api.name",
                "location": "api.location",
                "mode": (
                    "api.status"
                    if raw.get("status")
                    else "api.location"
                ),
                "event_start_date": "api.startDate",
                "event_end_date": "api.endDate",
                "event_url": "api.hackathon",
                "registration_end": "api.registrationDeadline",
                "organizer": "api.organizationName",
                "team_size": "api.teamSize",
                "eligibility": "api.faq",
                "prize_pool": "api.prizePool+api.prizes",
            },

            "raw_data": raw,
        }

        return event

    @staticmethod
    def validate(event):
        missing = []

        for category, fields in REQUIRED_CATEGORIES.items():
            for field in fields:
                value = event.get(field)

                if value is None or value == "":
                    missing.append(category)
                    break

        event["missing_fields"] = missing
        event["is_complete"] = len(missing) == 0

        return event

    def scrape(self):
        print("[*] Fetching Devnovate API...")

        raw_events = self.fetch_events()

        print(f"[+] API returned {len(raw_events)} records")

        events = []

        for raw in raw_events:
            event_type = str(raw.get("eventType", "")).lower()

            if event_type and event_type != "hackathon":
                continue

            event = self.normalize_event(raw)
            event = self.validate(event)

            events.append(event)

        complete = [
            event for event in events
            if event["is_complete"]
        ]

        incomplete = [
            event for event in events
            if not event["is_complete"]
        ]

        result = {
            "source": "Devnovate",
            "api": API_URL,
            "api_records": len(raw_events),
            "total_events": len(events),
            "publish_ready": len(complete),
            "incomplete": len(incomplete),
            "events": events,
        }

        with open(
            OUTPUT_DIR / "devnovate.json",
            "w",
            encoding="utf-8",
        ) as file:
            json.dump(result, file, indent=2, ensure_ascii=False)

        with open(
            OUTPUT_DIR / "devnovate_incomplete.json",
            "w",
            encoding="utf-8",
        ) as file:
            json.dump(
                {
                    "total": len(incomplete),
                    "events": incomplete,
                },
                file,
                indent=2,
                ensure_ascii=False,
            )

        print("\n========== DEVNOVATE ==========")
        print(f"API records:   {len(raw_events)}")
        print(f"Hackathons:    {len(events)}")
        print(f"Complete:      {len(complete)}")
        print(f"Incomplete:    {len(incomplete)}")
        print("================================")

        return result


if __name__ == "__main__":
    DevnovateScraper().scrape()
