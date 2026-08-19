import uuid

from django.conf import settings
from django.db import models


def short_id():
    """Globally-unique string id for records created through the UI.

    Seeded records keep their natural string ids (e.g. "i1", "people-david")
    so the existing frontend rendering code needs no changes; new records get
    a compact uuid.
    """
    return uuid.uuid4().hex[:16]


PRECISION_CHOICES = [
    ("day", "Day"),
    ("month", "Month"),
    ("year", "Year"),
    ("approx", "Approximate"),
    ("unknown", "Unknown"),
]


class TimestampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Profile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile"
    )
    avatar = models.URLField(blank=True, default="")
    default_timeline = models.ForeignKey(
        "Timeline", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    def __str__(self):
        return self.user.get_username()


class Timeline(TimestampedModel):
    """A named scope (Primary Timeline, Family Archive, ...)."""

    id = models.CharField(max_length=64, primary_key=True, default=short_id, editable=False)
    name = models.CharField(max_length=200)
    slug = models.SlugField(unique=True)
    description = models.TextField(blank=True, default="")
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="owned_timelines",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    is_shared = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Category(TimestampedModel):
    """Folder-tree node shown in the left sidebar."""

    id = models.CharField(max_length=64, primary_key=True, default=short_id, editable=False)
    timeline = models.ForeignKey(Timeline, on_delete=models.CASCADE, related_name="categories")
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.CASCADE, related_name="children"
    )
    label = models.CharField(max_length=120)
    color = models.CharField(max_length=9, default="#4f8cff")
    icon = models.CharField(max_length=64, blank=True, default="fa-folder")
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "label"]
        constraints = [
            models.UniqueConstraint(
                fields=["timeline", "parent", "label"], name="uniq_category_timeline_parent_label"
            )
        ]

    def __str__(self):
        return self.label


class Group(TimestampedModel):
    """A vis-timeline swim-lane (one or more per category)."""

    id = models.CharField(max_length=64, primary_key=True, default=short_id, editable=False)
    timeline = models.ForeignKey(Timeline, on_delete=models.CASCADE, related_name="groups")
    category = models.ForeignKey(Category, on_delete=models.CASCADE, related_name="groups")
    content = models.CharField(max_length=200)
    nested_in = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="subgroups"
    )
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "content"]

    def __str__(self):
        return self.content


class Person(TimestampedModel):
    """A related person (contributor or subject) attachable to items."""

    id = models.CharField(max_length=64, primary_key=True, default=short_id, editable=False)
    timeline = models.ForeignKey(Timeline, on_delete=models.CASCADE, related_name="people")
    name = models.CharField(max_length=200)
    avatar = models.ForeignKey(
        "MediaAsset", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    birth_date = models.DateField(null=True, blank=True)
    birth_precision = models.CharField(max_length=16, choices=PRECISION_CHOICES, default="day")
    death_date = models.DateField(null=True, blank=True)
    death_precision = models.CharField(max_length=16, choices=PRECISION_CHOICES, default="day")
    notes = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Tag(TimestampedModel):
    id = models.CharField(max_length=64, primary_key=True, default=short_id, editable=False)
    timeline = models.ForeignKey(Timeline, on_delete=models.CASCADE, related_name="tags")
    label = models.CharField(max_length=120)
    color = models.CharField(max_length=9, default="#4f8cff")

    class Meta:
        ordering = ["label"]
        constraints = [
            models.UniqueConstraint(fields=["timeline", "label"], name="uniq_tag_timeline_label")
        ]

    def __str__(self):
        return self.label


class Item(TimestampedModel):
    """A timeline event. Two types: range (block) and point (marker).

    Fuzzy/open-ended dates are captured via start_precision/end_precision so
    the schema never needs retrofitting once resolution logic lands.
    """

    TYPE_CHOICES = [("range", "Range"), ("point", "Point")]

    id = models.CharField(max_length=64, primary_key=True, default=short_id, editable=False)
    timeline = models.ForeignKey(Timeline, on_delete=models.CASCADE, related_name="items")
    type = models.CharField(max_length=8, choices=TYPE_CHOICES, default="range")
    group = models.ForeignKey(
        Group, null=True, blank=True, on_delete=models.CASCADE, related_name="items"
    )
    category = models.ForeignKey(Category, on_delete=models.CASCADE, related_name="items")
    title = models.CharField(max_length=300)
    start_date = models.DateField(null=True, blank=True)
    start_precision = models.CharField(max_length=16, choices=PRECISION_CHOICES, default="day")
    end_date = models.DateField(null=True, blank=True)
    end_precision = models.CharField(max_length=16, choices=PRECISION_CHOICES, default="day")
    start_time = models.TimeField(null=True, blank=True)
    location = models.CharField(max_length=300, blank=True, default="")
    description = models.TextField(blank=True, default="")
    is_memory_marker = models.BooleanField(default=False)
    color = models.CharField(max_length=9, blank=True, default="")
    version = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    tags = models.ManyToManyField(Tag, blank=True, related_name="items")
    people = models.ManyToManyField(Person, blank=True, related_name="items")

    class Meta:
        ordering = ["start_date", "title"]

    def __str__(self):
        return self.title


class MediaAsset(models.Model):
    """A single uploaded file (or seeded remote reference)."""

    KIND_CHOICES = [
        ("image", "Image"),
        ("video", "Video"),
        ("audio", "Audio"),
        ("document", "Document"),
        ("other", "Other"),
    ]

    id = models.CharField(max_length=64, primary_key=True, default=short_id, editable=False)
    uploader = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="media"
    )
    timeline = models.ForeignKey(Timeline, on_delete=models.CASCADE, related_name="media")
    file = models.FileField(upload_to="media/%Y/%m/%d/", blank=True)
    thumbnail = models.ImageField(upload_to="media/thumbs/%Y/%m/%d/", null=True, blank=True)
    remote_url = models.URLField(blank=True, default="")
    kind = models.CharField(max_length=16, choices=KIND_CHOICES, default="other")
    original_name = models.CharField(max_length=255, blank=True, default="")
    mime_type = models.CharField(max_length=100, blank=True, default="")
    size_bytes = models.PositiveBigIntegerField(default=0)
    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    alt_text = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self):
        return self.original_name or self.id


class ItemMedia(models.Model):
    """Ordered, role-tagged link between an item and its media."""

    ROLE_CHOICES = [
        ("hero", "Hero"),
        ("gallery", "Gallery"),
        ("audio_note", "Audio Note"),
        ("video", "Video"),
    ]

    id = models.CharField(max_length=64, primary_key=True, default=short_id, editable=False)
    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="media_links")
    media = models.ForeignKey(MediaAsset, on_delete=models.CASCADE, related_name="item_links")
    role = models.CharField(max_length=16, choices=ROLE_CHOICES, default="gallery")
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "id"]
        constraints = [
            models.UniqueConstraint(fields=["item", "media"], name="uniq_item_media")
        ]

    def __str__(self):
        return f"{self.item_id} -> {self.media_id}"


class RelativeAnchor(TimestampedModel):
    """Item-to-item relative-date reference.

    Resolution logic (walking the anchor graph to compute real dates) is
    future work; the API returns the graph as stored.
    """

    RELATION_CHOICES = [
        ("before", "Before"),
        ("after", "After"),
        ("same_time_as", "Same Time As"),
    ]

    id = models.CharField(max_length=64, primary_key=True, default=short_id, editable=False)
    source_item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="relative_anchors")
    anchor_item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="anchored_by")
    relation = models.CharField(max_length=16, choices=RELATION_CHOICES, default="before")
    offset_days = models.IntegerField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["source_item", "anchor_item", "relation"], name="uniq_anchor"
            )
        ]

    def __str__(self):
        return f"{self.source_item_id} {self.relation} {self.anchor_item_id}"


from django.db.models.signals import post_save  # noqa: E402
from django.dispatch import receiver  # noqa: E402


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def create_profile(sender, instance, created, **kwargs):
    if created:
        Profile.objects.get_or_create(user=instance)
