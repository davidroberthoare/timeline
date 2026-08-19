# Django Migration Plan — Memento Life-Timeline

## 1. Objective
Migrate the static POC (vanilla HTML/JS, localStorage-backed, bundled `INITIAL_DATA`) to a production-shaped, database-backed Django application: multi-user, MySQL-backed, dockerized, served locally for development and behind Apache on a Linux VPS. The frontend keeps vis-timeline and its current UI, but the data layer is swapped from bundled/localStorage JSON to authenticated `django-ninja` API calls. No-build promise is preserved (Tailwind CDN, no bundler).

## 2. Current-state assessment
| Asset | Today | Migration action |
|---|---|---|
| `index.html` | 4-pane shell (navbar, category tree, vis-timeline, detail panel) + 2 modals | Becomes a Django template extending `base.html` |
| `static/js/data.js` | `INITIAL_DATA` demo dataset (24 categories, 24 groups, 49 items) | Becomes a seed-data fixture import into MySQL |
| `static/js/app.js` | In-memory + localStorage; `loadData()`/`saveData()` are the persistence seam | Data-fetch layer swapped to API calls; UI logic kept |
| `static/css/theme.css` + `tailwind.config.js` | Dark theme, category color classes | Moved under `static/`, served via `{% static %}` |
| CDN deps | Tailwind, FontAwesome, vis-timeline 7.7.3 | Kept on CDN (no build step) |

The code comments already document the intended backend hooks (`/api/items`, `/api/categories`, `/api/media`, `/api/people`, `/api/search`, `/api/user/me`); the API contract below is built to those exact seams.

## 3. Target architecture
```
Browser (vis-timeline UI, Tailwind CDN)
        │  session-auth + fetch JSON (django-ninja)
        ▼
Apache (VPS) ── proxy /, serve /static/ and /media/ directly
        │
        ▼
gunicorn ── Django (templates + django-ninja API) ── MySQL 8
        │
        ▼
MEDIA_ROOT (local volume; swappable to object storage later)
```
- **Containerization**: `docker-compose.yml` with `db` (mysql:8) and `web` services; one Dockerfile builds the Django image. Local dev uses the same MySQL container (no SQLite detour). A `compose.prod.yml` override for the VPS (gunicorn, `collectstatic`, media/static volume mounts).
- **Config split**: `settings/base.py`, `settings/dev.py`, `settings/prod.py`; secrets via environment (`.env`, `django-environ`).
- **Templating**: Django template engine. `base.html` holds the app shell; `index.html` content becomes `templates/timeline/index.html`. All static references become `{% static %}`.

## 4. Resolved decisions
| Question | Decision |
|---|---|
| `relative_anchors` modeling | Proper **`RelativeAnchor` through-table model** (not JSONField) — the anchor-graph resolution logic is committed future work |
| Multi-user permissions | **Shared editable timeline** — all members of a timeline read/write everything; `created_by`/`updated_by` audit trail. Per-branch ownership is a later layer |
| Realtime sync | **Deferred** — Channels/WebSocket out of scope. Add `version` + `updated_at` now for optimistic locking (409 on stale writes) so a future Channels phase needs no data-layer rewrite |
| Fuzzy/open-ended dates | **Model precision now** — `start_precision`/`end_precision` enums on `Item` in the first migration, so circa/unknown dates never require retrofitting |
| API framework | django-ninja (chosen) |
| DB | MySQL 8 (chosen) |
| External sign-on | django-allauth (Google + local password) |
| Media storage | Local `MEDIA_ROOT` via Django's swappable storage backend (object storage = config change later) |
| Admin | Django admin registered for all models as a stopgap data-entry backstage |

## 5. Data model (Django models)
```
auth.User                          # built-in + allauth
Profile (OneToOne User)            # avatar, display name, default timeline

Timeline                            # the "scope" (Primary Timeline, Family Archive...)
  name, slug (unique), description, owner FK(User, null, SET_NULL),
  is_shared bool, created_at, updated_at

Category                            # folder tree
  timeline FK, parent FK(self, null), label, color(hex), icon,
  sort_order; UniqueConstraint(timeline, parent, label); timestamps

Group                               # vis-timeline swim-lane
  timeline FK, category FK, content, nested_in FK(self, null), sort_order

Person                              # related people
  timeline FK, name, avatar FK(MediaAsset, null), birth_date(+precision),
  death_date(+precision), notes, timestamps

Tag
  timeline FK, label, color; unique per timeline

Item
  timeline FK, type(range|point), group FK, category FK,
  title, start_date(null) + start_precision, end_date(null) + end_precision,
  start_time(null), location, description(TextField),
  is_memory_marker bool, color(hex, for point markers),
  version int (optimistic lock), created_by/updated_by FK(User, null, SET_NULL),
  created_at/updated_at; M2M: tags, people

MediaAsset
  uploader FK(User), file FileField(upload_to='media/%Y/%m/%d/'),
  thumbnail ImageField(null), kind(image|video|audio|document|other),
  original_name, mime_type, size_bytes, width/height(null), alt_text, created_at

ItemMedia (through)                 # ordered media per item
  item FK, media FK, role(hero|gallery|audio_note|video), sort_order

RelativeAnchor                      # the through-table for relative dates
  source_item FK(Item, related_name='relative_anchors'),
  anchor_item FK(Item, related_name='anchored_by'),
  relation(before|after|same_time_as), offset_days int null,
  UniqueConstraint(source_item, anchor_item, relation), created_at
  # graph-walking resolution logic = future work (API returns the graph as-is)
```
Precision enum: `day | month | year | approx | unknown` on each of `start`/`end`. For a range item with a known span, precision is `day`; single date uses `start` only.

Seed data: a management command (`python manage.py seed_demo`) imports `INITIAL_DATA` from `data.js` into the DB, preserving ids/colors/anchors so the demo dataset survives the migration and the UI renders identically on first run.

## 6. API contract (django-ninja)
Endpoints are session-auth protected (`django.contrib.auth` middleware; allauth handles login/logout pages at `/accounts/...`). Payloads mirror the exact shapes the frontend already consumes — the frontend's data layer swaps, not its rendering.

- `GET /api/timelines` — list scopes for the scope selector
- `GET /api/timelines/{id}/full` — one-shot: `{categories, groups, items, people, tags}` in the same structure as `INITIAL_DATA` (ISO `YYYY-MM-DD` dates, group/category by string id, `relative_anchors` arrays, `hasThumbnail`, `isMemoryMarker`, `className` derived server-side from category)
- `POST /api/items` · `GET/PATCH/DELETE /api/items/{id}` — CRUD; PATCH requires the item's current `version`, stale writes → **409 + current version**
- `POST /api/items/{id}/anchors` · `DELETE /api/anchors/{id}` — relative-anchor chips
- `POST /api/items/{id}/media` — multipart upload (validates type, generates thumbnail); `DELETE /api/media/{id}`; `GET /api/media/{id}`; `GET /api/media/{id}/thumbnail`
- `GET/POST/PATCH/DELETE /api/categories/{id}` · `/api/groups/{id}` — tree + swim-lane management (color dots, add/rename, visibility)
- `GET/POST /api/people` · `GET/PATCH/DELETE /api/people/{id}` — related-people chips
- `GET /api/tags` · `POST /api/items/{id}/tags` — context tags
- `GET /api/search?q=` — global search (items, people, categories, media)
- `GET /api/user/me` · `PATCH /api/user/settings` — avatar/profile, theme prefs
- All list endpoints support the filters the UI already implies (category, tag, type, date range) for the future filter drawer.

## 7. Media & uploads subsystem
New subsystem not present in the POC: real files + thumbnailing.
- Files land on Django's `default_storage` → local `MEDIA_ROOT` volume. Storage is backend-agnostic, so S3/MinIO is a config swap, not a code change.
- Pillow generates thumbnails (`MediaAsset.thumbnail`) on upload; the vis-timeline photo cards and detail-panel grid use thumbnail URLs.
- Unauthorized access blocked by auth-checked media views (no public `MEDIA_URL` exposure for the real files in prod).

## 8. Frontend migration path (keep the UI, swap the data layer)
1. `index.html` → `templates/base.html` + `templates/timeline/index.html`; scripts/styles via `{% static %}`.
2. New `static/js/api.js` — thin `fetch()` wrapper with session CSRF handling and `version`-aware PATCH.
3. In `app.js`: replace `loadData()`/`saveData()` (the documented seam) with `fetchTimelineFull()` on init; every mutation (`itemchanged`, Save, Delete, Duplicate, anchor add/remove, new item) calls the matching ninja endpoint and refreshes the affected DataSets. Keep all rendering/state logic unchanged.
4. Scope selector calls `GET /api/timelines`, then `GET .../full` and rebuilds DataSets.
5. Placeholder Unsplash images/hero/thumbnails replaced with real `/api/media/{id}/thumbnail` URLs once uploads land.
6. Timeline group visibility (tree checkboxes) stays client-side in-session for now; persisted per-user preset can follow via settings.

## 9. Docker & environments
- `Dockerfile` (python:3.12-slim): install requirements, `collectstatic`, run as non-root, gunicorn entrypoint.
- `docker-compose.yml`: `db` = mysql:8 (named volume, healthcheck), `web` = Django (depends_on healthy db, runs `migrate` then gunicorn or `runserver` in dev). `.env.example` for `DB_*`, `DJANGO_SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS`, allauth `GOOGLE_OAUTH2_*`.
- `compose.override.yml` (dev): bind-mount repo, `runserver --reload`; `compose.prod.yml` (VPS): gunicorn, restart policy, static/media volume.
- Static strategy: `collectstatic` into a volume; WhiteNoise as a dev/fallback option; Apache serves static+media in prod.

## 10. VPS deployment (Apache frontend)
- Apache acts as frontend: `mod_proxy` reverse-proxies the app to gunicorn (`127.0.0.1:8000`), and an Apache `Alias`/`DocumentRoot` serves `/static/` and `/media/` directly from the container volumes.
- `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, and `SECURE_*` set via prod env. Container managed by Docker Compose on the VPS (restart policies, one command to deploy).

## 11. Admin tooling
Register **all** models (Timeline, Category, Group, Item, Person, Tag, MediaAsset, ItemMedia, RelativeAnchor) in the Django admin as the stopgap backstage for categories/relationships/media while the custom UI catches up. Inline `ItemMedia` and `RelativeAnchor` under `Item`.

## 12. Testing scope
- **In scope (alpha)**: model + migration correctness; ninja API schema/serializer tests via Django test client; item CRUD with optimistic-lock 409; anchor create/delete; media upload + thumbnail generation; auth-required (401/403) coverage; `seed_demo` idempotency.
- **Explicitly deferred**: realtime sync, granular permission edge cases, load/performance testing, object-storage backend integration.

## 13. Build order
1. Scaffold Django project, settings split, docker-compose (db+web), allauth wired, healthcheck green.
2. Data models + migrations + admin + `seed_demo` command (import `INITIAL_DATA`).
3. django-ninja `/full` read endpoint; swap frontend data layer to load from API — UI renders from MySQL.
4. Item CRUD + version/409; anchor endpoints; wire Save/Delete/Duplicate/drag-resize.
5. Media upload + thumbnailing; swap placeholder images.
6. Category/group CRUD + search + people + tags endpoints; wire remaining stubs.
7. Templates/static consolidation + scope switching.
8. VPS Apache deployment pass, prod settings hardening, `collectstatic` flow.
9. Test suite + CI-style sanity script; VPS smoke test.

## 14. Out of scope this phase
Channels/WebSocket presence, granular per-branch permissions, object-storage backend, relative-date graph resolution, memory-layer ("Memories" linked layer), pagination/advanced filtering UI.
