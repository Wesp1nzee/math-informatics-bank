from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from scripts.seed_content import ARTICLES

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CONTENT_DIR = Path(__file__).resolve().parents[1] / "content" / "seo"


def default_media_root() -> Path:
    repo_media = REPO_ROOT / "frontend" / "public" / "media"
    if repo_media.exists():
        return repo_media

    # backend/compose.yaml mounts the source here for `sync_s3` inside the API
    # container, where the repository frontend directory is not present.
    container_media = Path("/media-src")
    if container_media.exists():
        return container_media
    return repo_media


DEFAULT_MEDIA_ROOT = default_media_root()


def _walk_media_refs(value: Any) -> Iterable[str]:
    if isinstance(value, str):
        if value.startswith("/media/"):
            yield value
        return
    if isinstance(value, dict):
        for nested in value.values():
            yield from _walk_media_refs(nested)
        return
    if isinstance(value, list):
        for nested in value:
            yield from _walk_media_refs(nested)


def collect_refs(content_dir: Path = DEFAULT_CONTENT_DIR) -> set[str]:
    refs: set[str] = set()
    for article in ARTICLES:
        refs.update(_walk_media_refs(article))

    if content_dir.exists():
        for path in sorted(content_dir.glob("*.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            refs.update(_walk_media_refs(data))
    return refs


def _ref_to_path(ref: str, media_root: Path) -> Path:
    relative = ref[len("/media/") :]
    return media_root / relative


def find_missing(refs: Iterable[str], media_root: Path = DEFAULT_MEDIA_ROOT) -> list[str]:
    return sorted(ref for ref in refs if not _ref_to_path(ref, media_root).is_file())


def find_unused(refs: Iterable[str], media_root: Path = DEFAULT_MEDIA_ROOT) -> list[str]:
    referenced_paths = {_ref_to_path(ref, media_root).resolve() for ref in refs}
    if not media_root.exists():
        return []

    unused: list[str] = []
    for path in sorted(media_root.rglob("*")):
        if not path.is_file():
            continue
        if path.resolve() not in referenced_paths:
            unused.append(f"/media/{path.relative_to(media_root).as_posix()}")
    return unused


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Check /media references in editorial content.")
    parser.add_argument(
        "--media-root",
        type=Path,
        default=DEFAULT_MEDIA_ROOT,
        help="Directory with local media files.",
    )
    parser.add_argument(
        "--content-dir",
        type=Path,
        default=DEFAULT_CONTENT_DIR,
        help="Directory with long-form SEO JSON files.",
    )
    parser.add_argument(
        "--list-unused",
        action="store_true",
        help="Also print referenced files that are not used by any article.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    refs = collect_refs(args.content_dir)
    missing = find_missing(refs, args.media_root)

    if missing:
        print("Missing media files:", file=sys.stderr)
        for ref in missing:
            print(f" - {ref}", file=sys.stderr)
        return 1

    print(f"All {len(refs)} media references exist in {args.media_root}.")

    if args.list_unused:
        unused = find_unused(refs, args.media_root)
        if unused:
            print(f"Unused media files: {len(unused)}")
            for ref in unused:
                print(f" - {ref}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
