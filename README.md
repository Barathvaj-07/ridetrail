# RideTrail — Motorcycle Sightseeing, Social Community & Route Companion

RideTrail is a responsive, mobile-first travel companion for motorcycle riders. It combines a solar-aware Light/Dark/Auto cockpit, a time-based sightseeing planner powered by Overpass + Wikipedia + Open-Meteo, 3-way routing via OpenRouteService/OSRM, and a real-time rider community with posts, reviews, Socket.IO direct & crew messaging, and "Don't miss this" trip co-editing.

## What's Integrated

- **Auto Solar Theme (`SunCalc`)**: Light, Dark, and **Auto** (default for new users). Automatically computes local sunrise and sunset from GPS coordinates (falling back to planner start location, then 06:00–18:00 device clock, then `prefers-color-scheme`), switches map tiles (`OSM`/`CARTO`/`MapTiler`/`Mapbox`), applies a 30-minute smooth transition window at dawn/dusk, and displays `Auto · Day` / `Auto · Night` with next switch time in the navbar.
- **Maps (`@vis.gl/react-google-maps` + `react-leaflet` Hybrid)**: Automatically uses **Google Maps** (`AdvancedMarker`, `Pin`, Light/Dark `colorScheme` synced with Auto theme) when `VITE_GOOGLE_MAPS_API_KEY` + `VITE_GOOGLE_MAP_ID` are set, and falls back to **Leaflet + OpenStreetMap** (`leaflet.markercluster`, GPS accuracy circle, fullscreen toggle, MapTiler/Mapbox optional tiles) when blank.
- **Geocoding & Places (Hybrid)**: Uses **Google Places API (New)** (`useNearbyPlaces` with minimal field masks) and **Google Geocoding API** when Google keys are present, falling back to **Nominatim/Photon + Overpass API + Wikipedia/Wikimedia Commons**.
- **Routing (`Google Routes TWO_WHEELER` / `OpenRouteService` / `OSRM`)**: Computes Shortest, Scenic / Twisties (`avoidHighways`), and Long Explorer (`intermediates` detours) routes with decoded polylines and turn-by-turn steps via `/api/routing/options`.
- **Weather & Daylight (`Open-Meteo`)**: Live temperature, rain probability, fog/visibility alerts, and sunset ride-safety deadlines in the Planner and Place Detail pages.
- **Social Network & Real-Time Chat (`Socket.IO` + `Multer` / `Cloudinary`)**:
  - Public profiles (`/profile/:username`) with cover/avatar, `@username`, bio, privacy (`public`/`followers`/`private`), and `showVisitedPlaces` toggle.
  - Trail Feed (`/feed`) with `Following` and `Nearby / Explore` tabs, infinite scroll, structured place reviews (rating, Pros, Cons, road condition, parking, safety tips), likes, nested replies (`/post/:id`), shares, bookmarks, report/block, profanity/spam filter, and EXIF GPS stripping on uploaded images (with opt-in toggle).
  - Real-time 1-to-1 DMs & Crew Group Chats (`/messages`) with typing indicators, unread badges, images, shared routes, and live location pins.
  - "Don't miss this" Suggestions & Shared Trips (`/suggestions`) + **Missed Nearby** panel on the Planner.

## Setup & Environment Variables

1. **Install dependencies**:
   ```bash
   npm install
   npm install --prefix server
   npm install --prefix client
   ```

2. **Configure environment variables**:
   - Copy `.env.example` to `server/.env`:
     - `JWT_SECRET` / `JWT_REFRESH_SECRET` — JWT signing keys.
     - `MONGODB_URI` *(optional)* — MongoDB Atlas/local URI. If omitted, RideTrail persists cleanly to `server/src/data/local-db.json`.
     - `ORS_API_KEY` *(optional)* — Free key from [OpenRouteService](https://openrouteservice.org/dev/#/signup). If omitted, uses public OSRM routing.
     - `GOOGLE_CLIENT_ID` *(optional, required for Google Sign-In)* — From [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
     - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` *(optional)* — Free media storage at [Cloudinary](https://cloudinary.com/users/register_free). If omitted, uploads persist to `server/uploads/`.
   - Copy `client/.env.example` to `client/.env`:
     - `VITE_GOOGLE_CLIENT_ID` *(optional)* — Must match `GOOGLE_CLIENT_ID` in `server/.env`.
     - `VITE_MAPTILER_KEY` or `VITE_MAPBOX_TOKEN` *(optional)* — Custom map tiles; falls back to OSM/CARTO.

3. **Run the app**:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API + Socket.IO: `http://localhost:5000`
   - Seeded Rider Login: `rider@ridetrail.app` / `RideTrail2026!`

## Verification & Testing Checklist

Run `npm run build` to verify the production Vite bundle, and test each integration end-to-end:
- [ ] **Map loads & themes**: Open `/planner`, toggle Light / Dark / Auto in navbar; verify `Auto · Day` or `Auto · Night` indicator and map tiles switch.
- [ ] **Geocoding search**: Type a city in Starting Location on `/planner` and verify debounced Nominatim/Photon suggestions populate.
- [ ] **Overpass + Wikipedia places**: Confirm sightseeing spots load on `/planner` and nearby mechanics/fuel load on `/nearby`.
- [ ] **Weather & Sunset alerts**: Check current weather pill and sunset deadline banner on `/planner` and `/place/:id`.
- [ ] **Three routes render**: Click **Compare Routes** -> `/routes` and confirm Shortest, Scenic, and Long routes render with polylines and turn-by-turn steps.
- [ ] **Auth & Token Refresh**: Register or log in at `/login` (or use seeded `rider@ridetrail.app`).
- [ ] **Post upload & EXIF strip**: Publish a ride post with an image & structured review on `/feed`; confirm upload progress bar completes and EXIF GPS stays stripped unless opted in.
- [ ] **Comments & Replies**: Open `/post/:id`, post a comment and a nested reply, and verify live persistence.
- [ ] **Real-time Chat**: Open `/messages`, send text / image / GPS pin / route, and verify instant Socket.IO delivery and unread badge updates.
- [ ] **Suggestions & Shared Trips**: Use **Suggest** on a place/post, then accept/save on `/suggestions` and co-edit a shared trip.
