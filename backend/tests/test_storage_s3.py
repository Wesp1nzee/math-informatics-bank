from __future__ import annotations

import boto3
import pytest
from moto import mock_aws

from app.core.config import Settings
from app.core.storage import S3Storage, StorageError


@pytest.fixture
def s3_storage(monkeypatch) -> S3Storage:
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-east-1")

    with mock_aws():
        client = boto3.client("s3", region_name="us-east-1")
        client.create_bucket(Bucket="site-bank-media")
        yield S3Storage(
            Settings(
                storage_backend="s3",
                s3_endpoint_url=None,
                s3_bucket="site-bank-media",
                s3_access_key_id="testing",
                s3_secret_access_key="testing",
                s3_region="us-east-1",
                s3_force_path_style=False,
                s3_public_url="https://cdn.example.com",
            )
        )


async def test_s3_storage_roundtrip(s3_storage: S3Storage) -> None:
    await s3_storage.put_object(
        "media/example.svg",
        b"<svg/>",
        content_type="image/svg+xml",
        cache_control="public, max-age=60",
        metadata={"sha256": "abc"},
    )

    assert await s3_storage.get_object("media/example.svg") == b"<svg/>"
    head = await s3_storage.head_object("media/example.svg")
    assert head is not None
    assert head.size == 6
    assert head.content_type == "image/svg+xml"
    assert head.metadata["sha256"] == "abc"

    listed = await s3_storage.list_objects(prefix="media")
    assert [item.key for item in listed] == ["media/example.svg"]

    assert s3_storage.public_url("media/example.svg") == (
        "https://cdn.example.com/media/example.svg"
    )
    presigned = await s3_storage.presigned_url("media/example.svg", expires_in=60)
    assert "X-Amz-Signature" in presigned

    await s3_storage.delete_object("media/example.svg")
    assert await s3_storage.head_object("media/example.svg") is None


async def test_s3_storage_missing_object(s3_storage: S3Storage) -> None:
    with pytest.raises(StorageError):
        await s3_storage.get_object("media/missing.png")


async def test_s3_storage_creates_bucket_and_public_media_policy(s3_storage: S3Storage) -> None:
    await s3_storage.ensure_bucket()
    await s3_storage.set_public_read_policy()

    policy = s3_storage.client.get_bucket_policy(Bucket=s3_storage.bucket)["Policy"]
    assert "media/*" in policy
    assert "s3:GetObject" in policy
