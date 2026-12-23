from __future__ import annotations

from scripts.check_media_refs import collect_refs, find_missing

# These files are referenced by seo-matematika-oge-zadanie-11.json but are not in
# the repository. Remove the matching options or add the source images; until
# then the audit keeps them explicit instead of silently ignoring every 404.
KNOWN_MISSING = {
    "/media/fipi/matematika/oge11/4D9AF5-1.png",
    "/media/fipi/matematika/oge11/4D9AF5-2.png",
    "/media/fipi/matematika/oge11/4D9AF5-3.png",
}


def test_media_references_use_canonical_paths() -> None:
    refs = collect_refs()
    assert refs
    for ref in refs:
        assert ref.startswith("/media/"), ref
        assert not ref.startswith("//"), ref
        assert ".." not in ref.split("/"), ref


def test_only_known_media_files_are_missing() -> None:
    assert find_missing(collect_refs()) == sorted(KNOWN_MISSING)
