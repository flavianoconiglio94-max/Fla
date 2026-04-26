"""Smart Travel Planner - FastAPI Backend"""
from fastapi import FastAPI, APIRouter, HTTPException, Request, Response, Depends, UploadFile, File, Form
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import io
import base64
import logging
import uuid
import math
import asyncio
from pathlib import Path
from datetime import datetime, timezone, timedelta, date
from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field, ConfigDict
import httpx

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY', '')
GOOGLE_MAPS_API_KEY = os.environ.get('GOOGLE_MAPS_API_KEY', '')

app = FastAPI(title="Smart Travel Planner")
api_router = APIRouter(prefix="/api")


# ============ MODELS ============
class User(BaseModel):
    model_config = ConfigDict(extra="ignore")
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: Optional[datetime] = None


STOP_TYPES = {"attraction", "restaurant", "bar", "hotel", "transport", "other"}


def _normalize_stop_type(v: Optional[str]) -> str:
    """Accept Google Places primaryType strings or free-form strings and map to our enum."""
    if not v:
        return "attraction"
    s = str(v).lower().strip()
    if s in STOP_TYPES:
        return s
    if any(k in s for k in ("restaurant", "food", "cafe", "bakery", "meal", "pizzeria", "eatery")):
        return "restaurant"
    if any(k in s for k in ("bar", "pub", "night", "club", "winery")):
        return "bar"
    if any(k in s for k in ("lodging", "hotel", "hostel", "motel", "inn", "resort", "bed_and_breakfast")):
        return "hotel"
    if any(k in s for k in ("transit", "airport", "station", "bus", "train", "subway", "parking")):
        return "transport"
    return "attraction"


class Stop(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: f"stop_{uuid.uuid4().hex[:12]}")
    trip_id: str
    day: int = 1
    order: int = 0
    time: Optional[str] = None  # "HH:MM"
    name: str
    type: str = "attraction"
    lat: Optional[float] = None
    lng: Optional[float] = None
    address: Optional[str] = None
    place_id: Optional[str] = None  # Google place_id for accurate Maps linking
    description: Optional[str] = None
    photo_url: Optional[str] = None
    rating: Optional[float] = None
    notes: Optional[str] = None
    duration_min: Optional[int] = None  # time spent at stop (minutes); optional
    price_level: Optional[int] = None   # 1-4 ($-$$$$)
    checked_in: bool = False
    checked_in_at: Optional[datetime] = None
    checked_in_lat: Optional[float] = None
    checked_in_lng: Optional[float] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class StopCreate(BaseModel):
    trip_id: str
    day: int = 1
    time: Optional[str] = None
    name: str
    type: str = "attraction"
    lat: Optional[float] = None
    lng: Optional[float] = None
    address: Optional[str] = None
    place_id: Optional[str] = None
    description: Optional[str] = None
    photo_url: Optional[str] = None
    rating: Optional[float] = None
    notes: Optional[str] = None
    duration_min: Optional[int] = None


class StopUpdate(BaseModel):
    day: Optional[int] = None
    order: Optional[int] = None
    time: Optional[str] = None
    name: Optional[str] = None
    type: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    address: Optional[str] = None
    place_id: Optional[str] = None
    description: Optional[str] = None
    photo_url: Optional[str] = None
    rating: Optional[float] = None
    notes: Optional[str] = None
    duration_min: Optional[int] = None
    price_level: Optional[int] = None


class Trip(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: f"trip_{uuid.uuid4().hex[:12]}")
    user_id: str
    title: str
    destination: str
    destination_lat: Optional[float] = None
    destination_lng: Optional[float] = None
    start_date: Optional[str] = None  # YYYY-MM-DD
    end_date: Optional[str] = None
    vibe: Literal["adventure", "relax", "budget", "luxury"] = "adventure"
    preferred_transport: Literal["walk", "bike", "car", "moto", "transit", "plane"] = "walk"
    cover_image: Optional[str] = None
    notes: Optional[str] = None
    budget_target: Optional[float] = None
    base_currency: str = "EUR"
    collaborator_user_ids: List[str] = Field(default_factory=list)
    invite_tokens: List[dict] = Field(default_factory=list)  # [{token, email?, created_at, revoked?, used_by?}]
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class TripCreate(BaseModel):
    title: str
    destination: str
    destination_lat: Optional[float] = None
    destination_lng: Optional[float] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    vibe: str = "adventure"
    preferred_transport: str = "walk"
    cover_image: Optional[str] = None
    notes: Optional[str] = None
    budget_target: Optional[float] = None
    base_currency: str = "EUR"


class TripUpdate(BaseModel):
    title: Optional[str] = None
    destination: Optional[str] = None
    destination_lat: Optional[float] = None
    destination_lng: Optional[float] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    vibe: Optional[str] = None
    preferred_transport: Optional[str] = None
    cover_image: Optional[str] = None
    notes: Optional[str] = None
    budget_target: Optional[float] = None
    base_currency: Optional[str] = None


class Document(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: f"doc_{uuid.uuid4().hex[:12]}")
    trip_id: str
    stop_id: Optional[str] = None
    filename: str
    content_type: str
    data_base64: str  # stored inline for simplicity
    ocr_data: Optional[Dict[str, Any]] = None
    doc_type: Optional[str] = None  # flight, hotel, other
    uploaded_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


# ============ AUTH HELPERS ============
async def get_current_user(request: Request) -> User:
    """REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH"""
    token = request.cookies.get("session_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.split(" ", 1)[1]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")

    expires_at = session["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")

    user_doc = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user_doc:
        raise HTTPException(status_code=401, detail="User not found")
    return User(**user_doc)


# ============ AUTH ROUTES ============
class SessionRequest(BaseModel):
    session_id: str


@api_router.post("/auth/session")
async def create_session(body: SessionRequest, response: Response):
    """Exchange Emergent session_id for session_token"""
    async with httpx.AsyncClient(timeout=15) as http:
        r = await http.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": body.session_id},
        )
        if r.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid session_id")
        data = r.json()

    email = data["email"]
    # Upsert user
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": data.get("name"), "picture": data.get("picture")}},
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "name": data.get("name", email),
            "picture": data.get("picture"),
            "created_at": datetime.now(timezone.utc).isoformat(),
        })

    session_token = data["session_token"]
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": expires_at.isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })

    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
        max_age=7 * 24 * 60 * 60,
    )
    return {"user_id": user_id, "email": email, "name": data.get("name"), "picture": data.get("picture")}


@api_router.get("/auth/me", response_model=User)
async def auth_me(user: User = Depends(get_current_user)):
    return user


@api_router.post("/auth/logout")
async def logout(request: Request, response: Response):
    token = request.cookies.get("session_token")
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    response.delete_cookie("session_token", path="/")
    return {"ok": True}


# ============ ACCESS CONTROL HELPERS ============
async def _get_accessible_trip(trip_id: str, user_id: str):
    """Return trip if user is owner OR collaborator, else None."""
    return await db.trips.find_one({
        "id": trip_id,
        "$or": [{"user_id": user_id}, {"collaborator_user_ids": user_id}],
    }, {"_id": 0})


async def _get_owned_trip(trip_id: str, user_id: str):
    """Return trip ONLY if user is the owner."""
    return await db.trips.find_one({"id": trip_id, "user_id": user_id}, {"_id": 0})


# ============ TRIPS ROUTES ============
@api_router.get("/trips", response_model=List[Trip])
async def list_trips(user: User = Depends(get_current_user)):
    docs = await db.trips.find({
        "$or": [{"user_id": user.user_id}, {"collaborator_user_ids": user.user_id}],
    }, {"_id": 0}).sort("created_at", -1).to_list(500)
    for d in docs:
        if isinstance(d.get("created_at"), str):
            d["created_at"] = datetime.fromisoformat(d["created_at"])
    return docs


@api_router.post("/trips", response_model=Trip)
async def create_trip(body: TripCreate, user: User = Depends(get_current_user)):
    data = body.model_dump()
    # Auto-geocode if user didn't pick a suggestion (via Google Geocoding)
    if data.get("destination") and (data.get("destination_lat") is None or data.get("destination_lng") is None) and GOOGLE_MAPS_API_KEY:
        try:
            async with httpx.AsyncClient(timeout=10) as http:
                r = await http.get(
                    "https://maps.googleapis.com/maps/api/geocode/json",
                    params={"address": data["destination"], "key": GOOGLE_MAPS_API_KEY},
                )
                if r.status_code == 200:
                    j = r.json()
                    if j.get("results"):
                        loc = j["results"][0]["geometry"]["location"]
                        data["destination_lat"] = loc["lat"]
                        data["destination_lng"] = loc["lng"]
        except Exception as e:
            logging.warning(f"geocode trip err: {e}")
    trip = Trip(user_id=user.user_id, **data)
    doc = trip.model_dump()
    doc["created_at"] = doc["created_at"].isoformat()
    await db.trips.insert_one(doc)
    return trip


@api_router.get("/trips/{trip_id}", response_model=Trip)
async def get_trip(trip_id: str, user: User = Depends(get_current_user)):
    doc = await _get_accessible_trip(trip_id, user.user_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Trip not found")
    if isinstance(doc.get("created_at"), str):
        doc["created_at"] = datetime.fromisoformat(doc["created_at"])
    return doc


@api_router.patch("/trips/{trip_id}", response_model=Trip)
async def update_trip(trip_id: str, body: TripUpdate, user: User = Depends(get_current_user)):
    update = {k: v for k, v in body.model_dump().items() if v is not None}
    if not update:
        raise HTTPException(status_code=400, detail="No fields to update")
    r = await db.trips.update_one({"id": trip_id, "user_id": user.user_id}, {"$set": update})
    if r.matched_count == 0:
        raise HTTPException(status_code=404, detail="Trip not found")
    return await get_trip(trip_id, user)


@api_router.delete("/trips/{trip_id}")
async def delete_trip(trip_id: str, user: User = Depends(get_current_user)):
    r = await db.trips.delete_one({"id": trip_id, "user_id": user.user_id})
    if r.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Trip not found")
    await db.stops.delete_many({"trip_id": trip_id})
    await db.documents.delete_many({"trip_id": trip_id})
    return {"ok": True}


# ============ TRIP COLLABORATION ============
class InviteRequest(BaseModel):
    email: Optional[str] = None  # if present, SendGrid email is attempted
    base_url: Optional[str] = None  # frontend origin for link (e.g. https://app.com)


def _send_invite_email(to_email: str, inviter_name: str, trip_title: str, link: str) -> bool:
    """Best-effort send via SendGrid. Returns True on 2xx, False otherwise (does NOT raise)."""
    api_key = os.environ.get("SENDGRID_API_KEY")
    sender = os.environ.get("SENDER_EMAIL")
    if not api_key or not sender:
        return False
    try:
        from sendgrid import SendGridAPIClient
        from sendgrid.helpers.mail import Mail
        html = f"""
        <div style="font-family: -apple-system, Segoe UI, sans-serif; max-width: 540px; margin: 0 auto; padding: 24px;">
          <h1 style="font-family: Georgia, serif; color: #D87A5B; margin: 0 0 4px;">Voyager</h1>
          <p style="color: #6B5D52; margin: 0 0 24px;">Smart Travel Planner</p>
          <h2 style="color: #1A1A1A; margin: 0 0 12px;">Ti hanno invitato a pianificare "{trip_title}"</h2>
          <p style="color: #2A2A2A; line-height: 1.5;">
            <strong>{inviter_name}</strong> ti ha invitato a collaborare al viaggio <em>{trip_title}</em> su Voyager.
            Potrai aggiungere tappe, fare check-in, caricare foto e tenere traccia delle spese insieme.
          </p>
          <p style="margin: 28px 0;">
            <a href="{link}" style="background: #D87A5B; color: #ffffff; padding: 12px 22px; text-decoration: none; border-radius: 999px; font-weight: 600; display: inline-block;">Accetta invito</a>
          </p>
          <p style="color: #8B7E72; font-size: 12px;">
            Se il pulsante non funziona, copia e incolla questo link:<br/>
            <span style="color: #2B5B84; word-break: break-all;">{link}</span>
          </p>
        </div>
        """
        msg = Mail(from_email=sender, to_emails=to_email,
                   subject=f'{inviter_name} ti ha invitato a "{trip_title}" su Voyager',
                   html_content=html)
        sg = SendGridAPIClient(api_key)
        r = sg.send(msg)
        return 200 <= r.status_code < 300
    except Exception as e:
        logging.warning(f"sendgrid err: {e}")
        return False


@api_router.post("/trips/{trip_id}/invites")
async def create_invite(trip_id: str, body: InviteRequest, user: User = Depends(get_current_user)):
    """Owner-only. Creates an invite token and (optionally) sends an email. Returns the shareable link."""
    trip = await _get_owned_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Only the owner can invite")
    # Short URL-safe alphanumeric token (lowercase hex 10 chars = 40 bits).
    # No recognisable prefix → reduces false positives on mail filters / Safe Browsing.
    token = uuid.uuid4().hex[:10]
    # Collision guard (extremely unlikely but cheap): if already exists globally, regenerate up to 3 times
    for _ in range(3):
        exists = await db.trips.find_one({"invite_tokens.token": token}, {"_id": 1, "id": 1})
        if not exists:
            break
        token = uuid.uuid4().hex[:10]
    entry = {
        "token": token,
        "email": body.email,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": user.user_id,
        "revoked": False,
        "used_by": None,
    }
    await db.trips.update_one({"id": trip_id}, {"$push": {"invite_tokens": entry}})
    base = (body.base_url or os.environ.get("APP_BASE_URL") or "").rstrip("/")
    # Clean path-based link (no query string) — looks like Notion/Slack invite URLs
    link = f"{base}/i/{token}" if base else f"/i/{token}"
    email_sent = False
    if body.email:
        email_sent = _send_invite_email(body.email, user.name or "Un amico", trip["title"], link)
    return {"ok": True, "token": token, "link": link, "email_sent": email_sent}


@api_router.get("/invites/{token}")
async def preview_invite(token: str, user: User = Depends(get_current_user)):
    """Resolve an invite token to its trip for a preview page (before the user clicks 'Accept')."""
    trip = await db.trips.find_one({"invite_tokens.token": token}, {"_id": 0})
    if not trip:
        raise HTTPException(status_code=404, detail="Invito non trovato")
    entry = next((t for t in (trip.get("invite_tokens") or []) if t.get("token") == token), None)
    if not entry or entry.get("revoked"):
        raise HTTPException(status_code=410, detail="Invito scaduto o revocato")
    owner = await db.users.find_one({"user_id": trip["user_id"]}, {"_id": 0, "name": 1, "picture": 1})
    already = (user.user_id == trip["user_id"]) or (user.user_id in (trip.get("collaborator_user_ids") or []))
    return {
        "trip_id": trip["id"],
        "title": trip.get("title"),
        "destination": trip.get("destination"),
        "cover_image": trip.get("cover_image"),
        "vibe": trip.get("vibe"),
        "start_date": trip.get("start_date"),
        "end_date": trip.get("end_date"),
        "inviter_name": (owner or {}).get("name"),
        "inviter_picture": (owner or {}).get("picture"),
        "already_member": already,
        "is_owner": user.user_id == trip["user_id"],
    }


@api_router.post("/invites/{token}/accept")
async def accept_invite_by_token(token: str, user: User = Depends(get_current_user)):
    """Accept invite using just the token (new clean URL scheme)."""
    trip = await db.trips.find_one({"invite_tokens.token": token}, {"_id": 0})
    if not trip:
        raise HTTPException(status_code=404, detail="Invito non trovato")
    entry = next((t for t in (trip.get("invite_tokens") or []) if t.get("token") == token), None)
    if not entry or entry.get("revoked"):
        raise HTTPException(status_code=410, detail="Invito scaduto o revocato")
    if user.user_id == trip["user_id"]:
        return {"ok": True, "already_owner": True, "trip_id": trip["id"], "title": trip["title"]}
    if user.user_id in (trip.get("collaborator_user_ids") or []):
        return {"ok": True, "already_collaborator": True, "trip_id": trip["id"], "title": trip["title"]}
    await db.trips.update_one({"id": trip["id"]}, {
        "$addToSet": {"collaborator_user_ids": user.user_id},
        "$set": {"invite_tokens.$[t].used_by": user.user_id},
    }, array_filters=[{"t.token": token}])
    return {"ok": True, "trip_id": trip["id"], "title": trip["title"]}


@api_router.post("/trips/{trip_id}/accept-invite")
async def accept_invite(trip_id: str, token: str, user: User = Depends(get_current_user)):
    """Legacy accept-invite endpoint (kept for backward compatibility with old links)."""
    trip = await db.trips.find_one({"id": trip_id}, {"_id": 0})
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if user.user_id == trip["user_id"]:
        return {"ok": True, "already_owner": True}
    if user.user_id in (trip.get("collaborator_user_ids") or []):
        return {"ok": True, "already_collaborator": True}
    tokens = trip.get("invite_tokens") or []
    match = next((t for t in tokens if t.get("token") == token and not t.get("revoked")), None)
    if not match:
        raise HTTPException(status_code=403, detail="Invalid or revoked invite token")
    await db.trips.update_one({"id": trip_id}, {
        "$addToSet": {"collaborator_user_ids": user.user_id},
        "$set": {"invite_tokens.$[t].used_by": user.user_id},
    }, array_filters=[{"t.token": token}])
    return {"ok": True, "trip_id": trip_id, "title": trip["title"]}


@api_router.get("/trips/{trip_id}/collaborators")
async def list_collaborators(trip_id: str, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    owner = await db.users.find_one({"user_id": trip["user_id"]}, {"_id": 0, "user_id": 1, "name": 1, "email": 1, "picture": 1})
    collabs = []
    for uid in trip.get("collaborator_user_ids") or []:
        u = await db.users.find_one({"user_id": uid}, {"_id": 0, "user_id": 1, "name": 1, "email": 1, "picture": 1})
        if u:
            collabs.append(u)
    return {
        "owner": owner,
        "is_owner": user.user_id == trip["user_id"],
        "collaborators": collabs,
        "pending_invites": [t for t in (trip.get("invite_tokens") or []) if not t.get("revoked") and not t.get("used_by")],
    }


@api_router.delete("/trips/{trip_id}/collaborators/{collab_id}")
async def remove_collaborator(trip_id: str, collab_id: str, user: User = Depends(get_current_user)):
    trip = await _get_owned_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Only the owner can remove")
    await db.trips.update_one({"id": trip_id}, {"$pull": {"collaborator_user_ids": collab_id}})
    return {"ok": True}


@api_router.delete("/trips/{trip_id}/invites/{token}")
async def revoke_invite(trip_id: str, token: str, user: User = Depends(get_current_user)):
    trip = await _get_owned_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Only the owner can revoke")
    await db.trips.update_one({"id": trip_id}, {
        "$set": {"invite_tokens.$[t].revoked": True},
    }, array_filters=[{"t.token": token}])
    return {"ok": True}


@api_router.post("/trips/{trip_id}/leave")
async def leave_trip(trip_id: str, user: User = Depends(get_current_user)):
    """A collaborator can remove themselves from a trip."""
    trip = await db.trips.find_one({"id": trip_id}, {"_id": 0})
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if user.user_id == trip["user_id"]:
        raise HTTPException(status_code=400, detail="Owners cannot leave; delete the trip instead")
    await db.trips.update_one({"id": trip_id}, {"$pull": {"collaborator_user_ids": user.user_id}})
    return {"ok": True}


# ============ STOPS ROUTES ============
@api_router.get("/trips/{trip_id}/stops", response_model=List[Stop])
async def list_stops(trip_id: str, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    docs = await db.stops.find({"trip_id": trip_id}, {"_id": 0}).sort([("day", 1), ("order", 1)]).to_list(1000)
    for d in docs:
        if isinstance(d.get("created_at"), str):
            d["created_at"] = datetime.fromisoformat(d["created_at"])
    return docs


@api_router.post("/trips/{trip_id}/stops", response_model=Stop)
async def create_stop(trip_id: str, body: StopCreate, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    # compute next order in the day
    last = await db.stops.find({"trip_id": trip_id, "day": body.day}).sort("order", -1).to_list(1)
    next_order = (last[0]["order"] + 1) if last else 0
    data = body.model_dump()
    data["trip_id"] = trip_id
    data["type"] = _normalize_stop_type(data.get("type"))
    stop = Stop(**data, order=next_order)
    doc = stop.model_dump()
    doc["created_at"] = doc["created_at"].isoformat()
    await db.stops.insert_one(doc)
    return stop


@api_router.patch("/stops/{stop_id}", response_model=Stop)
async def update_stop(stop_id: str, body: StopUpdate, user: User = Depends(get_current_user)):
    stop = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    if not stop:
        raise HTTPException(status_code=404, detail="Stop not found")
    trip = await _get_accessible_trip(stop["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    update = {k: v for k, v in body.model_dump().items() if v is not None}
    if "type" in update:
        update["type"] = _normalize_stop_type(update["type"])
    if update:
        await db.stops.update_one({"id": stop_id}, {"$set": update})
    doc = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    if isinstance(doc.get("created_at"), str):
        doc["created_at"] = datetime.fromisoformat(doc["created_at"])
    return doc


@api_router.delete("/stops/{stop_id}")
async def delete_stop(stop_id: str, user: User = Depends(get_current_user)):
    stop = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    if not stop:
        raise HTTPException(status_code=404, detail="Stop not found")
    trip = await _get_accessible_trip(stop["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    await db.stops.delete_one({"id": stop_id})
    # unlink docs
    await db.documents.update_many({"stop_id": stop_id}, {"$set": {"stop_id": None}})
    return {"ok": True}


class ReorderItem(BaseModel):
    stop_id: str
    day: int
    order: int


class ReorderRequest(BaseModel):
    items: List[ReorderItem]


@api_router.post("/trips/{trip_id}/stops/reorder")
async def reorder_stops(trip_id: str, body: ReorderRequest, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    for item in body.items:
        await db.stops.update_one(
            {"id": item.stop_id, "trip_id": trip_id},
            {"$set": {"day": item.day, "order": item.order}},
        )
    return {"ok": True}


def _add_minutes(hhmm: str, minutes: int) -> str:
    """Add minutes to 'HH:MM' string, rounded UP to the next 5 minutes
    (so scheduled times are never understated vs actual travel)."""
    total = parse_hhmm(hhmm)
    if total is None:
        return hhmm
    total += minutes
    # round UP to next 5 minutes
    if total % 5 != 0:
        total = ((total // 5) + 1) * 5
    total %= 24 * 60
    return f"{total // 60:02d}:{total % 60:02d}"


@api_router.post("/trips/{trip_id}/stops/recalc-times")
async def recalc_times(trip_id: str, user: User = Depends(get_current_user), buffer_min: int = 5):
    """Recalculate start times of every stop after the first one, per day.
    Uses: prev_time + prev_duration(default 60m) + Google travel_time(prev→current, ceil) + small buffer.
    Buffer is clamped to 0..10 min (user's rule: "max 10 minutes of slack, pack as tight as possible").
    The first stop of each day keeps its existing time as anchor (or defaults to 09:00 if empty)."""
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    buffer_min = max(0, min(10, int(buffer_min)))
    transport = trip.get("preferred_transport", "walk")
    gmode = GOOGLE_MODES.get(transport, "walking")
    stops = await db.stops.find({"trip_id": trip_id}, {"_id": 0}).sort([("day", 1), ("order", 1)]).to_list(2000)

    by_day: Dict[int, list] = {}
    for s in stops:
        by_day.setdefault(s["day"], []).append(s)

    updates = []
    async with httpx.AsyncClient(timeout=12) as http:
        for day, day_stops in by_day.items():
            if not day_stops:
                continue
            anchor = day_stops[0].get("time") or "09:00"
            # ensure first stop time is set (rounded to 5)
            if anchor != day_stops[0].get("time"):
                updates.append((day_stops[0]["id"], {"time": anchor}))
            prev_time = anchor
            prev = day_stops[0]
            for cur in day_stops[1:]:
                duration = prev.get("duration_min") or 60
                travel_min = 10  # sensible default when no coords
                if prev.get("lat") and cur.get("lat") and GOOGLE_MAPS_API_KEY:
                    try:
                        r = await http.get(
                            "https://maps.googleapis.com/maps/api/directions/json",
                            params={
                                "origin": f"{prev['lat']},{prev['lng']}",
                                "destination": f"{cur['lat']},{cur['lng']}",
                                "mode": gmode,
                                "key": GOOGLE_MAPS_API_KEY,
                            },
                        )
                        if r.status_code == 200 and r.json().get("routes"):
                            travel_sec = r.json()["routes"][0]["legs"][0]["duration"]["value"]
                            # CEIL seconds to minutes so we never understate
                            travel_min = (travel_sec + 59) // 60
                    except Exception as e:
                        logging.warning(f"recalc routing err: {e}")
                new_time = _add_minutes(prev_time, int(duration) + int(travel_min) + buffer_min)
                updates.append((cur["id"], {"time": new_time}))
                prev_time = new_time
                prev = cur

    for sid, upd in updates:
        await db.stops.update_one({"id": sid}, {"$set": upd})
    return {"ok": True, "updated": len(updates), "buffer_min": buffer_min}


# ============ NEAREST NEIGHBOR OPTIMIZATION ============
def haversine_km(lat1, lng1, lat2, lng2):
    R = 6371
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlng / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


@api_router.post("/trips/{trip_id}/stops/optimize")
async def optimize_route(trip_id: str, day: int, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    stops = await db.stops.find({"trip_id": trip_id, "day": day}, {"_id": 0}).to_list(500)
    geo = [s for s in stops if s.get("lat") and s.get("lng")]
    if len(geo) < 2:
        return {"ok": True, "message": "Not enough geo-coded stops"}

    # nearest neighbor starting from first geo-coded stop
    ordered = [geo[0]]
    remaining = geo[1:]
    while remaining:
        last = ordered[-1]
        remaining.sort(key=lambda s: haversine_km(last["lat"], last["lng"], s["lat"], s["lng"]))
        ordered.append(remaining.pop(0))
    for idx, s in enumerate(ordered):
        await db.stops.update_one({"id": s["id"]}, {"$set": {"order": idx}})
    await _award_badge(user.user_id, "optimizer", trip_id)
    return {"ok": True, "reordered": [s["id"] for s in ordered]}


# ============ ROUTING (Google Directions API with multi-modal) ============
GOOGLE_MODES = {
    "walk": "walking",
    "bike": "bicycling",
    "car": "driving",
    "moto": "driving",
    "transit": "transit",
}


class RouteRequest(BaseModel):
    from_lat: float
    from_lng: float
    to_lat: float
    to_lng: float


@api_router.post("/routing/times")
async def compute_routing_times(body: RouteRequest):
    """Return multi-modal travel times via Google Directions API (walk/bike/car/moto/transit)."""
    results: Dict[str, Any] = {}
    origin = f"{body.from_lat},{body.from_lng}"
    dest = f"{body.to_lat},{body.to_lng}"

    async def fetch(mode: str, gmode: str):
        if not GOOGLE_MAPS_API_KEY:
            return mode, None
        url = "https://maps.googleapis.com/maps/api/directions/json"
        try:
            async with httpx.AsyncClient(timeout=12) as http:
                r = await http.get(url, params={
                    "origin": origin, "destination": dest,
                    "mode": gmode,
                    "key": GOOGLE_MAPS_API_KEY,
                })
                if r.status_code == 200:
                    d = r.json()
                    if d.get("routes"):
                        leg = d["routes"][0]["legs"][0]
                        return mode, {
                            "duration_sec": leg["duration"]["value"],
                            "distance_m": leg["distance"]["value"],
                            "summary": d["routes"][0].get("summary"),
                        }
        except Exception as e:
            logging.warning(f"google directions err {mode}: {e}")
        return mode, None

    tasks = [fetch(m, g) for m, g in GOOGLE_MODES.items()]
    for mode, data in await asyncio.gather(*tasks):
        results[mode] = data

    gmaps_base = f"https://www.google.com/maps/dir/?api=1&origin={body.from_lat},{body.from_lng}&destination={body.to_lat},{body.to_lng}"
    results["plane"] = {"external_url": f"{gmaps_base}&travelmode=driving"}
    results["gmaps_url"] = gmaps_base
    # Add external_url for each mode too
    for mode in ["walk", "bike", "car", "moto", "transit"]:
        gmode = GOOGLE_MODES[mode]
        ext = f"{gmaps_base}&travelmode={gmode}"
        if results.get(mode):
            results[mode]["external_url"] = ext
        else:
            results[mode] = {"external_url": ext}
    return results


# ============ CONFLICT DETECTION ============
def parse_hhmm(t: str) -> Optional[int]:
    try:
        h, m = t.split(":")
        return int(h) * 60 + int(m)
    except Exception:
        return None


@api_router.get("/trips/{trip_id}/conflicts")
async def detect_conflicts(trip_id: str, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    transport = trip.get("preferred_transport", "walk")
    gmode = GOOGLE_MODES.get(transport, "walking")
    stops = await db.stops.find({"trip_id": trip_id}, {"_id": 0}).sort([("day", 1), ("order", 1)]).to_list(1000)

    conflicts = []
    by_day: Dict[int, list] = {}
    for s in stops:
        by_day.setdefault(s["day"], []).append(s)

    if not GOOGLE_MAPS_API_KEY:
        return {"conflicts": []}

    async with httpx.AsyncClient(timeout=12) as http:
        for day, day_stops in by_day.items():
            for i in range(len(day_stops) - 1):
                a = day_stops[i]
                b = day_stops[i + 1]
                if not (a.get("lat") and b.get("lat") and a.get("time") and b.get("time")):
                    continue
                t_a = parse_hhmm(a["time"])
                t_b = parse_hhmm(b["time"])
                if t_a is None or t_b is None:
                    continue
                gap_min = t_b - (t_a + (a.get("duration_min") or 0))
                try:
                    r = await http.get(
                        "https://maps.googleapis.com/maps/api/directions/json",
                        params={
                            "origin": f"{a['lat']},{a['lng']}",
                            "destination": f"{b['lat']},{b['lng']}",
                            "mode": gmode,
                            "key": GOOGLE_MAPS_API_KEY,
                        },
                    )
                    if r.status_code == 200 and r.json().get("routes"):
                        travel_sec = r.json()["routes"][0]["legs"][0]["duration"]["value"]
                        travel_min = int(travel_sec / 60)
                        if travel_min > gap_min:
                            conflicts.append({
                                "day": day,
                                "from_stop_id": a["id"],
                                "to_stop_id": b["id"],
                                "gap_min": gap_min,
                                "travel_min": travel_min,
                                "overshoot_min": travel_min - gap_min,
                            })
                except Exception as e:
                    logging.warning(f"conflict calc error: {e}")
    return {"conflicts": conflicts}


# ============ PLACES (Photon + Nominatim fallback) ============
def _photon_to_unified(feat, country_filter=None):
    props = feat.get("properties", {})
    coords = feat.get("geometry", {}).get("coordinates", [None, None])
    lon, lat = coords[0], coords[1]
    if lat is None or lon is None:
        return None
    name = props.get("name") or props.get("street") or "Senza nome"
    # Build display name (category · city · country)
    parts = [name]
    if props.get("street") and props.get("street") != name:
        parts.append(props["street"])
    if props.get("city"):
        parts.append(props["city"])
    elif props.get("county"):
        parts.append(props["county"])
    if props.get("country"):
        parts.append(props["country"])
    osm_value = props.get("osm_value") or ""
    return {
        "name": name,
        "display_name": ", ".join(parts),
        "lat": float(lat),
        "lng": float(lon),
        "type": osm_value or props.get("osm_key"),
        "address": ", ".join(parts),
        "category": props.get("osm_key"),  # amenity, shop, tourism, etc.
    }


@api_router.get("/places/search")
async def search_places(q: str, limit: int = 10, lat: Optional[float] = None, lng: Optional[float] = None):
    """Search POIs via Google Places API (New) Text Search. Returns place_id + rich data."""
    if not GOOGLE_MAPS_API_KEY:
        return {"results": []}

    body = {
        "textQuery": q,
        "maxResultCount": min(limit, 20),
    }
    if lat is not None and lng is not None:
        body["locationBias"] = {
            "circle": {
                "center": {"latitude": lat, "longitude": lng},
                "radius": 50000.0,  # 50km
            }
        }

    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.types,places.primaryType,places.rating,places.userRatingCount,places.photos",
    }

    try:
        async with httpx.AsyncClient(timeout=12) as http:
            r = await http.post("https://places.googleapis.com/v1/places:searchText", json=body, headers=headers)
            if r.status_code != 200:
                logging.warning(f"google places err {r.status_code}: {r.text[:200]}")
                return {"results": []}
            data = r.json()
    except Exception as e:
        logging.warning(f"google places err: {e}")
        return {"results": []}

    results = []
    for p in data.get("places", []):
        loc = p.get("location", {})
        name = (p.get("displayName") or {}).get("text") or p.get("formattedAddress", "")
        primary = p.get("primaryType") or (p.get("types") or ["point_of_interest"])[0]
        photos = p.get("photos") or []
        photo_name = photos[0].get("name") if photos else None
        results.append({
            "name": name,
            "display_name": p.get("formattedAddress") or name,
            "lat": loc.get("latitude"),
            "lng": loc.get("longitude"),
            "type": primary.replace("_", " "),
            "category": primary,
            "address": p.get("formattedAddress"),
            "place_id": p.get("id"),
            "rating": p.get("rating"),
            "user_ratings_total": p.get("userRatingCount"),
            "photo_ref": photo_name,
        })

    return {"results": results[:limit]}


@api_router.get("/places/details")
async def place_details(place_id: str):
    """Get full details for a Google Place by place_id."""
    if not GOOGLE_MAPS_API_KEY:
        return {}
    headers = {
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "id,displayName,formattedAddress,location,types,primaryType,rating,userRatingCount,photos,websiteUri,internationalPhoneNumber,editorialSummary,googleMapsUri,regularOpeningHours",
    }
    try:
        async with httpx.AsyncClient(timeout=10) as http:
            r = await http.get(f"https://places.googleapis.com/v1/places/{place_id}", headers=headers)
            if r.status_code != 200:
                return {}
            p = r.json()
    except Exception as e:
        logging.warning(f"place details err: {e}")
        return {}
    loc = p.get("location", {})
    photos = p.get("photos") or []
    photo_name = photos[0].get("name") if photos else None
    return {
        "place_id": p.get("id"),
        "name": (p.get("displayName") or {}).get("text"),
        "address": p.get("formattedAddress"),
        "lat": loc.get("latitude"),
        "lng": loc.get("longitude"),
        "type": p.get("primaryType"),
        "rating": p.get("rating"),
        "user_ratings_total": p.get("userRatingCount"),
        "photo_ref": photo_name,
        "website": p.get("websiteUri"),
        "phone": p.get("internationalPhoneNumber"),
        "editorial_summary": (p.get("editorialSummary") or {}).get("text"),
        "google_maps_uri": p.get("googleMapsUri"),
        "opening_hours": (p.get("regularOpeningHours") or {}).get("weekdayDescriptions"),
    }


@api_router.get("/places/photo")
async def place_photo(ref: str, maxwidth: int = 800):
    """Proxy a Google Places photo via the photoRef/name."""
    if not GOOGLE_MAPS_API_KEY:
        raise HTTPException(status_code=404, detail="no key")
    url = f"https://places.googleapis.com/v1/{ref}/media"
    try:
        async with httpx.AsyncClient(timeout=15, follow_redirects=True) as http:
            r = await http.get(url, params={"maxWidthPx": maxwidth, "key": GOOGLE_MAPS_API_KEY})
            if r.status_code != 200:
                raise HTTPException(status_code=404, detail="photo not found")
            return StreamingResponse(io.BytesIO(r.content), media_type=r.headers.get("content-type", "image/jpeg"))
    except HTTPException:
        raise
    except Exception as e:
        logging.warning(f"photo err: {e}")
        raise HTTPException(status_code=500, detail="photo error")


# ============ WIKIPEDIA (description + photo) ============
@api_router.get("/places/wiki")
async def place_wiki(name: str):
    async with httpx.AsyncClient(timeout=10, follow_redirects=True) as http:
        try:
            r = await http.get(f"https://en.wikipedia.org/api/rest_v1/page/summary/{name}")
            if r.status_code == 200:
                d = r.json()
                return {
                    "title": d.get("title"),
                    "description": d.get("extract"),
                    "photo_url": (d.get("thumbnail") or {}).get("source") or (d.get("originalimage") or {}).get("source"),
                }
        except Exception:
            pass
    return {"title": name, "description": None, "photo_url": None}


# ============ WEATHER (Open-Meteo) ============
WEATHER_CODE_MAP = {
    0: "clear", 1: "mainly_clear", 2: "partly_cloudy", 3: "overcast",
    45: "fog", 48: "fog",
    51: "drizzle", 53: "drizzle", 55: "drizzle",
    61: "rain", 63: "rain", 65: "rain",
    71: "snow", 73: "snow", 75: "snow",
    80: "rain", 81: "rain", 82: "rain",
    95: "thunder", 96: "thunder", 99: "thunder",
}


# Map WMO codes to wttr.in weather codes (different system) → unified condition
WTTR_CODE_MAP = {
    "113": "clear", "116": "partly_cloudy", "119": "overcast", "122": "overcast",
    "143": "fog", "248": "fog", "260": "fog",
    "176": "drizzle", "263": "drizzle", "266": "drizzle", "281": "drizzle", "284": "drizzle",
    "293": "rain", "296": "rain", "299": "rain", "302": "rain", "305": "rain", "308": "rain", "311": "rain",
    "314": "rain", "317": "rain", "320": "rain", "353": "rain", "356": "rain", "359": "rain",
    "179": "snow", "182": "snow", "185": "snow", "227": "snow", "230": "snow",
    "323": "snow", "326": "snow", "329": "snow", "332": "snow", "335": "snow", "338": "snow",
    "350": "snow", "362": "snow", "365": "snow", "368": "snow", "371": "snow",
    "374": "snow", "377": "snow", "386": "thunder", "389": "thunder", "392": "thunder", "395": "thunder",
    "200": "thunder",
}


def _wttr_to_unified(j):
    """Convert wttr.in j1 format to our unified shape (mimics open-meteo)."""
    cc = (j.get("current_condition") or [{}])[0]
    weather_days = j.get("weather", [])
    # current
    code_str = cc.get("weatherCode", "113")
    condition = WTTR_CODE_MAP.get(code_str, "clear")
    current = {
        "temperature_2m": float(cc.get("temp_C", 0)),
        "apparent_temperature": float(cc.get("FeelsLikeC", cc.get("temp_C", 0))),
        "weather_code": int(code_str) if code_str.isdigit() else 0,
        "wind_speed_10m": float(cc.get("windspeedKmph", 0)),
        "relative_humidity_2m": int(cc.get("humidity", 0)),
    }
    # daily (3 days from wttr)
    daily = {
        "time": [], "weather_code": [], "temperature_2m_max": [], "temperature_2m_min": [],
        "precipitation_probability_max": [], "sunrise": [], "sunset": [],
    }
    for d in weather_days:
        daily["time"].append(d.get("date"))
        # pick midday hourly to get a representative weather code
        mid = next((h for h in d.get("hourly", []) if h.get("time") == "1200"), (d.get("hourly") or [{}])[0])
        wc = mid.get("weatherCode", "113")
        daily["weather_code"].append(int(wc) if wc.isdigit() else 0)
        daily["temperature_2m_max"].append(float(d.get("maxtempC", 0)))
        daily["temperature_2m_min"].append(float(d.get("mintempC", 0)))
        daily["precipitation_probability_max"].append(int(mid.get("chanceofrain", 0)))
        astro = (d.get("astronomy") or [{}])[0]
        daily["sunrise"].append(f"{d.get('date')}T{_to_24h(astro.get('sunrise',''))}")
        daily["sunset"].append(f"{d.get('date')}T{_to_24h(astro.get('sunset',''))}")
    # hourly (combined from all days, 3-hour intervals from wttr)
    hourly = {"time": [], "temperature_2m": [], "weather_code": []}
    for d in weather_days:
        for h in d.get("hourly", []):
            t = h.get("time", "0").zfill(4)
            hh = t[:-2] if len(t) > 2 else "00"
            hourly["time"].append(f"{d.get('date')}T{hh.zfill(2)}:00")
            hourly["temperature_2m"].append(float(h.get("tempC", 0)))
            wc = h.get("weatherCode", "113")
            hourly["weather_code"].append(int(wc) if wc.isdigit() else 0)
    return {"condition": condition, "current": current, "daily": daily, "hourly": hourly}


def _to_24h(t12: str) -> str:
    """Convert '06:34 AM' to '06:34'."""
    try:
        from datetime import datetime as _dt
        return _dt.strptime(t12.strip(), "%I:%M %p").strftime("%H:%M")
    except Exception:
        return "06:00"


@api_router.get("/weather")
async def get_weather(lat: float, lng: float, start_date: Optional[str] = None, end_date: Optional[str] = None):
    """Return weather in unified shape. Strategy: try Open-Meteo first; fallback to wttr.in.
    Historical (last-year same dates) from Open-Meteo archive (separate quota)."""
    result = {"condition": "clear", "current": {}, "daily": None, "hourly": None, "historical": None, "source": None}

    async with httpx.AsyncClient(timeout=15, headers={"User-Agent": "SmartTravelPlanner/1.0"}) as http:
        # Try Open-Meteo
        try:
            fr = await http.get(
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": lat, "longitude": lng,
                    "current": "temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,apparent_temperature",
                    "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
                    "hourly": "temperature_2m,weather_code",
                    "timezone": "auto", "forecast_days": 10,
                },
            )
            j = fr.json() if fr.status_code == 200 else {}
            if fr.status_code == 200 and j.get("current"):
                current = j["current"]
                result.update({
                    "condition": WEATHER_CODE_MAP.get(current.get("weather_code"), "clear"),
                    "current": current,
                    "daily": j.get("daily"),
                    "hourly": j.get("hourly"),
                    "source": "open-meteo",
                })
        except Exception as e:
            logging.warning(f"open-meteo err: {e}")

        # Fallback: wttr.in
        if not result["current"]:
            try:
                wr = await http.get(f"https://wttr.in/{lat},{lng}", params={"format": "j1"})
                if wr.status_code == 200:
                    unified = _wttr_to_unified(wr.json())
                    result.update(unified)
                    result["source"] = "wttr.in"
            except Exception as e:
                logging.warning(f"wttr err: {e}")

        # Historical (separate archive quota)
        if start_date and end_date:
            try:
                sd = date.fromisoformat(start_date)
                ed = date.fromisoformat(end_date)
                ly_sd = sd.replace(year=sd.year - 1)
                ly_ed = ed.replace(year=ed.year - 1)
                ar = await http.get(
                    "https://archive-api.open-meteo.com/v1/archive",
                    params={
                        "latitude": lat, "longitude": lng,
                        "start_date": ly_sd.isoformat(), "end_date": ly_ed.isoformat(),
                        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum",
                        "timezone": "auto",
                    },
                )
                if ar.status_code == 200:
                    result["historical"] = ar.json()
            except Exception as e:
                logging.warning(f"historical weather err: {e}")

    return result


# ============ AI (GPT-5.2 via emergentintegrations) ============
async def get_llm_chat(session_id: str, system_message: str):
    from emergentintegrations.llm.chat import LlmChat
    if not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=500, detail="LLM key not configured")
    return LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=system_message,
    ).with_model("openai", "gpt-5.2")


class DescribeRequest(BaseModel):
    name: str
    location: Optional[str] = None
    type: Optional[str] = "attraction"


@api_router.post("/ai/describe")
async def ai_describe(body: DescribeRequest, user: User = Depends(get_current_user)):
    from emergentintegrations.llm.chat import UserMessage
    chat = await get_llm_chat(
        f"desc_{uuid.uuid4().hex[:8]}",
        "You are a concise, inspiring travel writer. You write 2-3 sentence descriptions of attractions, restaurants, or hotels. No emojis, no hype words.",
    )
    prompt = f"Describe '{body.name}'" + (f" in {body.location}" if body.location else "") + f". Type: {body.type}. Keep it to 2-3 sentences."
    msg = UserMessage(text=prompt)
    text = await chat.send_message(msg)
    return {"description": text.strip()}


class RatingRequest(BaseModel):
    name: str
    location: Optional[str] = None
    type: str = "restaurant"


@api_router.post("/ai/rating")
async def ai_rating(body: RatingRequest, user: User = Depends(get_current_user)):
    """AI-estimated rating (since no Google Places). Returns star rating 3.5-5.0 with review summary."""
    from emergentintegrations.llm.chat import UserMessage
    chat = await get_llm_chat(
        f"rate_{uuid.uuid4().hex[:8]}",
        "You estimate ratings for restaurants and bars. Return ONLY valid JSON of the form: {\"rating\": 4.3, \"reviews_summary\": \"...\"}. Be realistic; 3.5-4.8 range. No markdown, no extra text.",
    )
    prompt = f"Estimate rating for '{body.name}'" + (f" in {body.location}" if body.location else "") + f" ({body.type}). Output JSON only."
    msg = UserMessage(text=prompt)
    text = await chat.send_message(msg)
    import json
    import re
    try:
        m = re.search(r"\{.*\}", text, re.S)
        data = json.loads(m.group(0)) if m else {}
    except Exception:
        data = {"rating": 4.2, "reviews_summary": "Generally well-reviewed."}
    return data


class NextStopRequest(BaseModel):
    trip_id: str
    day: Optional[int] = None


@api_router.post("/ai/next-stop")
async def ai_next_stop(body: NextStopRequest, user: User = Depends(get_current_user)):
    from emergentintegrations.llm.chat import UserMessage
    trip = await _get_accessible_trip(body.trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    q = {"trip_id": body.trip_id}
    if body.day is not None:
        q["day"] = body.day
    stops = await db.stops.find(q, {"_id": 0}).sort([("day", 1), ("order", 1)]).to_list(1000)
    stops_list = ", ".join([s["name"] for s in stops]) or "none"
    vibe = trip.get("vibe", "adventure")
    dest = trip.get("destination", "")

    system = (
        "You are a travel concierge AI. Based on the destination, current itinerary, and the traveller's VIBE, "
        "suggest 3 'next stops' the user should add. VIBE options: adventure (outdoor, active), relax (spa, parks, slow food), "
        "budget (free/cheap, local), luxury (premium, high-end). "
        "Return ONLY a JSON object: {\"suggestions\": [{\"name\": \"...\", \"type\": \"attraction|restaurant|bar|hotel\", \"reason\": \"one sentence\"}, ...]}. "
        "No markdown. No extra text."
    )
    chat = await get_llm_chat(f"nextstop_{body.trip_id}", system)
    prompt = f"Destination: {dest}. Vibe: {vibe}. Current stops: {stops_list}. Suggest 3 next stops."
    text = await chat.send_message(UserMessage(text=prompt))
    import json
    import re
    try:
        m = re.search(r"\{.*\}", text, re.S)
        data = json.loads(m.group(0)) if m else {"suggestions": []}
    except Exception:
        data = {"suggestions": []}
    return data


# ============ OCR (upload document + extract) ============
@api_router.post("/trips/{trip_id}/documents/upload")
async def upload_document(
    trip_id: str,
    file: UploadFile = File(...),
    stop_id: Optional[str] = Form(None),
    user: User = Depends(get_current_user),
):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    content = await file.read()
    content_type = file.content_type or "application/octet-stream"
    b64 = base64.b64encode(content).decode()

    ocr_data = None
    doc_type = None

    # OCR via GPT-5.2 vision (images) or PDF text extraction
    try:
        if content_type.startswith("image/"):
            from emergentintegrations.llm.chat import UserMessage, ImageContent
            system = (
                "You are a travel document parser. Extract structured JSON from the image. "
                "For flight tickets: {\"doc_type\": \"flight\", \"airline\": \"...\", \"flight_number\": \"...\", "
                "\"from\": \"IATA or city\", \"to\": \"IATA or city\", \"departure_datetime\": \"YYYY-MM-DD HH:MM\", "
                "\"arrival_datetime\": \"YYYY-MM-DD HH:MM\", \"passenger\": \"...\"}. "
                "For hotel bookings: {\"doc_type\": \"hotel\", \"hotel_name\": \"...\", \"check_in\": \"YYYY-MM-DD\", "
                "\"check_out\": \"YYYY-MM-DD\", \"address\": \"...\", \"guest\": \"...\"}. "
                "For anything else: {\"doc_type\": \"other\", \"summary\": \"...\"}. "
                "Return ONLY the JSON, no markdown."
            )
            chat = await get_llm_chat(f"ocr_{uuid.uuid4().hex[:8]}", system)
            img = ImageContent(image_base64=b64)
            msg = UserMessage(text="Extract travel data from this document.", file_contents=[img])
            text = await chat.send_message(msg)
            import json
            import re
            m = re.search(r"\{.*\}", text, re.S)
            if m:
                ocr_data = json.loads(m.group(0))
                doc_type = ocr_data.get("doc_type")
        elif content_type == "application/pdf":
            # extract text from pdf
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(content))
            text_all = "\n".join((p.extract_text() or "") for p in reader.pages)[:6000]
            from emergentintegrations.llm.chat import UserMessage
            system = (
                "You are a travel document parser. Given raw text from a PDF, return ONLY JSON. "
                "Flight: {\"doc_type\":\"flight\",\"airline\":...,\"flight_number\":...,\"from\":...,\"to\":...,\"departure_datetime\":...,\"arrival_datetime\":...,\"passenger\":...} "
                "Hotel: {\"doc_type\":\"hotel\",\"hotel_name\":...,\"check_in\":...,\"check_out\":...,\"address\":...,\"guest\":...} "
                "Other: {\"doc_type\":\"other\",\"summary\":...}. No markdown."
            )
            chat = await get_llm_chat(f"ocrpdf_{uuid.uuid4().hex[:8]}", system)
            resp = await chat.send_message(UserMessage(text=f"Extract travel data from this text:\n\n{text_all}"))
            import json
            import re
            m = re.search(r"\{.*\}", resp, re.S)
            if m:
                ocr_data = json.loads(m.group(0))
                doc_type = ocr_data.get("doc_type")
    except Exception as e:
        logging.warning(f"OCR failed: {e}")
        ocr_data = {"doc_type": "other", "summary": "OCR failed; document stored."}
        doc_type = "other"

    doc = Document(
        trip_id=trip_id,
        stop_id=stop_id,
        filename=file.filename or "document",
        content_type=content_type,
        data_base64=b64,
        ocr_data=ocr_data,
        doc_type=doc_type,
    )
    d = doc.model_dump()
    d["uploaded_at"] = d["uploaded_at"].isoformat()
    await db.documents.insert_one(d)
    return {"id": doc.id, "ocr_data": ocr_data, "doc_type": doc_type, "filename": doc.filename}


@api_router.get("/trips/{trip_id}/documents")
async def list_documents(trip_id: str, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    # exclude heavy base64 from list
    docs = await db.documents.find({"trip_id": trip_id}, {"_id": 0, "data_base64": 0}).sort("uploaded_at", -1).to_list(500)
    return docs


@api_router.get("/documents/{doc_id}/raw")
async def download_document(doc_id: str, request: Request, token: Optional[str] = None):
    """Stream the raw document file. Supports auth via cookie/Bearer header
    OR via ?token=... query param (so plain <a target=_blank> links work without
    needing JS to inject Authorization headers)."""
    # manual auth resolution to keep this endpoint friendly to <a> link clicks
    session_token = (
        request.cookies.get("session_token")
        or token
        or (request.headers.get("Authorization", "").removeprefix("Bearer ").strip() if request.headers.get("Authorization", "").startswith("Bearer ") else None)
    )
    if not session_token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    sess = await db.user_sessions.find_one({"session_token": session_token}, {"_id": 0})
    if not sess:
        raise HTTPException(status_code=401, detail="Invalid session")
    user_data = await db.users.find_one({"user_id": sess["user_id"]}, {"_id": 0})
    if not user_data:
        raise HTTPException(status_code=401, detail="User not found")
    user_id = user_data["user_id"]

    doc = await db.documents.find_one({"id": doc_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    trip = await _get_accessible_trip(doc["trip_id"], user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    try:
        raw = base64.b64decode(doc.get("data_base64") or "")
    except Exception as e:
        logging.error(f"doc decode err {doc_id}: {e}")
        raise HTTPException(status_code=500, detail="Document data corrupted")
    if not raw:
        raise HTTPException(status_code=404, detail="Empty document")
    safe_name = (doc.get("filename") or "document").replace('"', "_").replace("\n", " ")
    return StreamingResponse(
        io.BytesIO(raw),
        media_type=doc.get("content_type") or "application/octet-stream",
        headers={"Content-Disposition": f'inline; filename="{safe_name}"'},
    )


class DocumentLinkRequest(BaseModel):
    stop_id: Optional[str] = None  # null to detach


@api_router.patch("/documents/{doc_id}")
async def link_document_to_stop(doc_id: str, body: DocumentLinkRequest, user: User = Depends(get_current_user)):
    """Link or detach a document from a specific stop."""
    doc = await db.documents.find_one({"id": doc_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    trip = await _get_accessible_trip(doc["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    if body.stop_id:
        stop = await db.stops.find_one({"id": body.stop_id, "trip_id": doc["trip_id"]}, {"_id": 0})
        if not stop:
            raise HTTPException(status_code=400, detail="Invalid stop_id for this trip")
    await db.documents.update_one({"id": doc_id}, {"$set": {"stop_id": body.stop_id}})
    return {"ok": True}


@api_router.get("/stops/{stop_id}/documents")
async def list_stop_documents(stop_id: str, user: User = Depends(get_current_user)):
    """All documents linked to a stop. Excludes the heavy data_base64 payload."""
    stop = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    if not stop:
        raise HTTPException(status_code=404, detail="Stop not found")
    trip = await _get_accessible_trip(stop["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    docs = await db.documents.find(
        {"stop_id": stop_id},
        {"_id": 0, "data_base64": 0},
    ).sort("uploaded_at", -1).to_list(200)
    return docs


@api_router.delete("/documents/{doc_id}")
async def delete_document(doc_id: str, user: User = Depends(get_current_user)):
    doc = await db.documents.find_one({"id": doc_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    trip = await _get_accessible_trip(doc["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    await db.documents.delete_one({"id": doc_id})
    return {"ok": True}


class ApplyOcrRequest(BaseModel):
    doc_id: str
    day: int = 1


@api_router.post("/trips/{trip_id}/documents/apply")
async def apply_ocr_to_itinerary(trip_id: str, body: ApplyOcrRequest, user: User = Depends(get_current_user)):
    """Create stops from OCR data (flight or hotel)."""
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    doc = await db.documents.find_one({"id": body.doc_id, "trip_id": trip_id}, {"_id": 0})
    if not doc or not doc.get("ocr_data"):
        raise HTTPException(status_code=400, detail="No OCR data")
    data = doc["ocr_data"]
    created = []
    if data.get("doc_type") == "flight":
        # create a departure stop
        dep_time = None
        if data.get("departure_datetime"):
            try:
                dep_time = data["departure_datetime"].split(" ")[1][:5]
            except Exception:
                dep_time = None
        stop = Stop(
            trip_id=trip_id,
            day=body.day,
            order=0,
            time=dep_time,
            name=f"Flight {data.get('flight_number','')} {data.get('from','')} → {data.get('to','')}".strip(),
            type="transport",
            notes=f"{data.get('airline','')} · Passenger: {data.get('passenger','')}",
            duration_min=120,
        )
        d = stop.model_dump()
        d["created_at"] = d["created_at"].isoformat()
        await db.stops.insert_one(d)
        await db.documents.update_one({"id": doc["id"]}, {"$set": {"stop_id": stop.id}})
        created.append(stop.id)
    elif data.get("doc_type") == "hotel":
        stop = Stop(
            trip_id=trip_id,
            day=body.day,
            order=0,
            time="15:00",
            name=f"Hotel: {data.get('hotel_name','')}",
            type="hotel",
            address=data.get("address"),
            notes=f"Check-in {data.get('check_in','')} → Check-out {data.get('check_out','')}. Guest: {data.get('guest','')}",
            duration_min=60,
        )
        d = stop.model_dump()
        d["created_at"] = d["created_at"].isoformat()
        await db.stops.insert_one(d)
        await db.documents.update_one({"id": doc["id"]}, {"$set": {"stop_id": stop.id}})
        created.append(stop.id)
    return {"created_stops": created}


# ============ PDF EXPORT ============
@api_router.get("/trips/{trip_id}/export")
async def export_trip_pdf(trip_id: str, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    stops = await db.stops.find({"trip_id": trip_id}, {"_id": 0}).sort([("day", 1), ("order", 1)]).to_list(1000)

    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import cm
    from reportlab.lib import colors
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, topMargin=2 * cm, bottomMargin=2 * cm)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("t", parent=styles["Title"], fontSize=24, textColor=colors.HexColor("#1A1A1A"))
    h2 = ParagraphStyle("h2", parent=styles["Heading2"], textColor=colors.HexColor("#D87A5B"))
    body = styles["BodyText"]

    elements = []
    elements.append(Paragraph(trip["title"], title_style))
    elements.append(Paragraph(f"Destination: {trip['destination']}", body))
    elements.append(Paragraph(f"Dates: {trip.get('start_date','?')} → {trip.get('end_date','?')}", body))
    elements.append(Paragraph(f"Vibe: {trip.get('vibe','')}", body))
    elements.append(Spacer(1, 0.6 * cm))

    by_day = {}
    for s in stops:
        by_day.setdefault(s["day"], []).append(s)
    for day in sorted(by_day.keys()):
        elements.append(Paragraph(f"Day {day}", h2))
        rows = [["Time", "Name", "Type", "Notes"]]
        for s in by_day[day]:
            rows.append([s.get("time") or "-", s.get("name") or "", s.get("type") or "", (s.get("notes") or "")[:60]])
        t = Table(rows, colWidths=[2 * cm, 6 * cm, 3 * cm, 6 * cm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F0EFEA")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#1A1A1A")),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#E5E4DF")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
        ]))
        elements.append(t)
        elements.append(Spacer(1, 0.4 * cm))

    doc.build(elements)
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="{trip["title"].replace(" ","_")}.pdf"'
    })


# ============ CHECK-IN + BADGES + EXPENSES + PHOTOS ============

EXPENSE_CATEGORIES = ["transport", "lodging", "food", "attractions", "shopping", "other"]


class Expense(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: f"exp_{uuid.uuid4().hex[:12]}")
    trip_id: str
    stop_id: Optional[str] = None
    amount: float
    currency: str = "EUR"
    amount_base: Optional[float] = None  # converted to trip.base_currency
    category: str = "other"
    date: Optional[str] = None  # YYYY-MM-DD
    day: Optional[int] = None
    note: Optional[str] = None
    receipt_doc_id: Optional[str] = None
    added_by_user_id: Optional[str] = None
    added_by_name: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ExpenseCreate(BaseModel):
    stop_id: Optional[str] = None
    amount: float
    currency: str = "EUR"
    category: str = "other"
    date: Optional[str] = None
    day: Optional[int] = None
    note: Optional[str] = None
    receipt_doc_id: Optional[str] = None


class ExpenseUpdate(BaseModel):
    stop_id: Optional[str] = None
    amount: Optional[float] = None
    currency: Optional[str] = None
    category: Optional[str] = None
    date: Optional[str] = None
    day: Optional[int] = None
    note: Optional[str] = None


class StopPhoto(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: f"ph_{uuid.uuid4().hex[:12]}")
    stop_id: str
    trip_id: str
    data_base64: str
    content_type: str = "image/jpeg"
    taken_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class Badge(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: f"badge_{uuid.uuid4().hex[:12]}")
    user_id: str
    slug: str
    name: str
    icon: str  # lucide name or emoji-free label
    description: str
    trip_id: Optional[str] = None
    unlocked_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


BADGE_DEFINITIONS = [
    {"slug": "first_checkin", "name": "Primo Check-in", "icon": "Compass", "description": "Hai completato la tua prima tappa"},
    {"slug": "urban_explorer", "name": "Esploratore Urbano", "icon": "Map", "description": "10 attrazioni visitate"},
    {"slug": "gourmet", "name": "Gourmet", "icon": "UtensilsCrossed", "description": "5 ristoranti completati"},
    {"slug": "night_owl", "name": "Nottambulo", "icon": "Moon", "description": "3 bar visitati"},
    {"slug": "day_complete", "name": "Giorno Pieno", "icon": "Sun", "description": "Tutte le tappe di un giorno completate"},
    {"slug": "trip_complete", "name": "Viaggio Completato", "icon": "Trophy", "description": "Tutte le tappe di un viaggio completate"},
    {"slug": "budget_master", "name": "Budget Master", "icon": "PiggyBank", "description": "Hai concluso il viaggio sotto il budget"},
    {"slug": "photographer", "name": "Fotoreporter", "icon": "Camera", "description": "Hai caricato 10 foto"},
    {"slug": "optimizer", "name": "Ottimizzatore", "icon": "Wand2", "description": "Hai ottimizzato un percorso"},
    {"slug": "planner", "name": "Pianificatore", "icon": "ListChecks", "description": "Hai aggiunto 20 tappe"},
    # Rare / advanced
    {"slug": "early_bird", "name": "Mattiniero", "icon": "Sunrise", "description": "Check-in prima delle 08:00"},
    {"slug": "streaker", "name": "Serie Aperta", "icon": "Flame", "description": "Check-in in 3 giorni consecutivi"},
    {"slug": "marathon", "name": "Maratoneta", "icon": "Footprints", "description": "5 check-in in una sola giornata"},
    {"slug": "globetrotter", "name": "Giramondo", "icon": "Globe", "description": "Check-in in 3 viaggi diversi"},
    {"slug": "chronicler", "name": "Cronista", "icon": "BookOpen", "description": "Foto in tutte le tappe di un viaggio"},
    {"slug": "social", "name": "Social", "icon": "Users", "description": "Esporta il diario di viaggio"},
    {"slug": "veteran", "name": "Veterano", "icon": "Award", "description": "5 viaggi completati"},
]


async def _award_badge(user_id: str, slug: str, trip_id: Optional[str] = None):
    existing = await db.badges.find_one({"user_id": user_id, "slug": slug}, {"_id": 0})
    if existing:
        return None
    defn = next((b for b in BADGE_DEFINITIONS if b["slug"] == slug), None)
    if not defn:
        return None
    badge = Badge(user_id=user_id, slug=slug, name=defn["name"], icon=defn["icon"],
                  description=defn["description"], trip_id=trip_id)
    doc = badge.model_dump()
    doc["unlocked_at"] = doc["unlocked_at"].isoformat()
    await db.badges.insert_one(doc)
    return badge


async def _check_award_badges(user_id: str, trip_id: str):
    """Evaluate and award badges based on user's activity."""
    new_badges = []
    all_stops = await db.stops.find({}, {"_id": 0}).to_list(5000)
    # only user's trips
    user_trips = await db.trips.find({"user_id": user_id}, {"_id": 0}).to_list(500)
    user_trip_ids = [t["id"] for t in user_trips]
    user_stops = [s for s in all_stops if s["trip_id"] in user_trip_ids]
    checked = [s for s in user_stops if s.get("checked_in")]

    if len(checked) >= 1:
        b = await _award_badge(user_id, "first_checkin", trip_id);  b and new_badges.append(b)
    attractions = [s for s in checked if s.get("type") == "attraction"]
    if len(attractions) >= 10:
        b = await _award_badge(user_id, "urban_explorer", trip_id); b and new_badges.append(b)
    restaurants = [s for s in checked if s.get("type") == "restaurant"]
    if len(restaurants) >= 5:
        b = await _award_badge(user_id, "gourmet", trip_id); b and new_badges.append(b)
    bars = [s for s in checked if s.get("type") == "bar"]
    if len(bars) >= 3:
        b = await _award_badge(user_id, "night_owl", trip_id); b and new_badges.append(b)
    if len(user_stops) >= 20:
        b = await _award_badge(user_id, "planner", trip_id); b and new_badges.append(b)

    # Day complete: all stops in a day are checked
    trip_stops = [s for s in user_stops if s["trip_id"] == trip_id]
    by_day: Dict[int, list] = {}
    for s in trip_stops:
        by_day.setdefault(s["day"], []).append(s)
    for day, ds in by_day.items():
        if ds and all(x.get("checked_in") for x in ds):
            b = await _award_badge(user_id, "day_complete", trip_id); b and new_badges.append(b)
            break

    # Trip complete: all stops of trip checked
    if trip_stops and all(s.get("checked_in") for s in trip_stops):
        b = await _award_badge(user_id, "trip_complete", trip_id); b and new_badges.append(b)

    # Photographer
    photo_count = await db.stop_photos.count_documents({"trip_id": {"$in": user_trip_ids}})
    if photo_count >= 10:
        b = await _award_badge(user_id, "photographer", trip_id); b and new_badges.append(b)

    # Early bird: any check-in before 08:00
    for s in checked:
        t = s.get("checked_in_at") or ""
        try:
            hhmm = t[11:16] if "T" in t else ""
            if hhmm and hhmm < "08:00":
                b = await _award_badge(user_id, "early_bird", trip_id); b and new_badges.append(b)
                break
        except Exception:
            pass

    # Marathon: 5+ check-ins in a single day of a trip
    for day, ds in by_day.items():
        if sum(1 for x in ds if x.get("checked_in")) >= 5:
            b = await _award_badge(user_id, "marathon", trip_id); b and new_badges.append(b)
            break

    # Streaker: check-ins on 3 consecutive calendar dates (across any trip)
    checkin_dates = set()
    for s in checked:
        t = s.get("checked_in_at") or ""
        if len(t) >= 10:
            checkin_dates.add(t[:10])
    if len(checkin_dates) >= 3:
        sorted_dates = sorted(checkin_dates)
        from datetime import date as _d
        run = 1
        best = 1
        for i in range(1, len(sorted_dates)):
            try:
                a = _d.fromisoformat(sorted_dates[i-1])
                b_ = _d.fromisoformat(sorted_dates[i])
                if (b_ - a).days == 1:
                    run += 1
                    best = max(best, run)
                else:
                    run = 1
            except Exception:
                run = 1
        if best >= 3:
            b = await _award_badge(user_id, "streaker", trip_id); b and new_badges.append(b)

    # Globetrotter: check-ins in 3 different trips
    trips_with_checkins = set(s["trip_id"] for s in checked)
    if len(trips_with_checkins) >= 3:
        b = await _award_badge(user_id, "globetrotter", trip_id); b and new_badges.append(b)

    # Veteran: 5 fully-completed trips
    complete_trips = 0
    for tr in user_trips:
        st = [s for s in user_stops if s["trip_id"] == tr["id"]]
        if st and all(x.get("checked_in") for x in st):
            complete_trips += 1
    if complete_trips >= 5:
        b = await _award_badge(user_id, "veteran", trip_id); b and new_badges.append(b)

    # Chronicler: every stop in current trip has ≥1 photo
    if trip_stops:
        photos = await db.stop_photos.find({"trip_id": trip_id}, {"_id": 0, "stop_id": 1}).to_list(2000)
        stops_with_photo = set(p["stop_id"] for p in photos)
        if all(s["id"] in stops_with_photo for s in trip_stops):
            b = await _award_badge(user_id, "chronicler", trip_id); b and new_badges.append(b)

    return new_badges


class CheckInRequest(BaseModel):
    lat: Optional[float] = None
    lng: Optional[float] = None


@api_router.post("/stops/{stop_id}/checkin")
async def checkin_stop(stop_id: str, body: CheckInRequest, user: User = Depends(get_current_user)):
    stop = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    if not stop:
        raise HTTPException(status_code=404, detail="Stop not found")
    trip = await _get_accessible_trip(stop["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    await db.stops.update_one({"id": stop_id}, {"$set": {
        "checked_in": True,
        "checked_in_at": datetime.now(timezone.utc).isoformat(),
        "checked_in_lat": body.lat,
        "checked_in_lng": body.lng,
    }})
    new_badges = await _check_award_badges(user.user_id, stop["trip_id"])
    return {"ok": True, "new_badges": [b.model_dump(mode="json") for b in new_badges]}


@api_router.post("/stops/{stop_id}/uncheckin")
async def uncheckin_stop(stop_id: str, user: User = Depends(get_current_user)):
    stop = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    if not stop:
        raise HTTPException(status_code=404, detail="Stop not found")
    trip = await _get_accessible_trip(stop["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    await db.stops.update_one({"id": stop_id}, {"$set": {
        "checked_in": False, "checked_in_at": None, "checked_in_lat": None, "checked_in_lng": None,
    }})
    return {"ok": True}


@api_router.get("/badges")
async def list_badges(user: User = Depends(get_current_user)):
    docs = await db.badges.find({"user_id": user.user_id}, {"_id": 0}).sort("unlocked_at", -1).to_list(200)
    trip_ids = list({d.get("trip_id") for d in docs if d.get("trip_id")})
    trips = await db.trips.find({"id": {"$in": trip_ids}}, {"_id": 0, "id": 1, "title": 1, "destination": 1}).to_list(500)
    tmap = {t["id"]: t for t in trips}
    for d in docs:
        t = tmap.get(d.get("trip_id") or "")
        if t:
            d["trip_title"] = t.get("title")
            d["trip_destination"] = t.get("destination")
    return {"badges": docs, "definitions": BADGE_DEFINITIONS}


# ============ PHOTOS ============
@api_router.post("/stops/{stop_id}/photos")
async def upload_stop_photo(stop_id: str, file: UploadFile = File(...), user: User = Depends(get_current_user)):
    stop = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    if not stop:
        raise HTTPException(status_code=404, detail="Stop not found")
    trip = await _get_accessible_trip(stop["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    raw = await file.read()
    # compress if too large (>1.5 MB) – keep quality reasonable
    try:
        from PIL import Image
        img = Image.open(io.BytesIO(raw))
        img = img.convert("RGB")
        max_side = 1600
        if max(img.size) > max_side:
            ratio = max_side / max(img.size)
            img = img.resize((int(img.width * ratio), int(img.height * ratio)))
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=82, optimize=True)
        raw = out.getvalue()
        content_type = "image/jpeg"
    except Exception:
        content_type = file.content_type or "image/jpeg"
    b64 = base64.b64encode(raw).decode()
    ph = StopPhoto(stop_id=stop_id, trip_id=stop["trip_id"], data_base64=b64, content_type=content_type)
    d = ph.model_dump()
    d["taken_at"] = d["taken_at"].isoformat()
    await db.stop_photos.insert_one(d)
    await _check_award_badges(user.user_id, stop["trip_id"])
    return {"id": ph.id, "content_type": content_type}


@api_router.get("/stops/{stop_id}/photos")
async def list_stop_photos(stop_id: str, user: User = Depends(get_current_user)):
    stop = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    if not stop:
        return {"photos": []}
    trip = await _get_accessible_trip(stop["trip_id"], user.user_id)
    if not trip:
        return {"photos": []}
    docs = await db.stop_photos.find({"stop_id": stop_id}, {"_id": 0, "data_base64": 0}).sort("taken_at", 1).to_list(100)
    return {"photos": docs}


@api_router.get("/photos/{photo_id}/raw")
async def get_photo_raw(photo_id: str, user: User = Depends(get_current_user)):
    doc = await db.stop_photos.find_one({"id": photo_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    trip = await _get_accessible_trip(doc["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    raw = base64.b64decode(doc["data_base64"])
    return StreamingResponse(io.BytesIO(raw), media_type=doc.get("content_type", "image/jpeg"))


@api_router.delete("/photos/{photo_id}")
async def delete_photo(photo_id: str, user: User = Depends(get_current_user)):
    doc = await db.stop_photos.find_one({"id": photo_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    trip = await _get_accessible_trip(doc["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    await db.stop_photos.delete_one({"id": photo_id})
    return {"ok": True}


# ============ EXPENSES ============
async def _fx_rate(src: str, dst: str) -> float:
    """Fetch currency conversion rate (src -> dst) via exchangerate.host (free, no key)."""
    if src == dst:
        return 1.0
    try:
        async with httpx.AsyncClient(timeout=8) as http:
            r = await http.get("https://api.frankfurter.dev/v1/latest", params={"base": src, "symbols": dst})
            if r.status_code == 200:
                return float(r.json().get("rates", {}).get(dst, 1.0))
    except Exception as e:
        logging.warning(f"fx err: {e}")
    return 1.0


@api_router.get("/fx")
async def fx_rate(src: str, dst: str):
    rate = await _fx_rate(src, dst)
    return {"src": src, "dst": dst, "rate": rate}


@api_router.get("/trips/{trip_id}/expenses")
async def list_expenses(trip_id: str, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    docs = await db.expenses.find({"trip_id": trip_id}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return {"expenses": docs}


@api_router.post("/trips/{trip_id}/expenses", response_model=Expense)
async def create_expense(trip_id: str, body: ExpenseCreate, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    base = trip.get("base_currency", "EUR")
    rate = await _fx_rate(body.currency, base)
    amount_base = round(body.amount * rate, 2)
    exp = Expense(trip_id=trip_id, amount_base=amount_base,
                  added_by_user_id=user.user_id, added_by_name=user.name, **body.model_dump())
    doc = exp.model_dump()
    doc["created_at"] = doc["created_at"].isoformat()
    await db.expenses.insert_one(doc)
    return exp


@api_router.patch("/expenses/{exp_id}", response_model=Expense)
async def update_expense(exp_id: str, body: ExpenseUpdate, user: User = Depends(get_current_user)):
    exp = await db.expenses.find_one({"id": exp_id}, {"_id": 0})
    if not exp:
        raise HTTPException(status_code=404, detail="Not found")
    trip = await _get_accessible_trip(exp["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    update = {k: v for k, v in body.model_dump().items() if v is not None}
    if "amount" in update or "currency" in update:
        amount = update.get("amount", exp["amount"])
        currency = update.get("currency", exp["currency"])
        rate = await _fx_rate(currency, trip.get("base_currency", "EUR"))
        update["amount_base"] = round(amount * rate, 2)
    if update:
        await db.expenses.update_one({"id": exp_id}, {"$set": update})
    doc = await db.expenses.find_one({"id": exp_id}, {"_id": 0})
    if isinstance(doc.get("created_at"), str):
        doc["created_at"] = datetime.fromisoformat(doc["created_at"])
    return doc


@api_router.delete("/expenses/{exp_id}")
async def delete_expense(exp_id: str, user: User = Depends(get_current_user)):
    exp = await db.expenses.find_one({"id": exp_id}, {"_id": 0})
    if not exp:
        raise HTTPException(status_code=404, detail="Not found")
    trip = await _get_accessible_trip(exp["trip_id"], user.user_id)
    if not trip:
        raise HTTPException(status_code=403, detail="Forbidden")
    await db.expenses.delete_one({"id": exp_id})
    return {"ok": True}


@api_router.get("/trips/{trip_id}/budget-summary")
async def budget_summary(trip_id: str, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    exps = await db.expenses.find({"trip_id": trip_id}, {"_id": 0}).to_list(5000)
    total = sum((e.get("amount_base") or 0) for e in exps)
    by_category: Dict[str, float] = {}
    by_day: Dict[str, float] = {}
    for e in exps:
        c = e.get("category") or "other"
        by_category[c] = by_category.get(c, 0) + (e.get("amount_base") or 0)
        d = e.get("date") or f"day-{e.get('day') or 0}"
        by_day[d] = by_day.get(d, 0) + (e.get("amount_base") or 0)
    budget = trip.get("budget_target")
    pct = round((total / budget) * 100, 1) if budget else None
    # Award budget_master if done and under budget
    if budget and trip.get("end_date"):
        try:
            if date.fromisoformat(trip["end_date"]) < date.today() and total <= budget:
                await _award_badge(user.user_id, "budget_master", trip_id)
        except Exception:
            pass
    return {
        "total": round(total, 2),
        "budget": budget,
        "currency": trip.get("base_currency", "EUR"),
        "percent": pct,
        "by_category": {k: round(v, 2) for k, v in by_category.items()},
        "by_day": {k: round(v, 2) for k, v in by_day.items()},
    }


# ============ RECEIPT OCR ============
class ReceiptOCRResult(BaseModel):
    amount: Optional[float] = None
    currency: Optional[str] = None
    category: Optional[str] = None
    merchant: Optional[str] = None
    date: Optional[str] = None


@api_router.post("/trips/{trip_id}/ocr-receipt")
async def ocr_receipt(trip_id: str, file: UploadFile = File(...), user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    raw = await file.read()
    b64 = base64.b64encode(raw).decode()
    ctype = file.content_type or "image/jpeg"
    result: Dict[str, Any] = {}
    try:
        from emergentintegrations.llm.chat import UserMessage, ImageContent
        system = (
            "You extract receipt data. Return ONLY JSON: {\"amount\": float, \"currency\": 3-letter ISO (EUR/USD/GBP…), "
            "\"category\": one of ['transport','lodging','food','attractions','shopping','other'], "
            "\"merchant\": string, \"date\": \"YYYY-MM-DD\" or null}. "
            "Map: restaurants/bars/grocery→food; taxi/bus/train/flight→transport; hotel/airbnb→lodging; "
            "museum/tour/ticket→attractions; clothes/souvenirs→shopping. No markdown."
        )
        chat = await get_llm_chat(f"ocr_receipt_{uuid.uuid4().hex[:8]}", system)
        if ctype.startswith("image/"):
            img = ImageContent(image_base64=b64)
            msg = UserMessage(text="Extract receipt data.", file_contents=[img])
            resp = await chat.send_message(msg)
        else:
            resp = ""
        import json, re
        m = re.search(r"\{.*\}", resp, re.S)
        if m:
            result = json.loads(m.group(0))
    except Exception as e:
        logging.warning(f"receipt ocr err: {e}")

    # Store document to archive
    doc = Document(trip_id=trip_id, filename=file.filename or "receipt", content_type=ctype,
                   data_base64=b64, ocr_data=result, doc_type="receipt")
    d = doc.model_dump()
    d["uploaded_at"] = d["uploaded_at"].isoformat()
    await db.documents.insert_one(d)
    return {"doc_id": doc.id, **result}


# ============ ENHANCED AI SUGGESTIONS ============
class SuggestRequest(BaseModel):
    trip_id: str
    day: Optional[int] = None
    near_stop_id: Optional[str] = None
    price_levels: Optional[List[int]] = None  # [1,2] = $ & $$
    min_rating: Optional[float] = None
    types: Optional[List[str]] = None  # ['restaurant','attraction']
    max_radius_m: Optional[int] = 2000


@api_router.post("/ai/suggestions")
async def ai_suggestions(body: SuggestRequest, user: User = Depends(get_current_user)):
    """Proactive contextual suggestions. Combines AI idea gen + Google Places nearby filtering."""
    trip = await _get_accessible_trip(body.trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")

    center_lat = trip.get("destination_lat")
    center_lng = trip.get("destination_lng")
    if body.near_stop_id:
        stop = await db.stops.find_one({"id": body.near_stop_id}, {"_id": 0})
        if stop and stop.get("lat"):
            center_lat, center_lng = stop["lat"], stop["lng"]

    if not (center_lat and center_lng) or not GOOGLE_MAPS_API_KEY:
        return {"suggestions": []}

    vibe = trip.get("vibe", "adventure")
    # Low budget filter: force price_levels to ≤2 unless user explicitly allows
    if vibe == "budget" and not body.price_levels:
        body.price_levels = [1, 2]

    # Map types → Google text queries
    type_queries = body.types or (["restaurant"] if vibe == "relax" else ["tourist attraction", "restaurant"])
    suggestions = []
    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.types,places.primaryType,places.rating,places.userRatingCount,places.priceLevel,places.photos,places.editorialSummary",
    }

    async with httpx.AsyncClient(timeout=12) as http:
        for q in type_queries:
            gbody = {
                "textQuery": q,
                "maxResultCount": 8,
                "locationBias": {
                    "circle": {
                        "center": {"latitude": center_lat, "longitude": center_lng},
                        "radius": float(body.max_radius_m or 2000),
                    }
                },
            }
            try:
                r = await http.post("https://places.googleapis.com/v1/places:searchText", json=gbody, headers=headers)
                if r.status_code != 200:
                    continue
                for p in r.json().get("places", []):
                    rating = p.get("rating")
                    price_level_raw = p.get("priceLevel")  # "PRICE_LEVEL_MODERATE" etc
                    price_num = _map_price_level(price_level_raw)
                    if body.min_rating and (rating or 0) < body.min_rating:
                        continue
                    if body.price_levels and price_num and price_num not in body.price_levels:
                        continue
                    loc = p.get("location", {})
                    photos = p.get("photos") or []
                    photo_ref = photos[0].get("name") if photos else None
                    suggestions.append({
                        "place_id": p.get("id"),
                        "name": (p.get("displayName") or {}).get("text"),
                        "address": p.get("formattedAddress"),
                        "type": p.get("primaryType"),
                        "rating": rating,
                        "user_ratings_total": p.get("userRatingCount"),
                        "price_level": price_num,
                        "photo_ref": photo_ref,
                        "lat": loc.get("latitude"),
                        "lng": loc.get("longitude"),
                        "reason": (p.get("editorialSummary") or {}).get("text") or f"Consigliato: {q}",
                        "distance_m": int(haversine_km(center_lat, center_lng, loc.get("latitude"), loc.get("longitude")) * 1000) if loc.get("latitude") else None,
                    })
            except Exception as e:
                logging.warning(f"suggest err: {e}")

    # Dedup + rank by (rating desc, distance asc)
    seen = set()
    out = []
    for s in suggestions:
        k = s["place_id"]
        if not k or k in seen:
            continue
        seen.add(k)
        out.append(s)
    out.sort(key=lambda s: (-(s.get("rating") or 0), s.get("distance_m") or 9999))
    return {"suggestions": out[:9]}


def _map_price_level(level: Optional[str]) -> Optional[int]:
    if not level:
        return None
    mp = {
        "PRICE_LEVEL_FREE": 1,
        "PRICE_LEVEL_INEXPENSIVE": 1,
        "PRICE_LEVEL_MODERATE": 2,
        "PRICE_LEVEL_EXPENSIVE": 3,
        "PRICE_LEVEL_VERY_EXPENSIVE": 4,
    }
    return mp.get(level)


# ============ TRAVEL DIARY PDF ============
@api_router.get("/trips/{trip_id}/diary")
async def export_travel_diary(trip_id: str, user: User = Depends(get_current_user)):
    """Rich 'travel diary' PDF with cover, day-by-day visits (with photos + notes),
    budget summary and unlocked badges. Celebrates the completed trip."""
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    stops = await db.stops.find({"trip_id": trip_id}, {"_id": 0}).sort([("day", 1), ("order", 1)]).to_list(2000)
    photos = await db.stop_photos.find({"trip_id": trip_id}, {"_id": 0}).to_list(5000)
    photos_by_stop: Dict[str, list] = {}
    for p in photos:
        photos_by_stop.setdefault(p["stop_id"], []).append(p)
    expenses = await db.expenses.find({"trip_id": trip_id}, {"_id": 0}).to_list(5000)
    badges = await db.badges.find({"user_id": user.user_id, "trip_id": trip_id}, {"_id": 0}).sort("unlocked_at", 1).to_list(200)

    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import cm
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, Image as RLImage, KeepTogether

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, topMargin=1.8 * cm, bottomMargin=1.8 * cm,
                            leftMargin=2 * cm, rightMargin=2 * cm)
    styles = getSampleStyleSheet()
    cover_title = ParagraphStyle("ct", parent=styles["Title"], fontSize=44, leading=48,
                                 textColor=colors.HexColor("#1A1A1A"), alignment=TA_CENTER, spaceAfter=8)
    cover_sub = ParagraphStyle("cs", parent=styles["Normal"], fontSize=14, leading=18,
                               textColor=colors.HexColor("#6B5D52"), alignment=TA_CENTER, spaceAfter=4)
    h1 = ParagraphStyle("h1", parent=styles["Heading1"], fontSize=28, leading=32,
                        textColor=colors.HexColor("#D87A5B"), spaceBefore=8, spaceAfter=10)
    h2 = ParagraphStyle("h2", parent=styles["Heading2"], fontSize=16, leading=20,
                        textColor=colors.HexColor("#1A1A1A"), spaceBefore=6, spaceAfter=4)
    caption = ParagraphStyle("cap", parent=styles["Normal"], fontSize=9,
                             textColor=colors.HexColor("#8B7E72"), spaceAfter=4)
    body = ParagraphStyle("body", parent=styles["BodyText"], fontSize=11, leading=15,
                          textColor=colors.HexColor("#2A2A2A"))

    elements = []

    # Cover
    elements.append(Spacer(1, 3 * cm))
    elements.append(Paragraph("DIARIO DI VIAGGIO", cover_sub))
    elements.append(Paragraph(trip["title"], cover_title))
    elements.append(Paragraph(trip.get("destination", ""), cover_sub))
    dates = f"{trip.get('start_date','?')} → {trip.get('end_date','?')}"
    elements.append(Paragraph(dates, cover_sub))
    checked_count = sum(1 for s in stops if s.get("checked_in"))
    elements.append(Spacer(1, 0.8 * cm))
    elements.append(Paragraph(
        f"{checked_count} di {len(stops)} tappe · {len(photos)} foto · {len(badges)} trofei",
        cover_sub
    ))
    elements.append(PageBreak())

    # Day-by-day narrative
    by_day: Dict[int, list] = {}
    for s in stops:
        by_day.setdefault(s["day"], []).append(s)

    for day in sorted(by_day.keys()):
        day_stops = by_day[day]
        elements.append(Paragraph(f"Giorno {day}", h1))
        for s in day_stops:
            header = f"<b>{s.get('name','')}</b>"
            if s.get("time"):
                header = f"<font color='#8B7E72'>{s['time']}</font> &nbsp;·&nbsp; " + header
            if s.get("checked_in"):
                header += " &nbsp;<font color='#6E8371'>✓ visitata</font>"
            elements.append(Paragraph(header, h2))
            meta_parts = []
            if s.get("type"):
                meta_parts.append(str(s["type"]))
            if s.get("duration_min"):
                meta_parts.append(f"{s['duration_min']} min")
            if s.get("rating"):
                meta_parts.append(f"★ {float(s['rating']):.1f}")
            if s.get("address"):
                meta_parts.append(s["address"])
            if meta_parts:
                elements.append(Paragraph(" · ".join(meta_parts), caption))
            if s.get("description"):
                elements.append(Paragraph(s["description"], body))
            if s.get("notes"):
                elements.append(Paragraph(f"<i>{s['notes']}</i>", body))

            # Photos grid (up to 3 per stop)
            sp = photos_by_stop.get(s["id"]) or []
            if sp:
                imgs = []
                for p in sp[:3]:
                    try:
                        raw = base64.b64decode(p.get("data_base64") or "")
                        if raw:
                            imgs.append(RLImage(io.BytesIO(raw), width=5.4 * cm, height=4 * cm, kind='proportional'))
                    except Exception:
                        pass
                if imgs:
                    while len(imgs) < 3:
                        imgs.append("")
                    t = Table([imgs], colWidths=[5.8 * cm] * 3)
                    t.setStyle(TableStyle([
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("LEFTPADDING", (0, 0), (-1, -1), 2),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 2),
                        ("TOPPADDING", (0, 0), (-1, -1), 4),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ]))
                    elements.append(t)
            elements.append(Spacer(1, 0.3 * cm))
        elements.append(PageBreak())

    # Budget
    if expenses:
        elements.append(Paragraph("Budget", h1))
        total = sum((e.get("amount_base") or 0) for e in expenses)
        by_cat: Dict[str, float] = {}
        for e in expenses:
            by_cat[e.get("category", "other")] = by_cat.get(e.get("category", "other"), 0) + (e.get("amount_base") or 0)
        cur = trip.get("base_currency", "EUR")
        budget_tgt = trip.get("budget_target")
        summary_lines = [f"<b>Totale speso:</b> {total:.2f} {cur}"]
        if budget_tgt:
            pct = int((total / budget_tgt) * 100) if budget_tgt else 0
            summary_lines.append(f"<b>Budget target:</b> {budget_tgt:.2f} {cur} ({pct}% utilizzato)")
        elements.append(Paragraph("<br/>".join(summary_lines), body))
        elements.append(Spacer(1, 0.3 * cm))
        cat_rows = [["Categoria", "Importo"]]
        CAT_LABEL = {"food": "Cibo", "lodging": "Alloggio", "transport": "Trasporti",
                     "attractions": "Attrazioni", "shopping": "Shopping", "other": "Altro"}
        for c, amt in sorted(by_cat.items(), key=lambda x: -x[1]):
            cat_rows.append([CAT_LABEL.get(c, c), f"{amt:.2f} {cur}"])
        ct = Table(cat_rows, colWidths=[6 * cm, 4 * cm])
        ct.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F0EFEA")),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#E5E4DF")),
            ("FONTSIZE", (0, 0), (-1, -1), 10),
            ("PADDING", (0, 0), (-1, -1), 5),
        ]))
        elements.append(ct)
        elements.append(Spacer(1, 0.5 * cm))

    # Badges
    if badges:
        elements.append(Paragraph("Trofei sbloccati", h1))
        for b in badges:
            date_str = (b.get("unlocked_at") or "")[:10]
            elements.append(Paragraph(
                f"<b>{b.get('name','')}</b> &nbsp;<font color='#8B7E72'>· {date_str}</font><br/>"
                f"<font size='9' color='#8B7E72'>{b.get('description','')}</font>",
                body
            ))
            elements.append(Spacer(1, 0.15 * cm))

    elements.append(Spacer(1, 1 * cm))
    elements.append(Paragraph(
        "<font size='9' color='#8B7E72'>Generato da Voyager · Smart Travel Planner</font>",
        caption
    ))

    doc.build(elements)
    buf.seek(0)
    # Award 'social' badge for exporting diary
    try:
        await _award_badge(user.user_id, "social", trip_id)
    except Exception:
        pass
    fname = (trip.get("title") or "diary").replace(" ", "_")
    return StreamingResponse(buf, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="{fname}_diary.pdf"'
    })


# ============ DAILY RECAP ============
@api_router.get("/trips/{trip_id}/recap/{day}")
async def daily_recap(trip_id: str, day: int, user: User = Depends(get_current_user)):
    trip = await _get_accessible_trip(trip_id, user.user_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    stops = await db.stops.find({"trip_id": trip_id, "day": day}, {"_id": 0}).sort("order", 1).to_list(500)
    photos = await db.stop_photos.find({"trip_id": trip_id, "stop_id": {"$in": [s["id"] for s in stops]}}, {"_id": 0, "data_base64": 0}).to_list(500)
    exps = await db.expenses.find({"trip_id": trip_id, "day": day}, {"_id": 0}).to_list(500)
    total_day = round(sum((e.get("amount_base") or 0) for e in exps), 2)
    completed = sum(1 for s in stops if s.get("checked_in"))
    return {
        "day": day,
        "trip_title": trip["title"],
        "destination": trip["destination"],
        "stops": stops,
        "photos": photos,
        "expenses_total": total_day,
        "currency": trip.get("base_currency", "EUR"),
        "completion": {"completed": completed, "total": len(stops)},
    }


# ============ HEALTH ============
@api_router.get("/")
async def root():
    return {"message": "Smart Travel Planner API", "ok": True}


# ============ REGISTER ============
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request, call_next):
    """Basic security headers — reduces the chance browsers/AV heuristics flag the page as phishing."""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "geolocation=(self)")
    return response

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
