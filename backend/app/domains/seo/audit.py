"""Read only public pages under the configured origin. Never follow redirects."""

import asyncio
import re
from collections import Counter
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import httpx
from bs4 import BeautifulSoup
from defusedxml import ElementTree

from app.domains.seo.router import PATH


def local(url: str, origin: str) -> str | None:
    try:
        parts = urlsplit(url)
        path = parts.path or "/"
        if (parts.scheme, parts.netloc) != (urlsplit(origin).scheme, urlsplit(origin).netloc):
            return None
        if (
            not re.fullmatch(PATH, path)
            or len(path) > 512
            or path.startswith(("/api/", "/admin", "/_next/"))
        ):
            return None
        return path
    except ValueError:
        return None


def paths(xml: str, origin: str) -> list[str]:
    locations = ElementTree.fromstring(xml).findall("./{*}url/{*}loc")
    result = []
    for node in locations:
        url = node.text or ""
        path = local(url, origin)
        if not path or urlsplit(url).query or urlsplit(url).fragment:
            raise ValueError("Invalid sitemap URL")
        result.append(path)
    if not result or len(set(result)) != len(result) or len(result) > 5000:
        raise ValueError("Invalid sitemap size or duplicate URLs")
    return result


def inspect_page(response: httpx.Response, origin: str, path: str) -> dict:
    if response.status_code != 200:
        return {"issues": [f"HTTP {response.status_code}"]}
    doc = BeautifulSoup(response.content, "html.parser", from_encoding="utf-8")

    def content(selector):
        item = doc.select_one(selector)
        return str(item.get("content", "")).strip() if item else ""

    def label(selector):
        item = doc.select_one(selector)
        return item.get_text(" ", strip=True) if item else ""

    issues = []
    canonical = doc.select('link[rel="canonical"]')
    if len(canonical) != 1 or canonical[0].get("href", "").rstrip("/") != (origin + path).rstrip(
        "/"
    ):
        issues.append("canonical")
    robots = " ".join(
        str(item.get("content", ""))
        for item in doc.select('meta[name="robots"],meta[name="googlebot"],meta[name="yandex"]')
    )
    if re.search(
        r"\b(noindex|none)\b", robots + " " + response.headers.get("x-robots-tag", ""), re.I
    ):
        issues.append("noindex")
    for selector in ("title", "h1", 'meta[name="description"]'):
        if len(doc.select(selector)) != 1:
            issues.append(selector)
    title, description = label("title"), content('meta[name="description"]')
    if not title or not description or not label("h1"):
        issues.append("пустые метаданные или H1")
    if not doc.select_one('script[type="application/ld+json"]'):
        issues.append("JSON-LD")
    links = set()
    for a in doc.select("a[href]"):
        target = local(urljoin(origin + path, a["href"]), origin)
        if target and target != path:
            links.add(target)
    return dict(
        title=title,
        description=description,
        h1=label("h1"),
        links=sorted(links),
        related=[a.get("href") for a in doc.select("[data-seo-links] a")],
        issues=issues,
    )


async def crawl(client: httpx.AsyncClient, origin: str) -> dict:
    sitemap, robots = await asyncio.gather(
        client.get(origin + "/sitemap.xml"), client.get(origin + "/robots.txt")
    )
    urls = paths(sitemap.raise_for_status().text, origin)
    rules = RobotFileParser()
    rules.parse(robots.raise_for_status().text.splitlines())
    problems = []
    if sitemap.headers.get("x-sitemap-stale"):
        problems.append("Резервная карта сайта")
    if origin + "/sitemap.xml" not in (rules.site_maps() or []):
        problems.append("Sitemap в robots.txt")
    pages = {}
    # A small sequential crawl keeps the tutoring VPS responsive.
    for path in urls:
        if not all(rules.can_fetch(agent, origin + path) for agent in ("Googlebot", "YandexBot")):
            pages[path] = {"issues": ["robots.txt"]}
            continue
        try:
            pages[path] = inspect_page(await client.get(origin + path), origin, path)
        except (httpx.HTTPError, ValueError) as exc:
            pages[path] = {"issues": [type(exc).__name__]}
        await asyncio.sleep(0.1)
    inbound = Counter(target for page in pages.values() for target in page.get("links", []))
    for field in ("title", "description", "h1"):
        counts = Counter(p.get(field) for p in pages.values())
        for page in pages.values():
            if page.get(field) and counts[page[field]] > 1:
                page["issues"].append("дубль " + field)
    missing = set(inbound) - pages.keys()
    for path in sorted(missing)[:200]:
        if not rules.can_fetch("*", origin + path):
            continue
        try:
            r = await client.get(origin + path)
            if r.status_code != 200:
                problems.append(f"Ссылка {path} HTTP {r.status_code}")
        except httpx.HTTPError:
            problems.append("Ссылка недоступна " + path)
        await asyncio.sleep(0.1)
    for path, page in pages.items():
        page["inbound"] = inbound[path]
        if path != "/" and not inbound[path]:
            page["issues"].append("нет входящих ссылок")
        if page["issues"]:
            problems.append(path + " — " + ", ".join(page["issues"]))
    return {"pages": pages, "issues": problems}


async def health(client, origin):
    home, api = await asyncio.gather(client.get(origin + "/"), client.get(origin + "/api/health"))
    if (
        home.status_code != 200
        or "<h1" not in home.text
        or api.raise_for_status().json().get("database") is not True
    ):
        raise ValueError("Unavailable website or database")
