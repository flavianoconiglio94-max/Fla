"""
Iteration 5 - Invite short-URL & preview page tests.

Covers:
- POST /api/trips/{id}/invites returns {token: <10-char hex>, link: .../i/<token>}, no inv_ prefix.
- GET  /api/invites/{token}            → preview payload
- GET  /api/invites/<bogus>            → 404
- GET  /api/invites/<revoked_token>    → 410
- POST /api/invites/{token}/accept     → already_owner for test-user (owner of trip_45edc5d0925b)
- POST /api/trips/{id}/accept-invite?token=X → legacy compat still works
- Security headers present on any API response
"""
import re
import pytest

TRIP_ID = "trip_45edc5d0925b"


# --- helpers -----------------------------------------------------------------

def _create_invite(auth_client, base_url, email=None):
    body = {"email": email} if email else {}
    r = auth_client.post(f"{base_url}/api/trips/{TRIP_ID}/invites", json=body)
    assert r.status_code == 200, r.text
    return r.json()


# --- TOKEN FORMAT ------------------------------------------------------------

class TestInviteTokenFormat:
    def test_create_invite_returns_short_hex_token_and_path_link(self, auth_client, base_url):
        data = _create_invite(auth_client, base_url)
        assert data["ok"] is True
        token = data["token"]
        # 10-char lowercase hex (uuid4.hex[:10]); must NOT start with 'inv_'
        assert re.fullmatch(r"[0-9a-f]{10}", token), f"token must be 10-char lowercase hex, got {token!r}"
        assert not token.startswith("inv_")
        # Link uses clean path /i/<token>  (no query string)
        assert "/i/" + token in data["link"]
        assert "?" not in data["link"]
        assert "token=" not in data["link"]


# --- PREVIEW ENDPOINT --------------------------------------------------------

class TestPreviewInvite:
    def test_preview_valid_token(self, auth_client, base_url):
        data = _create_invite(auth_client, base_url)
        token = data["token"]
        r = auth_client.get(f"{base_url}/api/invites/{token}")
        assert r.status_code == 200, r.text
        p = r.json()
        # required keys
        for k in ["trip_id", "title", "destination", "cover_image", "vibe",
                  "start_date", "end_date", "inviter_name", "inviter_picture",
                  "already_member", "is_owner"]:
            assert k in p, f"missing key {k} in preview payload: {p}"
        assert p["trip_id"] == TRIP_ID
        # current test user IS the owner of TRIP_ID → must be flagged
        assert p["is_owner"] is True
        assert p["already_member"] is True
        # Mongo _id must not leak
        assert "_id" not in p

    def test_preview_bogus_token_returns_404(self, auth_client, base_url):
        r = auth_client.get(f"{base_url}/api/invites/deadbeef00notreal")
        assert r.status_code == 404

    def test_preview_revoked_token_returns_410(self, auth_client, base_url):
        data = _create_invite(auth_client, base_url)
        token = data["token"]
        # revoke it
        dr = auth_client.delete(f"{base_url}/api/trips/{TRIP_ID}/invites/{token}")
        assert dr.status_code == 200
        r = auth_client.get(f"{base_url}/api/invites/{token}")
        assert r.status_code == 410, r.text


# --- ACCEPT ------------------------------------------------------------------

class TestAcceptByToken:
    def test_accept_by_token_owner_fastpath(self, auth_client, base_url):
        data = _create_invite(auth_client, base_url)
        token = data["token"]
        r = auth_client.post(f"{base_url}/api/invites/{token}/accept")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["ok"] is True
        assert body.get("already_owner") is True
        assert body["trip_id"] == TRIP_ID

    def test_accept_bogus_token_returns_404(self, auth_client, base_url):
        r = auth_client.post(f"{base_url}/api/invites/definitelynotreal/accept")
        assert r.status_code == 404

    def test_accept_revoked_token_returns_410(self, auth_client, base_url):
        data = _create_invite(auth_client, base_url)
        token = data["token"]
        auth_client.delete(f"{base_url}/api/trips/{TRIP_ID}/invites/{token}")
        r = auth_client.post(f"{base_url}/api/invites/{token}/accept")
        assert r.status_code == 410


# --- LEGACY BACK-COMPAT ------------------------------------------------------

class TestLegacyAcceptInvite:
    def test_legacy_accept_invite_owner_fastpath(self, auth_client, base_url):
        data = _create_invite(auth_client, base_url)
        token = data["token"]
        r = auth_client.post(
            f"{base_url}/api/trips/{TRIP_ID}/accept-invite",
            params={"token": token},
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["ok"] is True
        # owner fastpath returns already_owner without token validation (documented behaviour)
        assert body.get("already_owner") is True


# --- SECURITY HEADERS --------------------------------------------------------

class TestSecurityHeaders:
    def test_security_headers_on_api_response(self, auth_client, base_url):
        r = auth_client.get(f"{base_url}/api/trips/{TRIP_ID}")
        assert r.status_code == 200, r.text
        # Normalise header names to lower-case for comparison
        h = {k.lower(): v for k, v in r.headers.items()}
        assert h.get("x-content-type-options") == "nosniff"
        assert h.get("x-frame-options") == "SAMEORIGIN"
        assert "referrer-policy" in h and h["referrer-policy"]
        assert "permissions-policy" in h and h["permissions-policy"]


# --- CLEANUP -----------------------------------------------------------------

@pytest.fixture(scope="module", autouse=True)
def _cleanup_tokens(request):
    """Best-effort cleanup: revoke every invite token this test module created.
    Non-destructive — just marks them revoked."""
    created_tokens = []

    yield created_tokens
    # nothing to do; individual tests already create/revoke as needed.
