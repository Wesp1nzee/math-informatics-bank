"""Capture existing canonical paths before switching DNS and check every mapping afterward."""

import argparse
import asyncio
import json
from pathlib import Path

import httpx

from app.db.base import utcnow
from app.domains.seo.audit import crawl, health, local, paths

OLD = "https://osnova-lab.ru"
NEW = "https://mimir-lab.ru"


async def snapshot(client):
    response = await client.get(OLD + "/sitemap.xml")
    urls = paths(response.raise_for_status().text, OLD)
    if response.headers.get("x-sitemap-stale") or "/" not in urls:
        raise ValueError("Check old sitemap")
    return {"origin": OLD, "utc": utcnow().isoformat(), "paths": urls}


async def check(client, baseline, redirects):
    urls = baseline["paths"]
    if baseline["origin"] != OLD or not urls or any(local(OLD + p, OLD) != p for p in urls):
        raise ValueError("Invalid old snapshot")
    await health(client, NEW)
    result = await crawl(client, NEW)
    errors = result["issues"]
    for path in urls:
        if path not in result["pages"]:
            errors.append(f"{path} missing from sitemap")
    if redirects:
        for path in [*urls, "/robots.txt", "/sitemap.xml", "/zadachi?page=2&utm_source=move"]:
            try:
                response = await client.get(OLD + path)
                if response.status_code != 301 or response.headers.get("location") != NEW + path:
                    errors.append("Check 301 " + path)
            except httpx.HTTPError:
                errors.append("Unavailable " + path)
            await asyncio.sleep(0.1)
    return errors


async def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["snapshot", "before", "after"])
    parser.add_argument("file", type=Path)
    args = parser.parse_args()
    async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
        if args.command == "snapshot":
            baseline = await snapshot(client)
            with args.file.open("x", encoding="utf-8") as output:
                json.dump(baseline, output, indent=2)
            print(f"Recorded {len(baseline['paths'])} URLs")
        else:
            baseline = json.loads(args.file.read_text(encoding="utf-8"))
            errors = await check(client, baseline, args.command == "after")
            print(f"Checked {len(baseline['paths'])} original URLs. Issues: {len(errors)}")
            for message in errors:
                print(message)
            if errors:
                raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(run())
