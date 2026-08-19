from io import BytesIO

from django.core.files.base import ContentFile
from django.http import FileResponse, Http404
from PIL import Image, ImageOps

from .models import MediaAsset


def kind_for_content_type(mime: str) -> str:
    if mime.startswith("image/"):
        return "image"
    if mime.startswith("video/"):
        return "video"
    if mime.startswith("audio/"):
        return "audio"
    return "document"


def build_thumbnail(uploaded_file, mime: str, asset_id: str):
    """Generate a JPEG/PNG thumbnail for an uploaded image. Returns the
    (name, content) pair, or None if the file isn't a decodable image."""
    try:
        uploaded_file.seek(0)
        image = Image.open(uploaded_file)
        image.verify()
        uploaded_file.seek(0)
        image = Image.open(uploaded_file)
        image = ImageOps.exif_transpose(image)
        if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
            image = image.convert("RGBA")
            fmt, ext = "PNG", "png"
        else:
            image = image.convert("RGB")
            fmt, ext = "JPEG", "jpg"
        image.thumbnail((400, 400))
        buffer = BytesIO()
        image.save(buffer, format=fmt, quality=85)
        buffer.seek(0)
        return f"{asset_id}-thumb.{ext}", buffer.read()
    except Exception:
        return None


def handle_upload(request, timeline, uploaded_file) -> MediaAsset:
    mime = uploaded_file.content_type or ""
    kind = kind_for_content_type(mime)
    asset = MediaAsset(
        uploader=request.user,
        timeline=timeline,
        file=uploaded_file,
        kind=kind,
        original_name=getattr(uploaded_file, "name", "") or "",
        mime_type=mime,
        size_bytes=getattr(uploaded_file, "size", 0) or 0,
    )
    if kind == "image":
        try:
            uploaded_file.seek(0)
            image = Image.open(uploaded_file)
            asset.width, asset.height = image.size
        except Exception:
            pass
        thumbnail = build_thumbnail(uploaded_file, mime, asset.id)
        if thumbnail:
            name, content = thumbnail
            asset.thumbnail.save(name, ContentFile(content), save=False)
    uploaded_file.seek(0)
    asset.save()
    return asset


def media_out(asset: MediaAsset) -> dict:
    url = asset.remote_url or (asset.file.url if asset.file and asset.file.name else "")
    thumb = asset.remote_url or (
        asset.thumbnail.url if asset.thumbnail and asset.thumbnail.name else None
    )
    return {"id": asset.id, "url": url, "thumbnail_url": thumb, "kind": asset.kind}


def thumbnail_response(asset: MediaAsset):
    if asset.thumbnail and asset.thumbnail.name:
        return FileResponse(asset.thumbnail.open("rb"), content_type="image/jpeg")
    if asset.remote_url:
        raise Http404("No local thumbnail for remote media")
    if asset.kind == "image" and asset.file.name:
        return FileResponse(asset.file.open("rb"), content_type=asset.mime_type or "image/jpeg")
    raise Http404("No thumbnail available")


def media_file_response(asset: MediaAsset):
    if asset.remote_url:
        raise Http404("Remote media is served from its own URL")
    return FileResponse(
        asset.file.open("rb"),
        content_type=asset.mime_type or "application/octet-stream",
        as_attachment=False,
    )
