from datetime import date, time as dt_time

from django.db.models import Q
from django.http import HttpRequest
from django.shortcuts import get_object_or_404
from ninja import File, NinjaAPI, UploadedFile
from ninja.security import django_auth

from .media_service import (
    handle_upload,
    media_file_response,
    media_out,
    thumbnail_response,
)
from .models import (
    Category,
    Group,
    Item,
    MediaAsset,
    Person,
    Profile,
    RelativeAnchor,
    Tag,
    Timeline,
)
from . import schemas

api = NinjaAPI(title="Memento Timeline API", auth=django_auth, urls_namespace="api")


def _parse_date(value):
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def _parse_time(value):
    if not value:
        return None
    try:
        return dt_time.fromisoformat(value)
    except ValueError:
        return None


def category_out(c: Category) -> dict:
    return {
        "id": c.id,
        "label": c.label,
        "color": c.color,
        "parent_id": c.parent_id,
        "icon": c.icon or "fa-folder",
    }


def group_out(g: Group) -> dict:
    return {"id": g.id, "content": g.content, "category_id": g.category_id}


def anchor_out(a: RelativeAnchor) -> dict:
    return {
        "id": a.id,
        "anchor_item_id": a.anchor_item_id,
        "relation": a.relation,
        "offset_days": a.offset_days,
    }


def item_out(item: Item) -> dict:
    media = [media_out(link.media) for link in item.media_links.select_related("media").all()]
    anchors = [anchor_out(a) for a in item.relative_anchors.all()]
    return {
        "id": item.id,
        "group": item.group_id,
        "type": item.type,
        "start": item.start_date.isoformat() if item.start_date else None,
        "end": item.end_date.isoformat() if item.end_date else None,
        "content": item.title,
        "category_id": item.category_id,
        "className": f"cat-{item.category_id}",
        "location": item.location,
        "description": item.description,
        "media": media,
        "hasThumbnail": any(m["kind"] == "image" for m in media),
        "relative_anchors": anchors,
        "tags": [t.label for t in item.tags.all().order_by("label")],
        "people": [person_out(p) for p in item.people.select_related("avatar").all()],
        "isMemoryMarker": item.is_memory_marker,
        "color": item.color,
        "time": item.start_time.strftime("%H:%M") if item.start_time else None,
        "start_precision": item.start_precision,
        "end_precision": item.end_precision if item.end_precision else None,
        "version": item.version,
    }


def person_out(p: Person) -> dict:
    avatar = None
    if p.avatar_id:
        avatar = media_out(p.avatar)["thumbnail_url"] or media_out(p.avatar)["url"]
    return {"id": p.id, "name": p.name, "avatar_url": avatar}


def tag_out(t: Tag) -> dict:
    return {"id": t.id, "label": t.label, "color": t.color}


def full_timeline_dict(timeline: Timeline) -> dict:
    return {
        "id": timeline.id,
        "name": timeline.name,
        "categories": [category_out(c) for c in timeline.categories.all()],
        "groups": [group_out(g) for g in timeline.groups.all()],
        "items": [
            item_out(i)
            for i in timeline.items.select_related("category", "group").prefetch_related(
                "media_links__media", "relative_anchors"
            )
        ],
        "people": [person_out(p) for p in timeline.people.all()],
        "tags": [tag_out(t) for t in timeline.tags.all()],
    }


# --- Timelines -------------------------------------------------------------


@api.get("/timelines", response=list[schemas.TimelineOut])
def list_timelines(request: HttpRequest):
    return Timeline.objects.all().order_by("name")


@api.get("/timelines/{timeline_id}/full", response=schemas.FullTimelineOut)
def timeline_full(request: HttpRequest, timeline_id: str):
    timeline = get_object_or_404(Timeline, id=timeline_id)
    return full_timeline_dict(timeline)


# --- Items -----------------------------------------------------------------


@api.post("/items", response=schemas.ItemOut)
def create_item(request: HttpRequest, payload: schemas.ItemCreateIn):
    timeline = get_object_or_404(Timeline, id=payload.timeline)
    category = get_object_or_404(Category, id=payload.category, timeline=timeline)
    group = None
    if payload.group:
        group = get_object_or_404(Group, id=payload.group, timeline=timeline)
    color = payload.color or category.color
    item = Item(
        timeline=timeline,
        type=payload.type,
        group=group,
        category=category,
        title=payload.title,
        start_date=_parse_date(payload.start),
        end_date=_parse_date(payload.end),
        start_time=_parse_time(payload.time),
        location=payload.location,
        description=payload.description,
        is_memory_marker=payload.is_memory_marker,
        color=color if payload.type == "point" else "",
        created_by=request.user,
        updated_by=request.user,
    )
    item.save()
    return item_out(item)


@api.get("/items/{item_id}", response=schemas.ItemOut)
def get_item(request: HttpRequest, item_id: str):
    item = get_object_or_404(Item, id=item_id)
    return item_out(item)


@api.patch("/items/{item_id}", response=schemas.ItemOut)
def update_item(request: HttpRequest, item_id: str, payload: schemas.ItemUpdateIn):
    item = get_object_or_404(Item, id=item_id)
    if payload.version != item.version:
        return api.create_response(
            request,
            {"detail": "Conflict: this item was modified by someone else.", "current_version": item.version},
            status=409,
        )
    data = payload.dict(exclude_unset=True)
    if "title" in data and data["title"] is not None:
        item.title = data["title"]
    if "type" in data and data["type"] in ("range", "point"):
        item.type = data["type"]
    if "category" in data and data["category"]:
        item.category = get_object_or_404(Category, id=data["category"], timeline=item.timeline)
    if "group" in data:
        if data["group"]:
            item.group = get_object_or_404(Group, id=data["group"], timeline=item.timeline)
        else:
            item.group = None
    if "start" in data:
        item.start_date = _parse_date(data["start"])
    if "end" in data:
        item.end_date = _parse_date(data["end"])
    if "time" in data:
        item.start_time = _parse_time(data["time"])
    if "location" in data:
        item.location = data["location"] or ""
    if "description" in data:
        item.description = data["description"] or ""
    if "color" in data:
        item.color = data["color"] or ""
    if "is_memory_marker" in data:
        item.is_memory_marker = data["is_memory_marker"]
    item.version += 1
    item.updated_by = request.user
    item.save()
    return item_out(item)


@api.delete("/items/{item_id}")
def delete_item(request: HttpRequest, item_id: str):
    item = get_object_or_404(Item, id=item_id)
    item.delete()
    return {"ok": True}


# --- Relative anchors -------------------------------------------------------


@api.post("/items/{item_id}/anchors", response=schemas.AnchorOut)
def create_anchor(request: HttpRequest, item_id: str, payload: schemas.AnchorCreateIn):
    source = get_object_or_404(Item, id=item_id)
    target = get_object_or_404(Item, id=payload.anchor_item, timeline=source.timeline)
    anchor, created = RelativeAnchor.objects.get_or_create(
        source_item=source,
        anchor_item=target,
        relation=payload.relation,
        defaults={"offset_days": payload.offset_days},
    )
    if not created and payload.offset_days is not None:
        anchor.offset_days = payload.offset_days
        anchor.save()
    return anchor_out(anchor)


@api.delete("/anchors/{anchor_id}")
def delete_anchor(request: HttpRequest, anchor_id: str):
    anchor = get_object_or_404(RelativeAnchor, id=anchor_id)
    anchor.delete()
    return {"ok": True}


# --- Media ------------------------------------------------------------------


@api.post("/items/{item_id}/media", response=schemas.MediaOut)
def upload_media(request: HttpRequest, item_id: str, file: UploadedFile = File(...)):
    item = get_object_or_404(Item, id=item_id)
    asset = handle_upload(request, item.timeline, file)
    role = "hero" if item.media_links.count() == 0 else "gallery"
    item.media_links.create(media=asset, role=role, sort_order=item.media_links.count())
    return media_out(asset)


@api.get("/media/{media_id}/thumbnail")
def media_thumbnail(request: HttpRequest, media_id: str):
    asset = get_object_or_404(MediaAsset, id=media_id)
    return thumbnail_response(asset)


@api.get("/media/{media_id}")
def media_download(request: HttpRequest, media_id: str):
    asset = get_object_or_404(MediaAsset, id=media_id)
    return media_file_response(asset)


@api.delete("/media/{media_id}")
def delete_media(request: HttpRequest, media_id: str):
    asset = get_object_or_404(MediaAsset, id=media_id)
    asset.item_links.all().delete()
    if asset.thumbnail and asset.thumbnail.name:
        asset.thumbnail.delete(save=False)
    if asset.file and asset.file.name:
        asset.file.delete(save=False)
    asset.delete()
    return {"ok": True}


# --- Categories & groups ------------------------------------------------------


@api.post("/categories", response=schemas.CategoryOut)
def create_category(request: HttpRequest, payload: schemas.CategoryCreateIn):
    timeline = get_object_or_404(Timeline, id=payload.timeline)
    parent = None
    if payload.parent:
        parent = get_object_or_404(Category, id=payload.parent, timeline=timeline)
    category = Category.objects.create(
        timeline=timeline,
        parent=parent,
        label=payload.label,
        color=payload.color,
        icon=payload.icon,
        sort_order=timeline.categories.count(),
    )
    return category_out(category)


@api.patch("/categories/{category_id}", response=schemas.CategoryOut)
def update_category(request: HttpRequest, category_id: str, payload: schemas.CategoryUpdateIn):
    category = get_object_or_404(Category, id=category_id)
    data = payload.dict(exclude_unset=True)
    for field in ("label", "color", "icon"):
        if field in data and data[field] is not None:
            setattr(category, field, data[field])
    category.save()
    return category_out(category)


@api.delete("/categories/{category_id}")
def delete_category(request: HttpRequest, category_id: str):
    category = get_object_or_404(Category, id=category_id)
    category.delete()
    return {"ok": True}


@api.post("/groups", response=schemas.GroupOut)
def create_group(request: HttpRequest, payload: schemas.GroupCreateIn):
    timeline = get_object_or_404(Timeline, id=payload.timeline)
    category = get_object_or_404(Category, id=payload.category, timeline=timeline)
    group = Group.objects.create(
        timeline=timeline, category=category, content=payload.content, sort_order=timeline.groups.count()
    )
    return group_out(group)


@api.patch("/groups/{group_id}", response=schemas.GroupOut)
def update_group(request: HttpRequest, group_id: str, payload: schemas.GroupUpdateIn):
    group = get_object_or_404(Group, id=group_id)
    data = payload.dict(exclude_unset=True)
    if "content" in data and data["content"] is not None:
        group.content = data["content"]
    if "category" in data and data["category"]:
        group.category = get_object_or_404(Category, id=data["category"], timeline=group.timeline)
    group.save()
    return group_out(group)


@api.delete("/groups/{group_id}")
def delete_group(request: HttpRequest, group_id: str):
    group = get_object_or_404(Group, id=group_id)
    group.delete()
    return {"ok": True}


# --- People & tags ------------------------------------------------------------


@api.get("/people", response=list[schemas.PersonOut])
def list_people(request: HttpRequest):
    return Person.objects.all().order_by("name")


@api.post("/people", response=schemas.PersonOut)
def create_person(request: HttpRequest, payload: schemas.PersonCreateIn):
    timeline = get_object_or_404(Timeline, id=payload.timeline)
    person = Person.objects.create(timeline=timeline, name=payload.name, notes=payload.notes)
    return person_out(person)


@api.patch("/people/{person_id}", response=schemas.PersonOut)
def update_person(request: HttpRequest, person_id: str, payload: schemas.PersonUpdateIn):
    person = get_object_or_404(Person, id=person_id)
    data = payload.dict(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        person.name = data["name"]
    if "notes" in data and data["notes"] is not None:
        person.notes = data["notes"]
    person.save()
    return person_out(person)


@api.delete("/people/{person_id}")
def delete_person(request: HttpRequest, person_id: str):
    person = get_object_or_404(Person, id=person_id)
    person.delete()
    return {"ok": True}


@api.get("/tags", response=list[schemas.TagOut])
def list_tags(request: HttpRequest):
    return Tag.objects.all().order_by("label")


@api.post("/items/{item_id}/tags", response=list[schemas.TagOut])
def add_tag_to_item(request: HttpRequest, item_id: str, payload: schemas.TagCreateIn):
    item = get_object_or_404(Item, id=item_id)
    tag, _ = Tag.objects.get_or_create(
        timeline=item.timeline, label=payload.label, defaults={"color": payload.color}
    )
    item.tags.add(tag)
    return [tag_out(t) for t in item.tags.all().order_by("label")]


# --- Search & user --------------------------------------------------------------


@api.get("/search")
def search(request: HttpRequest, q: str = ""):
    query = q.strip()
    results = {"items": [], "people": [], "categories": []}
    if query:
        results["items"] = [
            item_out(i)
            for i in Item.objects.filter(Q(title__icontains=query) | Q(description__icontains=query))[
                :20
            ]
        ]
        results["people"] = [
            person_out(p) for p in Person.objects.filter(name__icontains=query)[:20]
        ]
        results["categories"] = [
            category_out(c) for c in Category.objects.filter(label__icontains=query)[:20]
        ]
    return results


@api.get("/user/me", response=schemas.UserMeOut)
def user_me(request: HttpRequest):
    profile, _ = Profile.objects.get_or_create(user=request.user)
    return {
        "id": str(request.user.id),
        "username": request.user.username,
        "email": request.user.email or "",
        "avatar": profile.avatar,
        "default_timeline": profile.default_timeline_id,
    }
