"""One worker per PostgreSQL database. Jobs have separate transactions and failure states."""

import asyncio
import logging
from datetime import timedelta
from pathlib import Path

import httpx
from pydantic import ValidationError
from sqlalchemy import select, text

from app.db.base import utcnow
from app.db.session import get_engine, session_scope
from app.domains.seo import ai, analytics, audit, decisions
from app.domains.seo.config import Config
from app.domains.seo.models import Change, Snapshot, State
from app.domains.seo.telegram import Bot, latest, preview, report

log = logging.getLogger(__name__)


async def verify(client, cfg, change):
    expected = change.after
    for attempt in range(2):
        try:
            page = audit.inspect_page(
                await client.get(cfg.origin + change.path), cfg.origin, change.path
            )
            if (
                not page["issues"]
                and page["title"] == expected["title"]
                and page["description"] == expected["description"]
                and page["h1"] == change.before["h1"]
                and page["related"] == [link["path"] for link in expected["links"]]
            ):
                async with session_scope() as db:
                    row = await db.get(Change, change.id)
                    row.results = {**row.results, "verified": True}
                return True
        except httpx.HTTPError, ValueError:
            pass
        if not attempt:
            await asyncio.sleep(1)
    async with session_scope() as db:
        await decisions.decide(db, cfg, change.id, "rollback")
    return False


class Worker:
    def __init__(self, client, cfg):
        self.client = client
        self.cfg = cfg
        self.bot = Bot(client, cfg)

    async def alert(self, key, message):
        key = "failure:" + key
        async with session_scope() as db:
            prior = await db.get(State, key)
            if (prior.value.get("error", "") if prior else "") == message:
                return
        try:
            await self.bot.send(f"{key[8:]} · " + (message or "Восстановлено"))
        except httpx.HTTPError:
            log.warning("Cannot send alert")
            return
        async with session_scope() as db:
            await db.merge(State(key=key, value={"error": message} if message else {}))

    async def job(self, name, interval, fn, *args):
        key = "job:" + self.cfg.host + ":" + name
        try:
            now = utcnow()
            async with session_scope() as db:
                prior = await db.get(State, key)
                if prior and prior.value["next"] > now.isoformat():
                    return
            await fn(*args)
            await self.alert(name, "")
            delay = interval
        except Exception as exc:
            code = type(exc).__name__
            if isinstance(exc, httpx.HTTPStatusError):
                code += f" HTTP {exc.response.status_code}"
            log.warning("Job %s failed (%s)", name, code)
            await self.alert(name, code)
            delay = min(interval, 3600)
        async with session_scope() as db:
            await db.merge(
                State(key=key, value={"next": (now + timedelta(seconds=delay)).isoformat()})
            )

    async def monitor(self):
        await audit.health(self.client, self.cfg.origin)
        async with session_scope() as db:
            now = utcnow()
            await db.merge(
                Snapshot(
                    feed="health",
                    host=self.cfg.host,
                    day=now.date(),
                    data={"updated": now.isoformat()},
                )
            )
            rows = await db.scalars(
                select(Change).where(
                    Change.host == self.cfg.host, Change.kind == "page", Change.status == "live"
                )
            )
            unverified = [
                row
                for row in rows
                if not row.results.get("verified") and row.applied < now - timedelta(minutes=2)
            ]
        for row in unverified:
            if not await verify(self.client, self.cfg, row):
                await self.bot.send(f"Автооткат №{row.id} после перезапуска.")

    async def redirects(self):
        for prefix in ("", "www."):
            for path in ("/", "/zadachi?page=2&utm_source=move"):
                old = f"https://{prefix}{self.cfg.previous_host}{path}"
                response = await self.client.get(old, follow_redirects=False)
                if (
                    response.status_code != 301
                    or response.headers.get("location") != self.cfg.origin + path
                ):
                    raise ValueError("Check old domain redirects")

    async def audit(self):
        cfg = self.cfg
        result = await audit.crawl(self.client, cfg.origin)
        today = utcnow().date()
        async with session_scope() as db:
            old = await latest(db, cfg.host, "audit")
            if old:
                missing = set(old.data["pages"]) - result["pages"].keys()
                if missing:
                    result["issues"].append(f"Из карты пропало {len(missing)} URL")
            await db.merge(Snapshot(feed="audit", host=cfg.host, day=today, data=result))
            await decisions.control(db, cfg)
        await self.alert("Проверка сайта", "\n".join(result["issues"][:10]))
        if cfg.renewal and (cfg.renewal - today).days <= 45:
            await self.alert("Продление", f"Проверьте срок старого домена до {cfg.renewal}")

    async def optimize(self):
        cfg = self.cfg
        today = utcnow().date()
        async with session_scope() as db:
            snapshot = await db.get(Snapshot, ("audit", cfg.host, today))
            if not snapshot:
                raise ValueError("No current audit")
            pages = snapshot.data["pages"]
            stats = await analytics.metrics(db, cfg.host, today - timedelta(days=28), today)
            ranked = decisions.rank(pages, stats, today.month)
            evaluations = await decisions.evaluate(db, cfg)
            recent = await db.scalars(
                select(Change).where(
                    Change.host == cfg.host, Change.applied > utcnow() - timedelta(days=56)
                )
            )
            # Leave declines for manual review instead of compounding an unsuccessful change.
            excluded = {
                row.path
                for row in recent
                if row.applied > utcnow() - timedelta(days=28)
                or decisions.declined(row.results.get("28"))
            }
            lines = [f"{path} · {reason}" for _, _, path, reason in ranked]
            await db.merge(Snapshot(feed="ideas", host=cfg.host, day=today, data={"lines": lines}))
            feeds = [await latest(db, cfg.host, feed) for feed in ("google", "yandex", "visits")]
            ready = bool(cfg.google_file and cfg.yandex_token and cfg.metrika_id) and all(
                feed and feed.day >= today - timedelta(days=5) for feed in feeds
            )
            ready = ready and not any(
                any(
                    signal in err
                    for signal in (
                        "карта сайта",
                        "пропало",
                        "robots.txt",
                        "noindex",
                        "canonical",
                        "HTTP 5",
                    )
                )
                for err in snapshot.data["issues"]
            )
        if evaluations:
            await self.bot.send("\n".join(evaluations))
        if not cfg.deepseek_key or not cfg.budget:
            return
        attempts = 0
        for _, _, path, reason in ranked:
            if path in excluded or attempts >= 3:
                continue
            attempts += 1
            base = pages[path]
            choices = decisions.candidates(path, pages)
            context = {k: base[k] for k in ("title", "description", "h1")}
            # Never include a raw referrer, query or lead in a prompt.
            public_words = decisions.topic(" ".join(context.values()))
            queries = stats.get(path, {}).get("queries", [])
            terms = sorted(public_words & decisions.topic(" ".join(queries)))
            context.update(options=choices, reason=reason, relevant_words=terms)
            if ai.UNSAFE.search(str(context)):
                continue
            try:
                proposal = await ai.generate(self.client, cfg, "page", context)
                current = audit.inspect_page(
                    await self.client.get(cfg.origin + path), cfg.origin, path
                )
                if current["issues"] or decisions.visible(current) != decisions.visible(base):
                    continue
                # Validate destinations against both the audited list and their current status.
                if any(target not in choices for target in proposal.paths):
                    continue
                if ready and cfg.autopublish:
                    destinations = await asyncio.gather(
                        *(self.client.get(cfg.origin + target) for target in proposal.paths)
                    )
                    if any(response.status_code != 200 for response in destinations):
                        continue
                async with session_scope() as db:
                    change = await decisions.propose(db, cfg, path, pages, proposal, reason, ready)
            except ai.UnsafeOutput, ValidationError:
                log.info("Declined unsafe recommendation for %s", path)
                continue
            if not change:
                continue
            if change.status == "live" and not await verify(self.client, cfg, change):
                await self.bot.send(f"Автооткат №{change.id}. Не пройдена проверка {path}.")
            else:
                await self.bot.send(*preview(change))

    async def draft(self, revision=None):
        cfg = self.cfg
        if not cfg.deepseek_key or not cfg.bot_token or not cfg.budget:
            return
        async with session_scope() as db:
            snapshot = await latest(db, cfg.host, "audit")
            if not snapshot:
                raise ValueError("No audit")
            pages = snapshot.data["pages"]
            today = utcnow().date()
            stats = await analytics.metrics(db, cfg.host, today - timedelta(days=28), today)
            ranked = decisions.rank(pages, stats, today.month)
            if revision:
                context = {
                    "previous": revision.after["draft"],
                    "instruction": "Исправь и перепроверь решение, напиши заново. Новый slug.",
                    "revision": revision.id,
                }
                reason = "Повторная проверка №" + str(revision.id)
            else:
                last = await db.scalar(
                    select(Change)
                    .where(Change.kind == "article", Change.host == cfg.host)
                    .order_by(Change.id.desc())
                    .limit(1)
                )
                if last and last.created_at > utcnow() - timedelta(days=7):
                    return
                topics = [
                    p
                    for _, _, p, _ in ranked
                    if p.startswith(("/matematika/", "/informatika/", "/articles/"))
                ]
                topics = topics or [
                    p for p in pages if "/zadanie-" in p and decisions.usable(pages[p])
                ]
                if not topics:
                    return
                path = topics[(today.toordinal() // 7) % min(len(topics), 5)]
                context = {
                    "topic": pages[path]["title"],
                    "week": str(today.isocalendar()[:2]),
                    "avoid": [
                        p["title"]
                        for p in pages.values()
                        if p.get("title") and not ai.UNSAFE.search(p["title"])
                    ][:100],
                }
                reason = "Новая задача с разбором по теме " + path
        if ai.UNSAFE.search(
            str(context["topic"] if "topic" in context else context["previous"]["title"])
        ):
            return
        draft = await ai.generate(self.client, cfg, "draft", context)
        async with session_scope() as db:
            if revision:
                current = await db.get(Change, revision.id, with_for_update=True)
                if current.status != "revise":
                    return
                current.status = "revised"
            change = await decisions.new_article(db, cfg, draft, reason)
            if not change:
                raise ai.UnsafeOutput("Duplicate draft")
        await self.bot.send(*preview(change))

    async def weekly(self):
        async with session_scope() as db:
            summary = await report(db, self.cfg)
            ideas = await report(db, self.cfg, "/ideas")
            await db.merge(
                Snapshot(
                    feed="report",
                    host=self.cfg.host,
                    day=utcnow().date(),
                    data={"text": summary, "ideas": ideas},
                )
            )
        await self.bot.send(summary + "\n\n" + ideas)

    async def run_jobs(self):
        cfg = self.cfg
        while True:
            if cfg.yandex_token:
                for host in cfg.hosts:
                    await self.job(
                        "yandex:" + host, 86400, analytics.yandex, self.client, cfg, host
                    )
                if cfg.metrika_id:
                    await self.job("metrika", 86400, analytics.metrika, self.client, cfg)
            if cfg.google_file:
                for host in cfg.hosts:
                    await self.job(
                        "google:" + host, 86400, analytics.google, self.client, cfg, host
                    )
            if cfg.previous_host:
                await self.job("301:" + cfg.previous_host, 86400, self.redirects)
            await self.job("audit", 86400, self.audit)
            await self.job("optimize", 86400, self.optimize)
            await self.job("draft", 604800, self.draft)
            await self.job("report", 604800, self.weekly)
            async with session_scope() as db:
                cost = await ai.spent(db)
                revision = await db.scalar(
                    select(Change)
                    .where(Change.host == cfg.host, Change.status == "revise")
                    .order_by(Change.id)
                    .limit(1)
                )
            if revision:
                await self.job(f"revise:{revision.id}", 3600, self.draft, revision)
            await self.alert(
                "Бюджет DeepSeek",
                "Достигнуто 80% месячного лимита"
                if cfg.budget and cost >= cfg.budget * 800000
                else "",
            )
            await asyncio.sleep(45)

    async def watchdog(self, connection):
        while True:
            await connection.execute(text("SELECT 1"))
            await connection.commit()
            await self.job("health", 300, self.monitor)
            (Path.home() / ".seo-heartbeat").touch()
            await asyncio.sleep(30)


async def main():
    cfg = Config()
    async with get_engine().connect() as connection:
        if connection.dialect.name == "postgresql":
            if not await connection.scalar(text("SELECT pg_try_advisory_lock(374127)")):
                raise RuntimeError("SEO worker already running")
            await connection.commit()
        async with httpx.AsyncClient(
            timeout=15, headers={"User-Agent": "MimirSiteMonitor/1.0"}
        ) as client:
            worker = Worker(client, cfg)
            async with asyncio.TaskGroup() as jobs:
                jobs.create_task(worker.watchdog(connection))
                jobs.create_task(worker.run_jobs())
                jobs.create_task(worker.bot.poll())


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    asyncio.run(main())
