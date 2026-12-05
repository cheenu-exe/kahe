
import requests
import json
import re
import time

from bs4 import BeautifulSoup
from datetime import datetime, timezone
from urllib.parse import urljoin


class MLHScraper:

    BASE_URL = "https://www.mlh.com"
    EVENTS_URL = "https://www.mlh.com/seasons/2027/events"

    def __init__(self):
        self.session = requests.Session()

        self.session.headers.update({
            "User-Agent": (
                "Mozilla/5.0 (X11; Linux x86_64) "
                "AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
            ),
            "Accept": "text/html,application/xhtml+xml",
        })

    def fetch_page(self):

        print("[*] Fetching MLH event page...")

        try:
            response = self.session.get(
                self.EVENTS_URL,
                timeout=30
            )

            response.raise_for_status()

            print(f"[+] HTTP Status: {response.status_code}")
            print(f"[+] Response Size: {len(response.content)} bytes")

            return response.text

        except requests.RequestException as error:

            print(f"[-] Request failed: {error}")
            return None

    def extract_payload(self, html):

        print("[*] Extracting embedded JSON...")

        soup = BeautifulSoup(html, "html.parser")

        for script in soup.find_all(
            "script",
            type="application/json"
        ):

            try:
                payload = json.loads(
                    script.string or script.get_text()
                )

                if payload.get("component") == "SeasonEvents/Index":

                    print("[+] MLH event payload identified")
                    return payload

            except json.JSONDecodeError:
                continue

        print("[-] MLH event payload not found")
        return None

    @staticmethod
    def clean_text(value):

        if not isinstance(value, str):
            return value

        return re.sub(r"\s+", " ", value).strip()

    def normalize_event(self, event, status):

        if not isinstance(event, dict):
            return None

        # Preserve original fields for future schema improvements.
        raw = event.copy()

        event_url = (
            event.get("url")
            or event.get("public_url")
            or event.get("href")
        )

        registration_url = (
            event.get("registration_url")
            or event.get("register_url")
            or event.get("registration_link")
        )

        if event_url and isinstance(event_url, str):
            event_url = urljoin(self.BASE_URL, event_url)

        if registration_url and isinstance(registration_url, str):
            registration_url = urljoin(
                self.BASE_URL,
                registration_url
            )

        name = (
            event.get("name")
            or event.get("title")
            or event.get("event_name")
        )

        description = (
            event.get("description")
            or event.get("summary")
        )

        normalized = {
            "source": "MLH",
            "source_id": event.get("id"),
            "event_name": self.clean_text(name),
            "description": self.clean_text(description),
            "start_date": (
                event.get("start_date")
                or event.get("starts_at")
            ),
            "end_date": (
                event.get("end_date")
                or event.get("ends_at")
            ),
            "location": (
                event.get("location")
                or event.get("venue")
            ),
            "city": event.get("city"),
            "country": event.get("country"),
            "mode": event.get("mode"),
            "event_url": event_url,
            "registration_url": registration_url,
            "registration_status": (
                event.get("registration_status")
                or event.get("registration_state")
            ),
            "image": (
                event.get("image")
                or event.get("banner")
                or event.get("image_url")
            ),
            "event_status": status,
            "raw_data": raw
        }

        return normalized

    def scrape(self):

        html = self.fetch_page()

        if not html:
            return None

        payload = self.extract_payload(html)

        if not payload:
            return None

        props = payload.get("props", {})

        upcoming = props.get("upcomingEvents", [])
        past = props.get("pastEvents", [])

        print(f"\n[+] Upcoming events: {len(upcoming)}")
        print(f"[+] Past events: {len(past)}")

        results = []

        for event in upcoming:

            normalized = self.normalize_event(
                event,
                "upcoming"
            )

            if normalized:
                results.append(normalized)

        for event in past:

            normalized = self.normalize_event(
                event,
                "past"
            )

            if normalized:
                results.append(normalized)

        return {
            "source": "MLH",
            "season": 2027,
            "scraped_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "total_events": len(results),
            "upcoming_count": len(upcoming),
            "past_count": len(past),
            "events": results
        }

    @staticmethod
    def save(data):

        if not data:
            print("[-] No data to save")
            return

        filename = "mlh_events.json"

        with open(
            filename,
            "w",
            encoding="utf-8"
        ) as file:

            json.dump(
                data,
                file,
                indent=4,
                ensure_ascii=False
            )

        print(f"\n[+] Saved to {filename}")

    @staticmethod
    def display(data):

        if not data:
            return

        print("\n" + "=" * 65)
        print("MLH HACKATHON SCRAPER RESULTS")
        print("=" * 65)

        print("Total Events:", data["total_events"])
        print("Upcoming:", data["upcoming_count"])
        print("Past:", data["past_count"])

        for index, event in enumerate(
            data["events"],
            start=1
        ):

            print(f"\n{index}. {event['event_name']}")
            print("   Status:", event["event_status"])
            print("   Location:", event["location"])
            print("   Start:", event["start_date"])
            print("   Event URL:", event["event_url"])

        print("\n" + "=" * 65)


def main():

    scraper = MLHScraper()

    data = scraper.scrape()

    if data:

        scraper.display(data)
        scraper.save(data)

    else:
        print("[-] Scraping failed")


if __name__ == "__main__":
    main()
