"""Reusable dataset importer.

Loads a JSON dataset shaped like the bundled fixtures (categories, groups,
items) into a given Timeline. Shared by the `seed_demo` and `seed_root`
management commands so the two never drift.
"""

from .models import Category, Group, Item, ItemMedia, MediaAsset, RelativeAnchor


def import_dataset(timeline, data, owner=None):
    categories = {}
    for raw in data["categories"]:
        category, _ = Category.objects.update_or_create(
            id=raw["id"],
            defaults={
                "timeline": timeline,
                "parent_id": raw.get("parent_id"),
                "label": raw["label"],
                "color": raw.get("color", "#4f8cff"),
                "icon": raw.get("icon", "fa-folder"),
            },
        )
        categories[category.id] = category

    groups = {}
    for raw in data["groups"]:
        group, _ = Group.objects.update_or_create(
            id=raw["id"],
            defaults={
                "timeline": timeline,
                "category_id": raw.get("category_id"),
                "content": raw["content"],
            },
        )
        groups[group.id] = group

    items = {}
    for raw in data["items"]:
        is_point = raw.get("type") == "point" or bool(raw.get("isMemoryMarker"))
        category = categories.get(raw.get("category_id"))
        # Point markers take their category color when none is given, so the
        # memory-marker circles render with the right category color.
        color = raw.get("color") or (category.color if is_point and category else "")
        item, _ = Item.objects.update_or_create(
            id=raw["id"],
            defaults={
                "timeline": timeline,
                "type": raw.get("type", "point" if is_point else "range"),
                "group_id": raw.get("group"),
                "category_id": raw.get("category_id"),
                "title": raw.get("content", ""),
                "start_date": raw.get("start") or None,
                "end_date": raw.get("end") or None,
                "start_time": raw.get("time") or None,
                "location": raw.get("location") or "",
                "description": raw.get("description") or "",
                "is_memory_marker": bool(is_point),
                "color": color,
                "created_by": owner,
                "updated_by": owner,
            },
        )
        items[item.id] = item

    # Media (seeded as remote URLs so the demo renders its thumbnails).
    for raw in data["items"]:
        item = items.get(raw["id"])
        if not item:
            continue
        for media_url in raw.get("media", []):
            asset, _ = MediaAsset.objects.get_or_create(
                remote_url=media_url,
                defaults={
                    "timeline": timeline,
                    "kind": "image",
                    "original_name": "Demo photo",
                    "uploader": owner,
                },
            )
            ItemMedia.objects.get_or_create(item=item, media=asset, defaults={"role": "hero"})

    # Relative anchors.
    for raw in data["items"]:
        source = items.get(raw["id"])
        if not source:
            continue
        for anchor in raw.get("relative_anchors", []):
            target = items.get(anchor.get("anchor_item_id"))
            if not target or anchor.get("anchor_item_id") == source.id:
                continue
            RelativeAnchor.objects.get_or_create(
                source_item=source,
                anchor_item=target,
                relation=anchor.get("relation", "before"),
                defaults={"offset_days": anchor.get("offset_days")},
            )

    return len(categories), len(groups), len(items)
