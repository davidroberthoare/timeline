import json

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from timeline.models import (
    Category,
    Group,
    Item,
    ItemMedia,
    MediaAsset,
    RelativeAnchor,
    Timeline,
)

FIXTURE = settings.BASE_DIR / "timeline" / "fixtures" / "demo_data.json"
DEFAULT_TIMELINE = {
    "id": "primary",
    "name": "Primary Timeline",
    "slug": "primary-timeline",
    "description": "The main shared life timeline.",
}


class Command(BaseCommand):
    help = "Seed the database with the bundled demo dataset."

    def add_arguments(self, parser):
        parser.add_argument(
            "--if-empty",
            action="store_true",
            help="Only seed when no timelines exist yet.",
        )

    def handle(self, *args, **options):
        if options["if_empty"] and Timeline.objects.exists():
            self.stdout.write("Timelines already exist; skipping seed.")
            return

        with open(FIXTURE, "r", encoding="utf-8") as handle:
            data = json.load(handle)

        owner = None
        user_model = get_user_model()
        if user_model.objects.exists():
            owner = user_model.objects.first()

        timeline, _ = Timeline.objects.update_or_create(
            id=DEFAULT_TIMELINE["id"],
            defaults={
                "name": DEFAULT_TIMELINE["name"],
                "slug": DEFAULT_TIMELINE["slug"],
                "description": DEFAULT_TIMELINE["description"],
                "owner": owner,
                "created_by": owner,
            },
        )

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
            is_point = raw.get("type") == "point" or raw.get("isMemoryMarker")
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
                    "location": raw.get("location", ""),
                    "description": raw.get("description", ""),
                    "is_memory_marker": bool(is_point),
                    "color": raw.get("color", ""),
                    "created_by": owner,
                    "updated_by": owner,
                },
            )
            items[item.id] = item

        # Media (seeded as remote URLs so the demo renders its thumbnails).
        for item_id, raw in zip((i["id"] for i in data["items"]), data["items"]):
            item = items.get(item_id)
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
        for item_id, raw in zip((i["id"] for i in data["items"]), data["items"]):
            source = items.get(item_id)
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

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded timeline '{timeline.name}' with "
                f"{len(categories)} categories, {len(groups)} groups, {len(items)} items."
            )
        )
