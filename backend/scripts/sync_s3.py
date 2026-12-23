from __future__ import annotations

import argparse
import asyncio
import hashlib
import sys
from dataclasses import dataclass
from pathlib import Path

from app.core.config import get_settings
from app.core.storage import Storage, get_storage, guess_content_type
from scripts.check_media_refs import (
    DEFAULT_CONTENT_DIR,
    DEFAULT_MEDIA_ROOT,
    collect_refs,
    find_missing,
)

DEFAULT_CACHE_CONTROL = "public, max-age=2592000"


@dataclass
class SyncStats:
    uploaded: int = 0
    skipped: int = 0
    deleted: int = 0
    failed: int = 0


def _key_for(prefix: str, relative: Path) -> str:
    clean_prefix = prefix.strip("/")
    relative_key = relative.as_posix().lstrip("/")
    return f"{clean_prefix}/{relative_key}" if clean_prefix else relative_key


def _files_under(root: Path) -> list[Path]:
    if not root.exists():
        return []
    return sorted(path for path in root.rglob("*") if path.is_file())


async def upload_tree(
    storage: Storage,
    root: Path,
    *,
    prefix: str,
    cache_control: str = DEFAULT_CACHE_CONTROL,
    force: bool = False,
    dry_run: bool = False,
    verbose: bool = True,
) -> SyncStats:
    stats = SyncStats()
    for path in _files_under(root):
        key = _key_for(prefix, path.relative_to(root))
        data = await asyncio.to_thread(path.read_bytes)
        digest = hashlib.sha256(data).hexdigest()
        existing = await storage.head_object(key)

        if not force and existing is not None and existing.metadata.get("sha256") == digest:
            stats.skipped += 1
            continue

        if dry_run:
            if verbose:
                print(f"would upload {key} ({len(data)} bytes)")
            stats.uploaded += 1
            continue

        try:
            await storage.put_object(
                key,
                data,
                content_type=guess_content_type(path),
                cache_control=cache_control,
                metadata={"sha256": digest},
            )
        except Exception as exc:  # noqa: BLE001 - CLI must report every failed object
            stats.failed += 1
            print(f"failed {key}: {exc}", file=sys.stderr)
            continue

        stats.uploaded += 1
        if verbose:
            print(f"uploaded {key}")

    return stats


async def delete_stale(storage: Storage, prefix: str, expected: set[str]) -> int:
    removed = 0
    for item in await storage.list_objects(prefix=prefix):
        if item.key in expected:
            continue
        await storage.delete_object(item.key)
        removed += 1
        print(f"deleted {item.key}")
    return removed


async def _run(args: argparse.Namespace) -> int:
    if args.check:
        missing = find_missing(collect_refs(args.content_dir), args.source)
        if missing:
            print("Missing media files:", file=sys.stderr)
            for ref in missing:
                print(f" - {ref}", file=sys.stderr)
            return 1
        print("All media references exist.")
        return 0

    if get_settings().storage_backend != "s3":
        print(
            "STORAGE_BACKEND must be 's3' to sync objects. "
            "Set it in the environment or use --check for a local audit.",
            file=sys.stderr,
        )
        return 2

    storage = get_storage()
    stats = await upload_tree(
        storage,
        args.source,
        prefix=args.prefix,
        cache_control=args.cache_control,
        force=args.force,
        dry_run=args.dry_run,
    )

    content_expected: set[str] = set()
    if args.with_content:
        content_files = _files_under(args.content_dir)
        for path in content_files:
            content_expected.add(_key_for("content/seo", path.relative_to(args.content_dir)))
        content_stats = await upload_tree(
            storage,
            args.content_dir,
            prefix="content/seo",
            cache_control="no-cache",
            force=args.force,
            dry_run=args.dry_run,
        )
        stats.uploaded += content_stats.uploaded
        stats.skipped += content_stats.skipped
        stats.failed += content_stats.failed

    if args.prune:
        if not args.yes:
            print("--prune requires --yes", file=sys.stderr)
            return 2
        if args.dry_run:
            print("--prune is skipped in dry-run mode")
        else:
            stats.deleted += await delete_stale(storage, args.prefix, _expected_keys(args))
            if args.with_content:
                stats.deleted += await delete_stale(storage, "content/seo", content_expected)

    print(
        "Sync finished: "
        f"{stats.uploaded} uploaded, {stats.skipped} skipped, "
        f"{stats.deleted} deleted, {stats.failed} failed."
    )
    return 1 if stats.failed else 0


def _expected_keys(args: argparse.Namespace) -> set[str]:
    return {
        _key_for(args.prefix, path.relative_to(args.source)) for path in _files_under(args.source)
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Upload local media and SEO JSON to S3.")
    parser.add_argument("--source", type=Path, default=DEFAULT_MEDIA_ROOT)
    parser.add_argument("--prefix", default="media")
    parser.add_argument("--content-dir", type=Path, default=DEFAULT_CONTENT_DIR)
    parser.add_argument("--with-content", action="store_true")
    parser.add_argument("--cache-control", default=DEFAULT_CACHE_CONTROL)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--prune", action="store_true")
    parser.add_argument("--yes", action="store_true")
    parser.add_argument(
        "--check",
        action="store_true",
        help="Only validate that every /media reference has a local file.",
    )
    return parser.parse_args()


def main() -> int:
    return asyncio.run(_run(parse_args()))


if __name__ == "__main__":
    raise SystemExit(main())
