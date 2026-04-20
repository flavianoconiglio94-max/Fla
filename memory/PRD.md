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

## Backlog (P0 / P1 / P2)
- **P0** – none currently blocking; MVP complete end-to-end.
- **P1**
  - Frontend e2e testing pass (Playwright via testing_agent)
  - Offline PWA / service worker for true offline mode
  - Dark mode toggle (CSS already present)
- **P2**
  - Split server.py into routers (auth/trips/ai/ocr)
  - GridFS for large documents
  - Swap in Google Places / Mapbox when user provides keys
  - Share trip via public URL / invite collaborators
  - Real Google rating via Places API (optional key)
  - Budget tracking + receipts OCR
  - Itinerary templates marketplace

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
