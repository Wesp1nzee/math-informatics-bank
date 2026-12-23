from __future__ import annotations

from pathlib import Path

from app.core.storage import StoredObject
from scripts.sync_s3 import delete_stale, upload_tree


class FakeStorage:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str | None, str | None, dict[str, str]]] = {}

    async def put_object(
        self,
        key: str,
        data: bytes,
        *,
        content_type: str | None = None,
        cache_control: str | None = None,
        metadata: dict[str, str] | None = None,
    ) -> None:
        self.objects[key] = (data, content_type, cache_control, metadata or {})

    async def get_object(self, key: str) -> bytes:
        return self.objects[key][0]

    async def head_object(self, key: str) -> StoredObject | None:
        item = self.objects.get(key)
        if item is None:
            return None
        return StoredObject(
            key=key,
            size=len(item[0]),
            content_type=item[1],
            metadata=item[3],
        )

    async def delete_object(self, key: str) -> None:
        self.objects.pop(key, None)

    async def list_objects(self, prefix: str = "") -> list[StoredObject]:
        return [
            StoredObject(key=key, size=len(value[0]))
            for key, value in sorted(self.objects.items())
            if key.startswith(prefix)
        ]

    async def presigned_url(self, key: str, *, expires_in: int | None = None) -> str:
        return self.public_url(key)

    def public_url(self, key: str) -> str:
        return f"https://cdn.example.com/{key}"


def _make_source(tmp_path: Path) -> Path:
    source = tmp_path / "media"
    (source / "fipi").mkdir(parents=True)
    (source / "fipi" / "x.png").write_bytes(b"png")
    (source / "tangent.svg").write_bytes(b"<svg/>")
    return source


async def test_upload_tree_is_idempotent(tmp_path: Path) -> None:
    storage = FakeStorage()
    source = _make_source(tmp_path)

    first = await upload_tree(storage, source, prefix="media")
    assert first.uploaded == 2
    assert first.skipped == 0
    assert set(storage.objects) == {"media/fipi/x.png", "media/tangent.svg"}
    assert storage.objects["media/fipi/x.png"][1] == "image/png"
    assert storage.objects["media/fipi/x.png"][2] == "public, max-age=2592000"
    assert storage.objects["media/tangent.svg"][1] == "image/svg+xml"

    second = await upload_tree(storage, source, prefix="media")
    assert second.uploaded == 0
    assert second.skipped == 2


async def test_upload_tree_dry_run_does_not_write(tmp_path: Path) -> None:
    storage = FakeStorage()
    source = _make_source(tmp_path)

    stats = await upload_tree(storage, source, prefix="media", dry_run=True)
    assert stats.uploaded == 2
    assert storage.objects == {}


async def test_delete_stale_removes_unexpected_objects() -> None:
    storage = FakeStorage()
    storage.objects["media/old.png"] = (b"old", None, None, {})
    storage.objects["media/keep.png"] = (b"keep", None, None, {})

    deleted = await delete_stale(storage, "media", {"media/keep.png"})
    assert deleted == 1
    assert set(storage.objects) == {"media/keep.png"}
