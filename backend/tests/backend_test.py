"""Smart Travel Planner - end-to-end backend tests."""
import io
import os
import time
import base64
import struct
import zlib
import pytest

from .conftest import BASE_URL, TEST_SESSION_TOKEN, TEST_USER_ID  # noqa


def _make_png_bytes(w=64, h=64):
    """Create a real PNG (white background) without external deps."""
    def chunk(typ, data):
        return (struct.pack(">I", len(data)) + typ + data
                + struct.pack(">I", zlib.crc32(typ + data) & 0xffffffff))
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)  # RGB
    raw = b"".join(b"\x00" + b"\xff\xff\xff" * w for _ in range(h))
    idat = zlib.compress(raw)
    return sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


# ============ Health ============
class TestHealth:
    def test_root(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/")
        assert r.status_code == 200
        d = r.json()
        assert d.get("ok") is True


# ============ Auth ============
class TestAuth:
    def test_me_no_auth_returns_401(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 401

    def test_me_with_invalid_token_401(self, api_client):
        r = api_client.get(
            f"{BASE_URL}/api/auth/me",
            headers={"Authorization": "Bearer not_a_real_token"},
        )
        assert r.status_code == 401

    def test_me_with_bearer_token(self, auth_client):
        r = auth_client.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["user_id"] == TEST_USER_ID
        assert "email" in d and d["email"]


# ============ Trips CRUD ============
@pytest.fixture(scope="module")
def trip_id_holder():
    return {}


class TestTrips:
    def test_create_trip(self, auth_client, trip_id_holder):
        payload = {
            "title": "TEST_Roma 3 days",
            "destination": "Rome, Italy",
            "destination_lat": 41.9028,
            "destination_lng": 12.4964,
            "start_date": "2026-05-01",
            "end_date": "2026-05-03",
            "vibe": "adventure",
            "preferred_transport": "walk",
        }
        r = auth_client.post(f"{BASE_URL}/api/trips", json=payload)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["title"] == payload["title"]
        assert d["destination"] == payload["destination"]
        assert d["user_id"] == TEST_USER_ID
        assert d["id"].startswith("trip_")
        trip_id_holder["id"] = d["id"]

    def test_list_trips(self, auth_client, trip_id_holder):
        r = auth_client.get(f"{BASE_URL}/api/trips")
        assert r.status_code == 200
        ids = [t["id"] for t in r.json()]
        assert trip_id_holder["id"] in ids

    def test_get_trip(self, auth_client, trip_id_holder):
        r = auth_client.get(f"{BASE_URL}/api/trips/{trip_id_holder['id']}")
        assert r.status_code == 200
        assert r.json()["id"] == trip_id_holder["id"]

    def test_patch_trip(self, auth_client, trip_id_holder):
        r = auth_client.patch(
            f"{BASE_URL}/api/trips/{trip_id_holder['id']}",
            json={"notes": "TEST_updated note", "vibe": "luxury"},
        )
        assert r.status_code == 200
        d = r.json()
        assert d["notes"] == "TEST_updated note"
        assert d["vibe"] == "luxury"

    def test_get_trip_404(self, auth_client):
        r = auth_client.get(f"{BASE_URL}/api/trips/trip_doesnotexist")
        assert r.status_code == 404


# ============ Stops CRUD ============
@pytest.fixture(scope="module")
def stop_ids():
    return []


class TestStops:
    def test_create_stops(self, auth_client, trip_id_holder, stop_ids):
        tid = trip_id_holder["id"]
        # 3 geo stops (Colosseum, Trevi, Vatican)
        for name, lat, lng, t in [
            ("TEST_Colosseo", 41.8902, 12.4922, "10:00"),
            ("TEST_Fontana di Trevi", 41.9009, 12.4833, "11:00"),
            ("TEST_Vaticano", 41.9029, 12.4534, "12:00"),
        ]:
            r = auth_client.post(
                f"{BASE_URL}/api/trips/{tid}/stops",
                json={
                    "trip_id": tid, "day": 1, "name": name,
                    "type": "attraction", "lat": lat, "lng": lng,
                    "time": t, "duration_min": 30,
                },
            )
            assert r.status_code == 200, r.text
            d = r.json()
            assert d["name"] == name
            assert d["trip_id"] == tid
            assert d["id"].startswith("stop_")
            stop_ids.append(d["id"])
        assert len(stop_ids) == 3

    def test_list_stops(self, auth_client, trip_id_holder, stop_ids):
        r = auth_client.get(f"{BASE_URL}/api/trips/{trip_id_holder['id']}/stops")
        assert r.status_code == 200
        ids = [s["id"] for s in r.json()]
        for sid in stop_ids:
            assert sid in ids

    def test_patch_stop(self, auth_client, stop_ids):
        r = auth_client.patch(
            f"{BASE_URL}/api/stops/{stop_ids[0]}",
            json={"notes": "TEST_visited"},
        )
        assert r.status_code == 200
        assert r.json()["notes"] == "TEST_visited"

    def test_reorder_stops(self, auth_client, trip_id_holder, stop_ids):
        tid = trip_id_holder["id"]
        items = [
            {"stop_id": stop_ids[2], "day": 1, "order": 0},
            {"stop_id": stop_ids[1], "day": 1, "order": 1},
            {"stop_id": stop_ids[0], "day": 2, "order": 0},
        ]
        r = auth_client.post(
            f"{BASE_URL}/api/trips/{tid}/stops/reorder", json={"items": items}
        )
        assert r.status_code == 200 and r.json().get("ok") is True
        # Verify
        r2 = auth_client.get(f"{BASE_URL}/api/trips/{tid}/stops")
        by_id = {s["id"]: s for s in r2.json()}
        assert by_id[stop_ids[0]]["day"] == 2
        assert by_id[stop_ids[2]]["order"] == 0

    def test_optimize_route(self, auth_client, trip_id_holder, stop_ids):
        # Move all back to day 1 first
        tid = trip_id_holder["id"]
        items = [{"stop_id": s, "day": 1, "order": i} for i, s in enumerate(stop_ids)]
        auth_client.post(f"{BASE_URL}/api/trips/{tid}/stops/reorder", json={"items": items})
        r = auth_client.post(f"{BASE_URL}/api/trips/{tid}/stops/optimize?day=1")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("ok") is True
        assert "reordered" in d
        assert len(d["reordered"]) == 3


# ============ Routing ============
class TestRouting:
    def test_routing_times_shape(self, api_client):
        r = api_client.post(
            f"{BASE_URL}/api/routing/times",
            json={
                "from_lat": 41.8902, "from_lng": 12.4922,
                "to_lat": 41.9009, "to_lng": 12.4833,
            },
        )
        assert r.status_code == 200, r.text
        d = r.json()
        for mode in ["walk", "bike", "car", "moto", "transit", "plane", "gmaps_url"]:
            assert mode in d
        assert "external_url" in d["transit"]
        assert "external_url" in d["plane"]


# ============ Conflicts ============
class TestConflicts:
    def test_conflicts_shape(self, auth_client, trip_id_holder):
        r = auth_client.get(f"{BASE_URL}/api/trips/{trip_id_holder['id']}/conflicts")
        assert r.status_code == 200
        d = r.json()
        assert "conflicts" in d and isinstance(d["conflicts"], list)


# ============ Places + Wiki ============
class TestPlaces:
    def test_search_places(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/places/search", params={"q": "Rome"})
        assert r.status_code == 200
        d = r.json()
        assert "results" in d
        assert isinstance(d["results"], list)
        # rate-limited — accept empty but if results exist, validate shape
        if d["results"]:
            it = d["results"][0]
            for k in ["name", "lat", "lng"]:
                assert k in it

    def test_wiki(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/places/wiki", params={"name": "Trevi_Fountain"})
        assert r.status_code == 200
        d = r.json()
        for k in ["title", "description", "photo_url"]:
            assert k in d


# ============ Weather ============
class TestWeather:
    def test_weather(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/weather", params={"lat": 41.9, "lng": 12.49})
        assert r.status_code == 200, r.text
        d = r.json()
        for k in ["condition", "current", "daily", "hourly"]:
            assert k in d


# ============ AI Endpoints ============
class TestAI:
    def test_ai_describe(self, auth_client):
        r = auth_client.post(
            f"{BASE_URL}/api/ai/describe",
            json={"name": "Colosseum", "location": "Rome", "type": "attraction"},
            timeout=60,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert "description" in d
        assert isinstance(d["description"], str)
        assert len(d["description"]) > 10

    def test_ai_rating(self, auth_client):
        r = auth_client.post(
            f"{BASE_URL}/api/ai/rating",
            json={"name": "Roscioli", "location": "Rome", "type": "restaurant"},
            timeout=60,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        # Allow either valid JSON or fallback
        assert "rating" in d
        assert isinstance(d.get("rating"), (int, float))

    def test_ai_next_stop(self, auth_client, trip_id_holder):
        r = auth_client.post(
            f"{BASE_URL}/api/ai/next-stop",
            json={"trip_id": trip_id_holder["id"]},
            timeout=90,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert "suggestions" in d
        assert isinstance(d["suggestions"], list)


# ============ Documents OCR ============
@pytest.fixture(scope="module")
def doc_id_holder():
    return {}


class TestDocuments:
    def test_upload_document(self, session_token, trip_id_holder, doc_id_holder):
        import requests
        tid = trip_id_holder["id"]
        png = _make_png_bytes()
        files = {"file": ("test.png", png, "image/png")}
        r = requests.post(
            f"{BASE_URL}/api/trips/{tid}/documents/upload",
            files=files,
            headers={"Authorization": f"Bearer {session_token}"},
            timeout=120,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert "id" in d and d["id"].startswith("doc_")
        assert "filename" in d
        doc_id_holder["id"] = d["id"]
        doc_id_holder["doc_type"] = d.get("doc_type")

    def test_list_documents(self, auth_client, trip_id_holder, doc_id_holder):
        r = auth_client.get(f"{BASE_URL}/api/trips/{trip_id_holder['id']}/documents")
        assert r.status_code == 200
        docs = r.json()
        assert any(d["id"] == doc_id_holder["id"] for d in docs)
        # ensure data_base64 NOT present
        for d in docs:
            assert "data_base64" not in d

    def test_apply_ocr(self, auth_client, trip_id_holder, doc_id_holder):
        r = auth_client.post(
            f"{BASE_URL}/api/trips/{trip_id_holder['id']}/documents/apply",
            json={"doc_id": doc_id_holder["id"], "day": 1},
        )
        # Should be 200 either way — created_stops may be empty if doc_type=other
        assert r.status_code == 200, r.text
        d = r.json()
        assert "created_stops" in d
        assert isinstance(d["created_stops"], list)

    def test_delete_document(self, auth_client, doc_id_holder):
        r = auth_client.delete(f"{BASE_URL}/api/documents/{doc_id_holder['id']}")
        assert r.status_code == 200


# ============ PDF Export ============
class TestExport:
    def test_export_pdf(self, auth_client, trip_id_holder):
        r = auth_client.get(f"{BASE_URL}/api/trips/{trip_id_holder['id']}/export")
        assert r.status_code == 200, r.text
        assert r.headers.get("content-type", "").startswith("application/pdf")
        assert r.content[:4] == b"%PDF"


# ============ Cleanup: delete stops, trip, logout ============
class TestZCleanup:
    def test_delete_stops(self, auth_client, stop_ids):
        for sid in stop_ids:
            r = auth_client.delete(f"{BASE_URL}/api/stops/{sid}")
            assert r.status_code == 200

    def test_delete_trip(self, auth_client, trip_id_holder):
        r = auth_client.delete(f"{BASE_URL}/api/trips/{trip_id_holder['id']}")
        assert r.status_code == 200
        # verify gone
        r2 = auth_client.get(f"{BASE_URL}/api/trips/{trip_id_holder['id']}")
        assert r2.status_code == 404

    def test_logout_endpoint(self, api_client):
        # logout without cookie returns ok
        r = api_client.post(f"{BASE_URL}/api/auth/logout")
        assert r.status_code == 200
        assert r.json().get("ok") is True
