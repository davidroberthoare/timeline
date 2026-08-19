from typing import List, Optional

from ninja import Schema


class CategoryOut(Schema):
    id: str
    label: str
    color: str
    parent_id: Optional[str] = None
    icon: str = "fa-folder"


class GroupOut(Schema):
    id: str
    content: str
    category_id: Optional[str] = None


class MediaOut(Schema):
    id: str
    url: str
    thumbnail_url: Optional[str] = None
    kind: str


class AnchorOut(Schema):
    id: str
    anchor_item_id: str
    relation: str
    offset_days: Optional[int] = None


class PersonOut(Schema):
    id: str
    name: str
    avatar_url: Optional[str] = None


class ItemOut(Schema):
    id: str
    group: Optional[str] = None
    type: str
    start: Optional[str] = None
    end: Optional[str] = None
    content: str
    category_id: str
    className: str
    location: str = ""
    description: str = ""
    media: List[MediaOut] = []
    hasThumbnail: bool = False
    relative_anchors: List[AnchorOut] = []
    tags: List[str] = []
    people: List[PersonOut] = []
    isMemoryMarker: bool = False
    color: str = ""
    time: Optional[str] = None
    start_precision: str = "day"
    end_precision: Optional[str] = None
    version: int = 0


class TagOut(Schema):
    id: str
    label: str
    color: str


class TimelineOut(Schema):
    id: str
    name: str
    slug: str
    description: str = ""


class FullTimelineOut(Schema):
    id: str
    name: str
    categories: List[CategoryOut]
    groups: List[GroupOut]
    items: List[ItemOut]
    people: List[PersonOut]
    tags: List[TagOut]


class UserMeOut(Schema):
    id: str
    username: str
    email: str
    avatar: str = ""
    default_timeline: Optional[str] = None


# --- Input schemas ---------------------------------------------------------


class ItemCreateIn(Schema):
    timeline: str
    type: str = "range"
    group: Optional[str] = None
    category: str
    title: str
    start: Optional[str] = None
    end: Optional[str] = None
    time: Optional[str] = None
    location: str = ""
    description: str = ""
    color: str = ""
    is_memory_marker: bool = False


class ItemUpdateIn(Schema):
    version: int
    type: Optional[str] = None
    group: Optional[str] = None
    category: Optional[str] = None
    title: Optional[str] = None
    start: Optional[str] = None
    end: Optional[str] = None
    time: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    is_memory_marker: Optional[bool] = None


class AnchorCreateIn(Schema):
    anchor_item: str
    relation: str = "before"
    offset_days: Optional[int] = 0


class CategoryCreateIn(Schema):
    timeline: str
    parent: Optional[str] = None
    label: str
    color: str = "#4f8cff"
    icon: str = "fa-folder"


class CategoryUpdateIn(Schema):
    label: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None


class GroupCreateIn(Schema):
    timeline: str
    category: str
    content: str


class GroupUpdateIn(Schema):
    content: Optional[str] = None
    category: Optional[str] = None


class PersonCreateIn(Schema):
    timeline: str
    name: str
    notes: str = ""


class PersonUpdateIn(Schema):
    name: Optional[str] = None
    notes: Optional[str] = None


class TagCreateIn(Schema):
    label: str
    color: str = "#4f8cff"
