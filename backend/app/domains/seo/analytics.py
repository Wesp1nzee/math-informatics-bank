"""Re-read delayed reports. A completed day replaces its own snapshot, never adds twice."""

import asyncio
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from urllib.parse import quote, urlsplit

from google.auth.transport.requests import Request
from google.oauth2.service_account import Credentials
from sqlalchemy import func, select

from app.db.base import utcnow
from app.db.session import session_scope
from app.domains.leads.models import TutorLead
from app.domains.seo.audit import local
from app.domains.seo.models import Snapshot

WEBMASTER = "https://api.webmaster.yandex.net/v4/user"


def clean_query(query: str) -> str:
    # Search terms stay in the local report. Drop likely contacts even there.
    if not re.fullmatch(r"[a-zа-яё0-9 +?.,():*/^\-]{2,120}", query.lower()) or re.search(
        r"(?:\d[ ().-]*){7}", query
    ):
        return ""
    return query.lower().strip()


def url_path(raw, host):
    if raw.startswith("/"):
        raw = "https://" + host + raw
    return local(raw, "https://" + host)


async def store(feed, host, daily):
    async with session_scope() as db:
        for day, data in daily.items():
            await db.merge(Snapshot(feed=feed, host=host, day=date.fromisoformat(day), data=data))


async def yandex(client, cfg, host):
    headers = {"Authorization": "OAuth " + cfg.yandex_token.get_secret_value()}
    user = (await client.get(WEBMASTER, headers=headers)).raise_for_status().json()["user_id"]
    base = f"{WEBMASTER}/{int(user)}/hosts/https:{host}:443"
    daily = defaultdict(dict)
    offset = 0
    while True:
        response = await client.post(
            base + "/query-analytics/list",
            headers=headers,
            json={
                "offset": offset,
                "limit": 500,
                "device_type_indicator": "ALL",
                "search_location": "WEB_LOCATION",
                "text_indicator": "URL",
            },
        )
        data = response.raise_for_status().json()
        rows = data["text_indicator_to_statistics"]
        for item in rows:
            path = url_path(item["text_indicator"]["value"], host)
            if path is None:
                continue
            query = clean_query(
                (item.get("popular_complementary_indicator") or {}).get("value", "")
            )
            for metric in item["statistics"]:
                point = daily[metric["date"]].setdefault(path, {"query": query})
                point[metric["field"].lower()] = metric["value"]
        offset += len(rows)
        if offset >= data["count"]:
            break
        if not rows or offset > 100000:
            raise ValueError("Incomplete Yandex report")
    await store("yandex", host, daily)
    summary = (await client.get(base + "/summary", headers=headers)).raise_for_status().json()
    await store(
        "index",
        host,
        {
            utcnow().date().isoformat(): {
                key: summary.get(key)
                for key in ("searchable_pages_count", "excluded_pages_count", "site_problems")
            }
        },
    )


def google_token(filename):
    credentials = Credentials.from_service_account_file(
        filename, scopes=["https://www.googleapis.com/auth/webmasters.readonly"]
    )
    credentials.refresh(Request())
    return credentials.token


async def google(client, cfg, host):
    token = await asyncio.to_thread(google_token, cfg.google_file)
    prop = f"sc-domain:{host}" if cfg.google_domain else f"https://{host}/"
    url = (
        "https://www.googleapis.com/webmasters/v3/sites/"
        + quote(prop, safe="")
        + "/searchAnalytics/query"
    )
    today = utcnow().date()
    # Fetch totals separately: grouping by query omits anonymized searches.
    daily = defaultdict(dict)
    for dimensions in (["date", "page"], ["date", "page", "query"]):
        start = 0
        while True:
            result = await client.post(
                url,
                headers={"Authorization": "Bearer " + token},
                json={
                    "startDate": (today - timedelta(days=28)).isoformat(),
                    "endDate": (today - timedelta(days=1)).isoformat(),
                    "dimensions": dimensions,
                    "rowLimit": 25000,
                    "startRow": start,
                    "type": "web",
                },
            )
            rows = result.raise_for_status().json().get("rows", [])
            for row in rows:
                day, raw, *query = row["keys"]
                path = url_path(raw, host)
                if not path:
                    continue
                point = daily[day].setdefault(
                    path, {"clicks": 0, "impressions": 0, "weighted": 0, "queries": {}}
                )
                if query:
                    term = clean_query(query[0])
                    if term:
                        counts = point["queries"]
                        counts[term] = counts.get(term, 0) + row["impressions"]
                else:
                    point["impressions"] += row["impressions"]
                    point["clicks"] += row["clicks"]
                    point["weighted"] += row["position"] * row["impressions"]
            if len(rows) < 25000:
                break
            start += len(rows)
    for points in daily.values():
        for point in points.values():
            point["position"] = point.pop("weighted") / max(point["impressions"], 1)
            point["queries"] = dict(Counter(point["queries"]).most_common(10))
    await store("google", host, daily)


async def metrika(client, cfg):
    grouped = {host: defaultdict(Counter) for host in cfg.hosts}
    offset = 1
    while True:
        result = await client.get(
            "https://api-metrika.yandex.net/stat/v1/data",
            headers={"Authorization": "OAuth " + cfg.yandex_token.get_secret_value()},
            params={
                "ids": cfg.metrika_id,
                "metrics": "ym:s:visits",
                "dimensions": "ym:s:date,ym:s:startURL",
                "filters": "ym:s:lastTrafficSource=='organic'",
                "date1": "28daysAgo",
                "date2": "yesterday",
                "accuracy": "full",
                "limit": 10000,
                "offset": offset,
            },
        )
        data = result.raise_for_status().json()
        for row in data["data"]:
            day, url = [d["name"] for d in row["dimensions"]]
            host = urlsplit(url or "").hostname
            if host in grouped and (path := url_path(url, host)):
                grouped[host][day][path] += int(row["metrics"][0])
        offset += len(data["data"])
        if offset > data["total_rows"]:
            break
        if not data["data"]:
            raise ValueError("Incomplete Metrika report")
    for host, rows in grouped.items():
        await store("visits", host, rows)


async def leads(db, start, end, host=None):
    query = (
        select(TutorLead.landing_path, TutorLead.source, func.count())
        .where(
            TutorLead.created_at >= start,
            TutorLead.created_at < end,
            TutorLead.source.in_(("google", "yandex")),
        )
        .group_by(TutorLead.landing_path, TutorLead.source)
    )
    if host:
        query = query.where(TutorLead.landing_host == host)
    return list(await db.execute(query))


async def metrics(db, host, start: date, end: date):
    """Page-level counts. End date is exclusive. No raw lead data in this query."""
    stats = defaultdict(
        lambda: dict(clicks=0, impressions=0, visits=0, leads=0, weighted=0, queries=Counter())
    )
    records = await db.scalars(
        select(Snapshot).where(
            Snapshot.day >= start,
            Snapshot.day < end,
            Snapshot.host == host,
            Snapshot.feed.in_(("yandex", "google", "visits")),
        )
    )
    for snap in records:
        for path, row in snap.data.items():
            p = stats[path]
            if snap.feed == "visits":
                p["visits"] += row
                continue
            n = row.get("impressions", 0)
            p["impressions"] += n
            p["clicks"] += row.get("clicks", 0)
            p["weighted"] += row.get("position", 0) * n
            p["queries"].update(row.get("queries", {}))
            if row.get("query"):
                p["queries"][row["query"]] += 1
    for path, _, count in await leads(
        db,
        datetime.combine(start, datetime.min.time()),
        datetime.combine(end, datetime.min.time()),
        host,
    ):
        stats[path or "(неизвестно)"]["leads"] += count
    for p in stats.values():
        p["position"] = round(p.pop("weighted") / max(1, p["impressions"]), 1)
        p["ctr"] = round(100 * p["clicks"] / max(1, p["impressions"]), 2)
        p["queries"] = list(dict(p["queries"].most_common(5)))
    return dict(stats)
