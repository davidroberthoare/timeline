from django.contrib import admin

from .models import (
    Category,
    Group,
    Item,
    ItemMedia,
    MediaAsset,
    Person,
    Profile,
    RelativeAnchor,
    Tag,
    Timeline,
)


class ItemMediaInline(admin.TabularInline):
    model = ItemMedia
    extra = 0
    autocomplete_fields = ["media"]


class RelativeAnchorInline(admin.TabularInline):
    model = RelativeAnchor
    fk_name = "source_item"
    extra = 0
    autocomplete_fields = ["anchor_item"]


@admin.register(Timeline)
class TimelineAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "is_shared", "created_at")
    search_fields = ("name", "slug")
    prepopulated_fields = {"slug": ("name",)}


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("label", "timeline", "parent", "color", "sort_order")
    list_filter = ("timeline",)
    search_fields = ("label",)
    autocomplete_fields = ["parent"]


@admin.register(Group)
class GroupAdmin(admin.ModelAdmin):
    list_display = ("content", "timeline", "category", "sort_order")
    list_filter = ("timeline",)
    search_fields = ("content",)
    autocomplete_fields = ["category"]


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = ("title", "type", "timeline", "category", "start_date", "end_date", "version")
    list_filter = ("type", "timeline")
    search_fields = ("title", "description")
    autocomplete_fields = ["category", "group", "tags", "people"]
    inlines = [ItemMediaInline, RelativeAnchorInline]
    readonly_fields = ("version", "created_at", "updated_at")


@admin.register(Person)
class PersonAdmin(admin.ModelAdmin):
    list_display = ("name", "timeline", "birth_date", "death_date")
    list_filter = ("timeline",)
    search_fields = ("name",)


@admin.register(Tag)
class TagAdmin(admin.ModelAdmin):
    list_display = ("label", "timeline", "color")
    list_filter = ("timeline",)
    search_fields = ("label",)


@admin.register(MediaAsset)
class MediaAssetAdmin(admin.ModelAdmin):
    list_display = ("id", "kind", "original_name", "timeline", "size_bytes", "created_at")
    list_filter = ("kind", "timeline")
    search_fields = ("original_name",)


@admin.register(RelativeAnchor)
class RelativeAnchorAdmin(admin.ModelAdmin):
    list_display = ("source_item", "anchor_item", "relation", "offset_days")
    autocomplete_fields = ["source_item", "anchor_item"]


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "default_timeline")
    autocomplete_fields = ["user", "default_timeline"]
