import json

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from timeline.importer import import_dataset
from timeline.models import Timeline

FIXTURE = settings.BASE_DIR / "timeline" / "fixtures" / "root_data.json"
DEFAULT_TIMELINE = {
    "id": "root-timeline",
    "name": "Life Timeline",
    "slug": "root-life",
    "description": "A personal life timeline.",
}


class Command(BaseCommand):
    help = "Seed a personal timeline for the root/superuser from the real dataset."

    def add_arguments(self, parser):
        parser.add_argument("--username", type=str, default="root", help="Owner username.")
        parser.add_argument(
            "--if-empty",
            action="store_true",
            help="Only seed when the target timeline does not exist yet.",
        )

    def handle(self, *args, **options):
        user_model = get_user_model()
        try:
            owner = user_model.objects.get(username=options["username"])
        except user_model.DoesNotExist:
            raise CommandError(f"No user named '{options['username']}' exists.")

        if options["if_empty"] and Timeline.objects.filter(id=DEFAULT_TIMELINE["id"]).exists():
            self.stdout.write(f"Timeline '{DEFAULT_TIMELINE['name']}' already exists; skipping.")
            return

        with open(FIXTURE, "r", encoding="utf-8") as handle:
            data = json.load(handle)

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
                f"Seeded timeline '{timeline.name}' for '{owner.username}' with "
                f"{n_cats} categories, {n_groups} groups, {n_items} items."
            )
        )
