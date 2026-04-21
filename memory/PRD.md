# Smart Travel Planner – PRD

## Original Problem Statement
Build a **Smart Travel Planner** (Italian spec) that manages multiple itineraries with drag-drop stops, interactive map, multi-modal travel times, AI descriptions/photos/ratings, Vibe-based recommendations, OCR document archive, Apple-style weather, conflict detection, route optimization, and PDF export. Users selected: GPT-5.2 (Emergent LLM Key), Emergent Google Auth, and a 100% keyless stack (OSRM, Nominatim, Open-Meteo, Wikipedia).

## Architecture
- **Backend**: FastAPI + MongoDB + `emergentintegrations` (GPT-5.2) + `pypdf` + `reportlab`
- **Frontend**: React + Tailwind + Shadcn UI + Leaflet + dnd-kit + Fraunces/Geist fonts
- **Auth**: Emergent Google Auth (cookie + Bearer fallback)
- **External (keyless)**: OSRM, Nominatim, Open-Meteo (current+forecast+historical archive), Wikipedia REST

## Core Requirements (Static)
1. Multi-trip dashboard with Vibe categorization (adventure/relax/budget/luxury)
2. Trip Home with tabs: Itinerary | Map | Weather | Documents
3. Day-based itinerary with drag-drop reordering (dnd-kit)
4. Multi-modal travel times: walk/bike/car/moto (OSRM), transit/plane via Google Maps external redirect
5. Nearest-neighbor route optimization + time conflict detection
6. AI: description + photo (Wikipedia), rating estimation, Vibe-based "Next Stop" suggestions
7. OCR archive: upload PDF/image of flight or hotel booking → extract structured JSON → auto-create stop
8. Apple Weather-style module with historical estimate (same dates last year)
9. PDF export of full itinerary

## User Personas
- **Leisure traveller**: plans weekend/weekly trips with Vibe
- **Frequent flyer**: uploads tickets, lets OCR fill the itinerary
- **Adventure planner**: manages many multi-day trips, uses optimize + weather

## Implemented (Feb 2026)
- [x] Emergent Google Auth flow (AuthCallback, ProtectedRoute, AuthProvider)
- [x] MongoDB models: users, user_sessions, trips, stops, documents
- [x] CRUD: trips, stops, documents (with _id projection excluded)
- [x] Drag-drop reorder endpoint + dnd-kit frontend
- [x] Nearest-neighbor optimize by day
- [x] OSRM multi-modal routing + Google Maps external redirect for transit/plane
- [x] Conflict detection based on preferred_transport + time gap
- [x] Nominatim place search + Wikipedia description/photo
- [x] GPT-5.2 AI: describe, rating (JSON), next-stop (Vibe aware)
- [x] OCR via GPT-5.2 vision (images) + PDF text extraction + structured flight/hotel JSON
- [x] Apply-OCR endpoint creates stops from flight/hotel docs
- [x] Apple-style weather card with dynamic gradients per condition + historical last-year estimate
- [x] Interactive Leaflet map with numbered markers + dashed polyline route
- [x] PDF export via reportlab
- [x] Premium UI: Fraunces display serif + Geist body + JetBrains Mono, terracotta/ocean/sand palette, glassmorphism
- [x] Testing: 30/30 backend tests passing (pytest)
- [x] **Italian localization** of the full UI
- [x] **Google Maps Platform** (Places Text Search, Details, Directions w/ transit, Photos) with user-provided API key
- [x] Ripple-effect time recalculation on drag-drop (uses duration_min + Google travel time)
- [x] 5-minute `step` on all time pickers, Shadcn AlertDialog confirmations for destructive actions
- [x] PDF export polished (uses inline images, proper spacing)

## Implemented (Apr 2026 – Check-in / Badges / Budget / Photo Log)
- [x] Stop Check-in: `POST /api/stops/{id}/checkin` (+ geolocation) / `uncheckin`. UI: inline green ✓ button, "Visitata" label, auto-open of contextual suggestions after check-in.
- [x] Gamification: 10 Italian badge definitions, auto-awarded on check-in patterns (first checkin, urban_explorer, gourmet, night_owl, day_complete, trip_complete, budget_master, photographer, planner, optimizer). `GET /api/badges`. Navbar trophy button + dropdown opens `BadgesModal`.
- [x] Contextual AI Suggestions (`POST /api/ai/suggestions`): filters by type / price / rating / radius, geographically centered on the checked-in stop, uses Google Places Nearby + vibe-aware filters (budget vibe forces price ≤ $$). Inline panel under checked-in stops with 1-click "Aggiungi".
- [x] Budget & Expenses: `GET/POST/PATCH/DELETE /api/expenses`, `GET /api/trips/{id}/budget-summary`. Multi-currency with frankfurter.dev FX conversion to trip `base_currency`. Categories: cibo/alloggio/trasporti/attrazioni/shopping/altro. Pie chart (recharts), by-day totals, budget bar with warn/over states. Dedicated "Spese" tab.
- [x] Photo Log / Diario Fotografico: `POST /api/stops/{id}/photos` (Pillow resize + JPEG compress), `GET /api/stops/{id}/photos`, `GET /api/photos/{id}/raw`, `DELETE /api/photos/{id}`. UI grid in StopDetailDrawer with camera upload + hover delete.
- [x] Stop `duration_min` surfaced in itinerary row with hourglass icon
- [x] Frontend E2E tested 100% (iteration_2.json) — all 9 flows pass

## Implemented (Apr 2026 – Diary / Tighter scheduling / Badges v2)
- [x] **NewTrip**: `budget_target` + `base_currency` selectors at trip creation (NewTrip.jsx step 2)
- [x] **Recalc times v2**: CEIL on Google travel seconds + configurable `buffer_min` param (clamped 0..10, default 5 → "tight but no conflicts"). `_add_minutes` now rounds UP. Post-optimize conflict count = 0.
- [x] **Travel Diary PDF** (`GET /api/trips/{id}/diary`): cover page + day-by-day narrative with inline stop photos + notes + ratings, budget summary table with category breakdown, list of unlocked badges with timestamps. Uses reportlab + Pillow. Button "Diario" in TripHome.
- [x] **Gamification v2**: 17 badges total. Added `early_bird` (check-in <08:00), `streaker` (3 consecutive check-in days), `marathon` (5+ check-ins in single day), `globetrotter` (check-ins in 3 different trips), `chronicler` (photo on every stop of a trip), `social` (export diary), `veteran` (5 completed trips).
- [x] **"Completa tappa" explicit button** alongside numbered circle (ItineraryView SortableStop) — clearer UX than relying on tap-the-circle gesture.
- [x] Optimizer badge awarded on `POST /trips/{id}/stops/optimize`; Social badge awarded on diary export
- [x] Iteration 3 tests: backend 6/6 + frontend 5/5 = 100% pass

## Implemented (Apr 2026 – Collaboration / Trophies Dashboard / Progress / Buffer)
- [x] **Trip Collaboration** (owner + collaborators model):
  - Trip has `collaborator_user_ids: List[str]` and `invite_tokens: List[dict]`.
  - New endpoints: `POST /trips/{id}/invites` (owner generates token + optional email), `POST /trips/{id}/accept-invite?token=X`, `GET /trips/{id}/collaborators`, `DELETE /trips/{id}/collaborators/{uid}`, `DELETE /trips/{id}/invites/{token}`, `POST /trips/{id}/leave`.
  - Access control: 31 `find_one` calls bulk-rewritten via helper `_get_accessible_trip(trip_id, user_id)` that matches `user_id == owner OR user_id IN collaborator_user_ids`. Owner-only for delete, invite, remove, revoke.
  - Dashboard `/trips` now returns shared-with-me too. Dashboard cards show "Condiviso" badge.
  - `/trip/:id/join?token=X` page: auto-accepts for logged-in invitee.
- [x] **SendGrid email invites**: `_send_invite_email()` uses `SENDGRID_API_KEY` + `SENDER_EMAIL` if configured. Best-effort — if key missing, `email_sent: false` is returned and the owner can still share the link manually. Italian HTML email template.
- [x] **Expenses stamped with author** (`added_by_user_id` + `added_by_name`) — visible in the expense row.
- [x] **Trophies Dashboard page** `/trofei`: badges grouped by trip (with date), locked badges section, total count "X di Y sbloccati". Navbar dropdown link "La mia vetrina".
- [x] **Sticky Trip Progress widget** (`TripProgress.jsx`): shown under hero with tappe done/total + animated bar + trofei count (clickable → modal) + budget total/target.
- [x] **Buffer slider** 0-10 min in ItineraryView controls (persisted in `localStorage`), passed as `buffer_min` query param to recalc-times. Clamped server-side.
- [x] **Badges enrichment**: `/api/badges` returns `trip_title` + `trip_destination` per badge.
- [x] Iteration 4 tests: backend 21/21 + frontend 8/8 = 100% pass

## Backlog (P0 / P1 / P2)
- **P0** – none currently blocking.
- **P1**
  - SendGrid production setup: user must add `SENDGRID_API_KEY` + `SENDER_EMAIL` to `backend/.env` for real email sending (currently graceful fallback returns link only).
  - Activity timeline of collaborators (who did what & when)
  - Push notifications when collaborator adds/edits a stop
  - Offline PWA / service worker
  - Dark mode toggle (CSS already present)
- **P2**
  - Refactor `server.py` (>2300 lines) into routers (auth/trips/ai/docs/expenses/photos/badges/collab)
  - GridFS for large documents / photos
  - Public read-only trip link (share without invite/join)
  - Itinerary templates marketplace
  - Re-enable Receipt OCR (currently disabled per user request Apr 2026)

## API Surface (selected)
- `POST /api/auth/session`, `GET /api/auth/me`, `POST /api/auth/logout`
- `GET/POST /api/trips`, `GET/PATCH/DELETE /api/trips/{id}`, `GET /api/trips/{id}/export`
- `GET/POST /api/trips/{id}/stops`, `PATCH/DELETE /api/stops/{id}`
- `POST /api/trips/{id}/stops/reorder`, `POST /api/trips/{id}/stops/optimize?day=N`
- `GET /api/trips/{id}/conflicts`
- `POST /api/routing/times`
- `GET /api/places/search`, `GET /api/places/wiki`
- `GET /api/weather`
- `POST /api/ai/describe`, `POST /api/ai/rating`, `POST /api/ai/next-stop`
- `POST /api/trips/{id}/documents/upload`, `POST /api/trips/{id}/documents/apply`, `GET /api/trips/{id}/documents`, `GET /api/documents/{id}/raw`, `DELETE /api/documents/{id}`

## Next Tasks
1. Run frontend e2e with testing_agent (drag-drop, map render, OCR upload, auth redirect)
2. Add dark-mode toggle in Navbar
3. Offline caching strategy
