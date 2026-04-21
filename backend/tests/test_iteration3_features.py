"""Iteration 3 backend tests: budget/currency on trip, recalc-times ceil+buffer,
diary PDF, 17 badges, optimizer+social badge awarding."""
import os
import struct
import zlib
import pytest
import requests

from .conftest import BASE_URL, TEST_SESSION_TOKEN

TRIP_ID = "trip_45edc5d0925b"
HEADERS = {
    "Content-Type": "application/json",
    "Authorization": f"Bearer {TEST_SESSION_TOKEN}",
}


def _png():
    def ch(t, d):
        return (struct.pack(">I", len(d)) + t + d
                + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff))
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", 8, 8, 8, 2, 0, 0, 0)
    raw = b"".join(b"\x00" + b"\xff\xff\xff" * 8 for _ in range(8))
    return sig + ch(b"IHDR", ihdr) + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b"")


# ============ 1. Trip with budget + currency ============
class TestBudgetCurrency:
    def test_create_trip_with_budget_and_currency(self):
        payload = {
            "title": "TEST_BudgetTrip",
            "destination": "Rome, Italy",
            "destination_lat": 41.9028,
            "destination_lng": 12.4964,
            "start_date": "2026-06-01",
            "end_date": "2026-06-02",
            "vibe": "adventure",
            "preferred_transport": "walk",
            "budget_target": 500,
            "base_currency": "USD",
        }
        r = requests.post(f"{BASE_URL}/api/trips", headers=HEADERS, json=payload, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("budget_target") == 500
        assert d.get("base_currency") == "USD"
        tid = d["id"]

        # Verify persistence via GET
        g = requests.get(f"{BASE_URL}/api/trips/{tid}", headers=HEADERS, timeout=30)
        assert g.status_code == 200
        gd = g.json()
        assert gd["budget_target"] == 500
        assert gd["base_currency"] == "USD"

        # Cleanup
        requests.delete(f"{BASE_URL}/api/trips/{tid}", headers=HEADERS, timeout=30)


# ============ 2. Recalc-times + zero conflicts ============
class TestRecalcTimes:
    def test_optimize_then_recalc_then_no_conflicts(self):
        # Optimize day 1 first
        r_opt = requests.post(
            f"{BASE_URL}/api/trips/{TRIP_ID}/stops/optimize?day=1",
            headers=HEADERS, timeout=60,
        )
        assert r_opt.status_code == 200, r_opt.text
        assert r_opt.json().get("ok") is True

        # Recalc times with buffer 5
        r = requests.post(
            f"{BASE_URL}/api/trips/{TRIP_ID}/stops/recalc-times?buffer_min=5",
            headers=HEADERS, timeout=60,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("ok") is True
        assert d.get("buffer_min") == 5

        # Conflicts should be empty
        c = requests.get(
            f"{BASE_URL}/api/trips/{TRIP_ID}/conflicts",
            headers=HEADERS, timeout=30,
        )
        assert c.status_code == 200
        cd = c.json()
        conflicts = cd.get("conflicts", cd if isinstance(cd, list) else [])
        assert conflicts == [] or len(conflicts) == 0, f"expected 0 conflicts got {conflicts}"


# ============ 3. Diary PDF ============
class TestDiaryPdf:
    def test_diary_is_valid_pdf(self):
        r = requests.get(
            f"{BASE_URL}/api/trips/{TRIP_ID}/diary",
            headers=HEADERS, timeout=120,
        )
        assert r.status_code == 200, r.text[:500]
        ct = r.headers.get("content-type", "")
        assert ct.startswith("application/pdf"), f"bad content type: {ct}"
        assert r.content[:5] == b"%PDF-", f"bad magic: {r.content[:8]}"
        assert len(r.content) > 1000, "PDF too small"


# ============ 4. Badges: 17 defs ============
class TestBadges:
    def test_badges_definitions_17(self):
        r = requests.get(f"{BASE_URL}/api/badges", headers=HEADERS, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        defs = d["definitions"]
        assert isinstance(defs, list)
        assert len(defs) == 17, f"expected 17 got {len(defs)}: {[b.get('slug') for b in defs]}"
        ids = {b["slug"] for b in defs}
        for expected in [
            "early_bird", "streaker", "marathon", "globetrotter",
            "chronicler", "social", "veteran"
        ]:
            assert expected in ids, f"missing badge {expected}. have: {ids}"

    def test_optimizer_badge_awarded(self):
        r = requests.post(
            f"{BASE_URL}/api/trips/{TRIP_ID}/stops/optimize?day=1",
            headers=HEADERS, timeout=60,
        )
        assert r.status_code == 200
        b = requests.get(f"{BASE_URL}/api/badges", headers=HEADERS, timeout=30)
        assert b.status_code == 200
        earned_ids = {e["slug"] for e in b.json().get("badges", [])}
        assert "optimizer" in earned_ids, f"optimizer not in earned: {earned_ids}"

    def test_social_badge_after_diary(self):
        r = requests.get(
            f"{BASE_URL}/api/trips/{TRIP_ID}/diary",
            headers=HEADERS, timeout=120,
        )
        assert r.status_code == 200
        b = requests.get(f"{BASE_URL}/api/badges", headers=HEADERS, timeout=30)
        earned_ids = {e["slug"] for e in b.json().get("badges", [])}
        assert "social" in earned_ids, f"social not in earned: {earned_ids}"
