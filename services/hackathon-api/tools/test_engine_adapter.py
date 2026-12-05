import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import engine_adapter as adapter


def test_unstop_fields_come_from_registration_rules():
    fields = adapter.map_unstop({"event_name": "X", "team_size": "1", "raw_data": {
        "region": "hybrid",
        "regnRequirements": {"start_regn_dt": "2026-12-03T00:00:00+05:30", "min_team_size": 1, "max_team_size": 6},
        "filters": [{"type": "eligible", "name": "Engineering Students"}, {"type": "category", "name": "Coding"}],
        "prizes": [{"cash": 350000, "currencyCode": "INR"}, {"cash": 50000, "currencyCode": "INR"}],
    }})
    assert fields["mode"] == "hybrid"
    assert fields["team_size"] == "1–6"
    assert fields["registration_start"] == "2026-12-03T00:00:00+05:30"
    assert fields["eligibility"] == "Engineering Students"
    assert fields["prize"] == "₹4,00,000"


def test_mlh_dates_and_mode_come_from_raw_data():
    fields = adapter.map_mlh({"raw_data": {"startsAt": "2027-01-08T22:00:00Z", "formatLabel": "Hybrid (In Person)"}})
    assert fields["event_start_date"] == "2027-01-08T22:00:00Z"
    assert fields["mode"] == "hybrid"


def test_devpost_period_formats():
    assert adapter._devpost_period("Oct 30 - Dec 04, 2026") == ("2026-10-30", "2026-12-04")
    assert adapter._devpost_period("Dec 01 - 15, 2026") == ("2026-12-01", "2026-12-15")
    assert adapter._devpost_period("Dec 01, 2026 - Jan 05, 2027") == ("2026-12-01", "2027-01-05")
    assert adapter._devpost_period("about 3 hours left") == (None, None)


def test_placeholder_and_zero_prizes_are_omitted():
    assert adapter.map_devnovate({"prize_pool": {"display": "TBA"}})["prize"] is None
    assert adapter.map_devnovate({"prize_pool": {"display": "0"}})["prize"] is None
    assert adapter.map_devpost({"prizes": {"amount": "$ 0"}})["prize"] is None
    assert adapter.map_devfolio({"prize_pool": {"amount": 0, "currency": "INR"}})["prize"] is None
