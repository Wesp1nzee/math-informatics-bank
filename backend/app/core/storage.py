from __future__ import annotations

import asyncio
import json
import mimetypes
import threading
from collections.abc import Iterable
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any, Protocol
from urllib.parse import quote

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import Settings, get_settings

MEDIA_URL_PREFIX = "/media/"
MEDIA_KEY_PREFIX = "media/"
DEFAULT_CONTENT_TYPE = "application/octet-stream"


class StorageError(RuntimeError):
    """Raised when an object storage operation fails."""


@dataclass(frozen=True)
class StoredObject:
    key: str
    size: int
    etag: str | None = None
    content_type: str | None = None
    metadata: dict[str, str] = field(default_factory=dict)


def normalize_key(key: str) -> str:
    text = key.strip().lstrip("/")
    if not text:
        raise StorageError("Object key must not be empty")

    parts = text.split("/")
    if any(part in {"", ".", ".."} for part in parts):
        raise StorageError(f"Unsafe object key: {key!r}")
    return text


def media_key_from_path(value: str) -> str | None:
    """Map a public /media/... path to its canonical object key."""

    text = value.strip()
    if text.startswith(MEDIA_URL_PREFIX):
        relative = text[len(MEDIA_URL_PREFIX) :]
    elif text.startswith(MEDIA_KEY_PREFIX):
        relative = text[len(MEDIA_KEY_PREFIX) :]
    else:
        return None

    if not relative or relative.startswith("/"):
        return None
    try:
        return normalize_key(f"{MEDIA_KEY_PREFIX}{relative}")
    except StorageError:
        return None


def guess_content_type(path: str | Path) -> str:
    guessed, _ = mimetypes.guess_type(str(path))
    if guessed:
        return guessed
    if str(path).lower().endswith(".svg"):
        return "image/svg+xml"
    return DEFAULT_CONTENT_TYPE


def _join_public_url(base: str, key: str) -> str:
    return f"{base.rstrip('/')}/{quote(normalize_key(key), safe='/')}"


class Storage(Protocol):
    async def put_object(
        self,
        key: str,
        data: bytes,
        *,
        content_type: str | None = None,
        cache_control: str | None = None,
        metadata: dict[str, str] | None = None,
    ) -> None: ...

    async def get_object(self, key: str) -> bytes: ...

    async def head_object(self, key: str) -> StoredObject | None: ...

    async def delete_object(self, key: str) -> None: ...

    async def list_objects(self, prefix: str = "") -> list[StoredObject]: ...

    async def presigned_url(self, key: str, *, expires_in: int | None = None) -> str: ...

    def public_url(self, key: str) -> str: ...


class LocalStorage:
    """Filesystem storage used by tests and local development fallbacks."""

    def __init__(self, root: Path) -> None:
        self._root = Path(root).expanduser()

    def _path(self, key: str) -> Path:
        clean = normalize_key(key)
        root = self._root.resolve()
        path = (root / clean).resolve()
        if not path.is_relative_to(root):
            raise StorageError(f"Object key escapes storage root: {key!r}")
        return path

    async def put_object(
        self,
        key: str,
        data: bytes,
        *,
        content_type: str | None = None,
        cache_control: str | None = None,
        metadata: dict[str, str] | None = None,
    ) -> None:
        path = self._path(key)
        await asyncio.to_thread(_write_bytes, path, bytes(data))

    async def get_object(self, key: str) -> bytes:
        path = self._path(key)
        if not path.is_file():
            raise StorageError(f"Object not found: {key}")
        return await asyncio.to_thread(path.read_bytes)

    async def head_object(self, key: str) -> StoredObject | None:
        path = self._path(key)
        if not path.is_file():
            return None
        stat = await asyncio.to_thread(path.stat)
        return StoredObject(
            key=normalize_key(key),
            size=stat.st_size,
            content_type=guess_content_type(path),
        )

    async def delete_object(self, key: str) -> None:
        path = self._path(key)
        await asyncio.to_thread(path.unlink, missing_ok=True)

    async def list_objects(self, prefix: str = "") -> list[StoredObject]:
        root = self._root
        if not root.exists():
            return []

        clean_prefix = prefix.strip("/")
        files = await asyncio.to_thread(_list_files, root)
        result: list[StoredObject] = []
        for path in files:
            key = path.relative_to(root).as_posix()
            if clean_prefix and not key.startswith(clean_prefix):
                continue
            stat = await asyncio.to_thread(path.stat)
            result.append(
                StoredObject(
                    key=key,
                    size=stat.st_size,
                    content_type=guess_content_type(path),
                )
            )
        return sorted(result, key=lambda item: item.key)

    async def presigned_url(self, key: str, *, expires_in: int | None = None) -> str:
        return self.public_url(key)

    def public_url(self, key: str) -> str:
        return f"/{quote(normalize_key(key), safe='/')}"


class S3Storage:
    """S3-compatible storage backed by boto3 (AWS, MinIO, Yandex, etc.)."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client: Any | None = None
        self._client_lock = threading.Lock()

    @property
    def bucket(self) -> str:
        bucket = self._settings.s3_bucket
        if not bucket:
            raise StorageError("S3_BUCKET is not configured")
        return bucket

    @property
    def client(self) -> Any:
        with self._client_lock:
            if self._client is None:
                self._client = boto3.client(
                    "s3",
                    endpoint_url=self._settings.s3_endpoint_url or None,
                    region_name=self._settings.s3_region,
                    aws_access_key_id=self._settings.s3_access_key_id or None,
                    aws_secret_access_key=self._settings.s3_secret_access_key or None,
                    config=Config(
                        signature_version="s3v4",
                        s3={
                            "addressing_style": (
                                "path" if self._settings.s3_force_path_style else "virtual"
                            )
                        },
                        retries={"max_attempts": 3, "mode": "standard"},
                    ),
                )
        return self._client

    async def ensure_bucket(self) -> None:
        bucket = self.bucket

        def create() -> None:
            try:
                self.client.head_bucket(Bucket=bucket)
                return
            except ClientError as exc:
                if not _is_not_found(exc):
                    raise

            kwargs: dict[str, Any] = {"Bucket": bucket}
            if self._settings.s3_region != "us-east-1":
                kwargs["CreateBucketConfiguration"] = {
                    "LocationConstraint": self._settings.s3_region
                }
            self.client.create_bucket(**kwargs)

        try:
            await asyncio.to_thread(create)
        except (BotoCoreError, ClientError) as exc:
            raise StorageError(f"S3 ensure_bucket failed for {bucket}: {exc}") from exc

    async def set_public_read_policy(self, prefix: str = "media/") -> None:
        bucket = self.bucket
        policy = {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Sid": "PublicReadMedia",
                    "Effect": "Allow",
                    "Principal": {"AWS": ["*"]},
                    "Action": ["s3:GetObject"],
                    "Resource": [f"arn:aws:s3:::{bucket}/{prefix}*"],
                }
            ],
        }
        try:
            await asyncio.to_thread(
                self.client.put_bucket_policy,
                Bucket=bucket,
                Policy=json.dumps(policy),
            )
        except (BotoCoreError, ClientError) as exc:
            raise StorageError(f"S3 set_public_read_policy failed for {bucket}: {exc}") from exc

    async def put_object(
        self,
        key: str,
        data: bytes,
        *,
        content_type: str | None = None,
        cache_control: str | None = None,
        metadata: dict[str, str] | None = None,
    ) -> None:
        clean = normalize_key(key)
        kwargs: dict[str, Any] = {
            "Bucket": self.bucket,
            "Key": clean,
            "Body": bytes(data),
            "ContentType": content_type or guess_content_type(clean),
        }
        if cache_control:
            kwargs["CacheControl"] = cache_control
        if metadata:
            kwargs["Metadata"] = metadata
        await self._call("put_object", **kwargs)

    async def get_object(self, key: str) -> bytes:
        clean = normalize_key(key)

        def read() -> bytes:
            response = self.client.get_object(Bucket=self.bucket, Key=clean)
            body = response["Body"]
            try:
                return body.read()
            finally:
                body.close()

        try:
            return await asyncio.to_thread(read)
        except ClientError as exc:
            if _is_not_found(exc):
                raise StorageError(f"Object not found: {clean}") from exc
            raise StorageError(f"S3 get_object failed for {clean}: {exc}") from exc
        except BotoCoreError as exc:
            raise StorageError(f"S3 get_object failed for {clean}: {exc}") from exc

    async def head_object(self, key: str) -> StoredObject | None:
        clean = normalize_key(key)
        try:
            response = await asyncio.to_thread(
                self.client.head_object, Bucket=self.bucket, Key=clean
            )
        except ClientError as exc:
            if _is_not_found(exc):
                return None
            raise StorageError(f"S3 head_object failed for {clean}: {exc}") from exc
        except BotoCoreError as exc:
            raise StorageError(f"S3 head_object failed for {clean}: {exc}") from exc

        return StoredObject(
            key=clean,
            size=int(response.get("ContentLength") or 0),
            etag=str(response.get("ETag") or "").strip('"') or None,
            content_type=response.get("ContentType"),
            metadata={str(k): str(v) for k, v in (response.get("Metadata") or {}).items()},
        )

    async def delete_object(self, key: str) -> None:
        clean = normalize_key(key)
        await self._call("delete_object", Bucket=self.bucket, Key=clean)

    async def list_objects(self, prefix: str = "") -> list[StoredObject]:
        clean_prefix = prefix.strip("/")

        def list_all() -> list[StoredObject]:
            paginator = self.client.get_paginator("list_objects_v2")
            items: list[StoredObject] = []
            for page in paginator.paginate(Bucket=self.bucket, Prefix=clean_prefix):
                for item in page.get("Contents", []):
                    items.append(
                        StoredObject(
                            key=item["Key"],
                            size=int(item.get("Size") or 0),
                            etag=str(item.get("ETag") or "").strip('"') or None,
                        )
                    )
            return items

        try:
            result = await asyncio.to_thread(list_all)
        except (BotoCoreError, ClientError) as exc:
            raise StorageError(f"S3 list_objects failed: {exc}") from exc
        return sorted(result, key=lambda item: item.key)

    async def presigned_url(self, key: str, *, expires_in: int | None = None) -> str:
        clean = normalize_key(key)
        ttl = expires_in or self._settings.s3_presign_ttl_seconds
        try:
            return await asyncio.to_thread(
                self.client.generate_presigned_url,
                "get_object",
                Params={"Bucket": self.bucket, "Key": clean},
                ExpiresIn=ttl,
            )
        except (BotoCoreError, ClientError) as exc:
            raise StorageError(f"S3 presigned_url failed for {clean}: {exc}") from exc

    def public_url(self, key: str) -> str:
        base = self._settings.s3_public_url
        if not base:
            raise StorageError("S3_PUBLIC_URL is not configured")
        return _join_public_url(base, key)

    async def _call(self, method: str, **kwargs: Any) -> Any:
        try:
            return await asyncio.to_thread(getattr(self.client, method), **kwargs)
        except (BotoCoreError, ClientError) as exc:
            raise StorageError(f"S3 {method} failed: {exc}") from exc


def _write_bytes(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def _list_files(root: Path) -> Iterable[Path]:
    return [path for path in root.rglob("*") if path.is_file()]


def _is_not_found(exc: ClientError) -> bool:
    code = str(exc.response.get("Error", {}).get("Code", ""))
    status = int(exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode") or 0)
    return code in {"404", "NoSuchBucket", "NoSuchKey", "NotFound"} or status == 404


@lru_cache
def get_storage() -> Storage:
    settings = get_settings()
    if settings.storage_backend == "s3":
        return S3Storage(settings)
    return LocalStorage(settings.storage_local_dir)


def reset_storage() -> None:
    get_storage.cache_clear()
