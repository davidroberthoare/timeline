"""Reusable dataset importer.

Loads a JSON dataset shaped like the bundled fixtures (categories, groups,
items) into a given Timeline. Shared by the `seed_demo` and `seed_root`
management commands so the two never drift.
"""

from .models import Category, Group, Item, ItemMedia, MediaAsset, RelativeAnchor

# Palette used to give undifferentiated child categories distinct colors.
# Picked to stay readable with white labels on both light and dark themes.
AUTO_COLOR_PALETTE = [
    "#3b82f6",  # blue
    "#06b6d4",  # cyan
    "#10b981",  # emerald
    "#8b5cf6",  # violet
    "#f97316",  # orange
    "#ec4899",  # pink
    "#ef4444",  # red
    "#14b8a6",  # teal
    "#6366f1",  # indigo
    "#f59e0b",  # amber
    "#d946ef",  # fuchsia
    "#0ea5e9",  # sky
    "#a16207",  # amber-dark
    "#e11d48",  # rose
    "#94a3b8",  # slate
]


def _assign_category_colors(categories):
    """Ensure child categories are visually distinct.

    Many datasets set every child of a branch to the same color as the parent
    (e.g. all People are #f5a623). When a child's color equals its parent's,
    we rotate through the palette to give it its own hue. Explicitly-colored
    categories are left untouched. Root categories keep their own color.
    """
    parent_of = {c["id"]: c.get("parent_id") for c in categories}
    color_of = {c["id"]: c.get("color", "#4f8cff") for c in categories}
    used = {}

    for category in categories:
        cat_id = category["id"]
        parent_id = category.get("parent_id")
        color = category.get("color")

        if parent_id is None:
            # Root: keep as-is.
            used.setdefault(None, set()).add(color)
            continue

        parent_color = color_of.get(parent_id)
        siblings = [c for c in categories if c.get("parent_id") == parent_id]
        if color and parent_color and color != parent_color:
            # Explicitly differentiated child.
            used.setdefault(parent_id, set()).add(color)
            continue

        # Same color as parent (or missing) -> assign a distinct sibling color.
        used_colors = used.setdefault(parent_id, set())
        if parent_color:
            used_colors.add(parent_color)
        candidate = next(
            (p for p in AUTO_COLOR_PALETTE if p not in used_colors),
            parent_color or AUTO_COLOR_PALETTE[0],
        )
        used_colors.add(candidate)
        category["color"] = candidate
        color_of[cat_id] = candidate


def import_dataset(timeline, data, owner=None):
    _assign_category_colors(data["categories"])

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
