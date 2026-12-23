from __future__ import annotations

from pathlib import Path

import pytest

from app.core.config import Settings
from app.core.storage import (
    LocalStorage,
    S3Storage,
    StorageError,
    media_key_from_path,
    normalize_key,
)


def test_media_key_from_path_keeps_canonical_prefix() -> None:
    assert media_key_from_path("/media/fipi/x.png") == "media/fipi/x.png"
    assert media_key_from_path("media/fipi/x.png") == "media/fipi/x.png"
    assert media_key_from_path("/images/logo.png") is None
    assert media_key_from_path("/media/../secret") is None


def test_normalize_key_rejects_unsafe_paths() -> None:
    assert normalize_key("/media/x.png") == "media/x.png"
    with pytest.raises(StorageError):
        normalize_key("../secret")
    with pytest.raises(StorageError):
        normalize_key("media//x.png")


def test_s3_public_url_appends_key_to_base() -> None:
    settings = Settings(
        storage_backend="s3",
        s3_bucket="site-bank-media",
        s3_public_url="https://cdn.example.com/site-bank-media/",
    )
    storage = S3Storage(settings)
    assert storage.public_url("media/fipi/x.png") == (
        "https://cdn.example.com/site-bank-media/media/fipi/x.png"
    )


def test_s3_public_url_requires_base() -> None:
    settings = Settings(
        storage_backend="local",
        s3_bucket="site-bank-media",
        s3_public_url=None,
    )
    storage = S3Storage(settings)
    with pytest.raises(StorageError):
        storage.public_url("media/x.png")


def test_s3_requires_bucket_and_public_url() -> None:
    with pytest.raises(ValueError):
        Settings(
            storage_backend="s3",
            s3_bucket=None,
            s3_public_url=None,
        )


def test_production_s3_requires_https_public_url() -> None:
    with pytest.raises(ValueError):
        Settings(
            env="prod",
            debug=False,
            ip_hash_salt="x" * 32,
            allowed_hosts=["example.com"],
            cors_origins=["https://example.com"],
            database_url="postgresql+asyncpg://user:secret@db:5432/site_bank",
            storage_backend="s3",
            s3_bucket="site-bank-media",
            s3_public_url="http://cdn.example.com",
        )


async def test_local_storage_roundtrip(tmp_path: Path) -> None:
    storage = LocalStorage(tmp_path)
    await storage.put_object(
        "media/example.svg",
        b"<svg/>",
        content_type="image/svg+xml",
        cache_control="public, max-age=60",
    )

    assert await storage.get_object("media/example.svg") == b"<svg/>"
    head = await storage.head_object("media/example.svg")
    assert head is not None
    assert head.size == 6
    assert head.content_type == "image/svg+xml"
    assert storage.public_url("media/example.svg") == "/media/example.svg"

    listed = await storage.list_objects(prefix="media")
    assert [item.key for item in listed] == ["media/example.svg"]

    await storage.delete_object("media/example.svg")
    assert await storage.head_object("media/example.svg") is None


async def test_local_storage_rejects_path_escape(tmp_path: Path) -> None:
    storage = LocalStorage(tmp_path / "root")
    with pytest.raises(StorageError):
        await storage.put_object("../escape.txt", b"x")
