from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

from app.core.config import get_settings
from app.core.storage import S3Storage, get_storage
from scripts.check_media_refs import DEFAULT_MEDIA_ROOT
from scripts.sync_s3 import DEFAULT_CACHE_CONTROL, upload_tree


async def _run(args: argparse.Namespace) -> int:
    if get_settings().storage_backend != "s3":
        print("STORAGE_BACKEND must be 's3'.", file=sys.stderr)
        return 2

    storage = get_storage()
    if not isinstance(storage, S3Storage):
        print("Bootstrap requires the S3 storage backend.", file=sys.stderr)
        return 2

    await storage.ensure_bucket()
    await storage.set_public_read_policy(f"{args.prefix.strip('/')}/")
    print(f"Bucket ready: {storage.bucket}")

    if args.skip_upload:
        return 0

    stats = await upload_tree(
        storage,
        args.source,
        prefix=args.prefix,
        cache_control=args.cache_control,
        force=args.force,
        verbose=False,
    )
    print(
        "Media bootstrap finished: "
        f"{stats.uploaded} uploaded, {stats.skipped} skipped, {stats.failed} failed."
    )
    return 1 if stats.failed else 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Create the S3 bucket, enable public media reads and upload local media."
    )
    parser.add_argument("--source", type=Path, default=DEFAULT_MEDIA_ROOT)
    parser.add_argument("--prefix", default="media")
    parser.add_argument("--cache-control", default=DEFAULT_CACHE_CONTROL)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--skip-upload", action="store_true")
    return parser.parse_args()


def main() -> int:
    return asyncio.run(_run(parse_args()))


if __name__ == "__main__":
    raise SystemExit(main())
