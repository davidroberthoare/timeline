import json

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from timeline.importer import import_dataset
from timeline.models import Timeline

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

        n_cats, n_groups, n_items = import_dataset(timeline, data, owner)
        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded timeline '{timeline.name}' with "
                f"{n_cats} categories, {n_groups} groups, {n_items} items."
            )
        )
