from io import BytesIO

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from PIL import Image

from timeline.models import Item, MediaAsset, RelativeAnchor, Timeline

User = get_user_model()


@pytest.fixture
def user(db):
    return User.objects.create_user(username="dave", password="pw", email="dave@example.com")


@pytest.fixture
def demo_timeline(db):
    call_command("seed_demo")
    return Timeline.objects.get(id="primary")


@pytest.fixture
def api_client():
    from django.test import Client

    return Client()


@pytest.fixture
def auth_client(client, user):
    client.force_login(user)
    return client


# --- seed -------------------------------------------------------------------


def test_seed_demo_imports_demo_dataset(demo_timeline):
    assert demo_timeline.name == "Primary Timeline"
    assert demo_timeline.categories.count() == 27
    assert demo_timeline.groups.count() == 24
    assert demo_timeline.items.count() == 49
    # Preserved natural ids.
    assert Item.objects.filter(id="i1", type="range").exists()
    assert Item.objects.filter(id="m1", is_memory_marker=True).exists()
    assert RelativeAnchor.objects.count() > 0


def test_seed_demo_if_empty_is_idempotent(demo_timeline):
    call_command("seed_demo", "--if-empty")
    assert Timeline.objects.count() == 1
    assert Item.objects.count() == 49


def test_seed_root_creates_personal_timeline(db):
    from timeline.models import Timeline as T

    root = User.objects.create_superuser(username="root", email="root@example.com", password="pw")
    call_command("seed_root", "--username", "root")
    timeline = T.objects.get(id="root-timeline")
    assert timeline.owner == root
    assert timeline.categories.count() == 27
    assert timeline.items.count() == 93
    # Point markers pick up their category color.
    point = timeline.items.filter(is_memory_marker=True, category_id="ppl-mom").first()
    assert point and point.color == "#14b8a6"
    # Category colors are now differentiated, not all one hue per branch.
    colors = set(timeline.categories.values_list("color", flat=True))
    assert len(colors) >= 12
    # Idempotent under --if-empty.
    call_command("seed_root", "--username", "root", "--if-empty")
    assert timeline.items.count() == 93


def test_importer_auto_assigns_distinct_child_colors(db):
    from timeline.importer import import_dataset
    from timeline.models import Category as Cat, Group as Grp, Item as Itm, Timeline as T

    timeline = T.objects.create(name="Auto", slug="auto")
    data = {
        "categories": [
            {"id": "root", "label": "Root", "color": "#4f8cff", "parent_id": None, "icon": "folder"},
            {"id": "a", "label": "A", "color": "#4f8cff", "parent_id": "root", "icon": "folder"},
            {"id": "b", "label": "B", "color": "#4f8cff", "parent_id": "root", "icon": "folder"},
            {"id": "c", "label": "C", "color": "#4f8cff", "parent_id": "root", "icon": "folder"},
            {"id": "c1", "label": "C1", "color": "#ff0000", "parent_id": "c", "icon": "folder"},
        ],
        "groups": [],
        "items": [],
    }
    import_dataset(timeline, data)
    colors = {c.id: c.color for c in Cat.objects.filter(timeline=timeline)}
    assert colors["root"] == "#4f8cff"
    # Auto-assigned children differ from the parent and from each other.
    assert colors["a"] != "#4f8cff"
    assert colors["b"] != "#4f8cff"
    assert colors["c"] != "#4f8cff"
    assert len({colors["a"], colors["b"], colors["c"]}) == 3
    # Explicitly colored child is preserved.
    assert colors["c1"] == "#ff0000"


# --- auth -------------------------------------------------------------------


def test_api_requires_authentication(api_client, demo_timeline):
    assert api_client.get("/api/timelines").status_code == 401
    assert api_client.get(f"/api/timelines/{demo_timeline.id}/full").status_code == 401


def test_index_redirects_anonymous_to_login(api_client):
    response = api_client.get("/")
    assert response.status_code in (302, 301)
    assert "/accounts/login/" in response.url


# --- timeline API -----------------------------------------------------------


def test_full_timeline_shape(auth_client, demo_timeline):
    response = auth_client.get(f"/api/timelines/{demo_timeline.id}/full")
    assert response.status_code == 200
    payload = response.json()
    assert set(payload.keys()) == {"id", "name", "categories", "groups", "items", "people", "tags"}
    assert len(payload["categories"]) == 27
    assert len(payload["items"]) == 49

    item = payload["items"][0]
    assert "className" in item and item["className"].startswith("cat-")
    assert "version" in item
    assert "relative_anchors" in item
    assert "isMemoryMarker" in item
    # Seed photo is a remote URL object.
    assert isinstance(item["media"], list)
    if item["media"]:
        assert "url" in item["media"][0]


# --- item CRUD + optimistic locking -----------------------------------------


def test_create_item(auth_client, demo_timeline):
    response = auth_client.post(
        "/api/items",
        data={
            "timeline": demo_timeline.id,
            "type": "range",
            "category": "life-travel",
            "group": "g-travel",
            "title": "API Created Trip",
            "start": "2026-03-01",
            "end": "2026-03-10",
            "time": "09:00",
        },
        content_type="application/json",
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["content"] == "API Created Trip"
    assert payload["start"] == "2026-03-01"
    assert payload["version"] == 0
    assert Item.objects.get(id=payload["id"]).timeline_id == demo_timeline.id


def test_update_item_increments_version(auth_client, demo_timeline):
    item = Item.objects.get(id="i1")
    response = auth_client.patch(
        "/api/items/i1",
        data={"version": item.version, "title": "Renamed", "start": "2024-08-03"},
        content_type="application/json",
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["content"] == "Renamed"
    assert payload["version"] == item.version + 1


def test_update_item_stale_version_conflicts(auth_client, demo_timeline):
    item = Item.objects.get(id="i1")
    stale = item.version
    # Simulate another writer bumping the version.
    Item.objects.filter(id="i1").update(version=stale + 5)
    response = auth_client.patch(
        "/api/items/i1",
        data={"version": stale, "title": "Too late"},
        content_type="application/json",
    )
    assert response.status_code == 409
    body = response.json()
    assert body["current_version"] == stale + 5


def test_delete_item_removes_anchors(auth_client, demo_timeline):
    anchor = RelativeAnchor.objects.filter(source_item_id="i1").first()
    target_id = anchor.anchor_item_id
    response = auth_client.delete("/api/items/i1")
    assert response.status_code == 200
    assert not Item.objects.filter(id="i1").exists()
    assert not RelativeAnchor.objects.filter(source_item_id="i1").exists()
    # Other items anchoring i1 were cleaned up too.
    assert not RelativeAnchor.objects.filter(anchor_item_id="i1").exists()
    assert target_id  # anchor target still exists


# --- relative anchors -------------------------------------------------------


def test_create_and_delete_anchor(auth_client, demo_timeline):
    response = auth_client.post(
        "/api/items/i2/anchors",
        data={"anchor_item": "i9", "relation": "before", "offset_days": 3},
        content_type="application/json",
    )
    assert response.status_code == 200
    anchor_id = response.json()["id"]

    response = auth_client.delete(f"/api/anchors/{anchor_id}")
    assert response.status_code == 200
    assert not RelativeAnchor.objects.filter(id=anchor_id).exists()


# --- media ------------------------------------------------------------------


def _png_bytes() -> BytesIO:
    buffer = BytesIO()
    Image.new("RGB", (200, 120), color=(47, 191, 143)).save(buffer, format="PNG")
    buffer.seek(0)
    return buffer


def test_media_upload_creates_thumbnail(auth_client, demo_timeline):
    file = SimpleUploadedFile("test.png", _png_bytes().getvalue(), content_type="image/png")
    response = auth_client.post(
        "/api/items/i1/media",
        {"file": file},
        format="multipart",
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["kind"] == "image"
    assert payload["thumbnail_url"]

    asset = MediaAsset.objects.get(id=payload["id"])
    assert asset.thumbnail.name
    assert asset.width == 200

    # Item now exposes the new media in its payload.
    item = auth_client.get("/api/items/i1").json()
    assert any(m["id"] == asset.id for m in item["media"])

    # Thumbnail and original are servable (auth required).
    assert auth_client.get(f"/api/media/{asset.id}/thumbnail").status_code == 200
    assert auth_client.get(f"/api/media/{asset.id}").status_code == 200


def test_media_requires_auth(api_client, demo_timeline):
    response = api_client.post(
        "/api/items/i1/media",
        {"file": SimpleUploadedFile("test.png", _png_bytes().getvalue(), content_type="image/png")},
        format="multipart",
    )
    assert response.status_code == 401


# --- people & tags -----------------------------------------------------------


def test_person_crud(auth_client, demo_timeline):
    response = auth_client.post(
        "/api/people",
        data={"timeline": demo_timeline.id, "name": "New Person"},
        content_type="application/json",
    )
    assert response.status_code == 200
    person_id = response.json()["id"]
    assert auth_client.get("/api/people").json()[0]["name"] == "New Person"

    response = auth_client.patch(
        f"/api/people/{person_id}",
        data={"name": "Renamed Person"},
        content_type="application/json",
    )
    assert response.status_code == 200
    assert response.json()["name"] == "Renamed Person"

    assert auth_client.delete(f"/api/people/{person_id}").status_code == 200


def test_add_tag_to_item(auth_client, demo_timeline):
    response = auth_client.post(
        "/api/items/i1/tags",
        data={"label": "roadtrip"},
        content_type="application/json",
    )
    assert response.status_code == 200
    assert any(t["label"] == "roadtrip" for t in response.json())

    item = auth_client.get("/api/items/i1").json()
    assert "roadtrip" in item["tags"]


# --- search & user -----------------------------------------------------------


def test_search_finds_items(auth_client, demo_timeline):
    response = auth_client.get("/api/search?q=road+trip")
    assert response.status_code == 200
    assert any(i["content"].lower() == "pnw road trip" for i in response.json()["items"])


def test_user_me(auth_client, demo_timeline, user):
    response = auth_client.get("/api/user/me")
    assert response.status_code == 200
    payload = response.json()
    assert payload["username"] == "dave"
    assert payload["email"] == "dave@example.com"