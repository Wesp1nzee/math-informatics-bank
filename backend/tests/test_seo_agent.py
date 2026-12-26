import json
from datetime import timedelta

import httpx
import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.db.base import utcnow
from app.db.session import session_scope
from app.domains.seo import ai, analytics, audit, decisions
from app.domains.seo.config import Config
from app.domains.seo.models import Change, Snapshot, Usage
from app.domains.seo.telegram import handle, preview, report
from app.domains.seo.worker import Worker, verify
from app.domains.subjects.models import Subject

CFG = Config(
    host="test.ru",
    owner_id=42,
    bot_token="unit-test-token",
    deepseek_key="unit-test",
    autopublish=True,
)
TITLE = "Математика и информатика для школьников"
DESC = "Решение задач по математике для школьников с разбором примеров и ошибок."
NEW = "Информатика и математика для школьников"
PROPOSAL = ai.Proposal(title=NEW, description=DESC, paths=["/lesson"])
PAGES = {
    "/": dict(title=TITLE, h1="Математика", description=DESC, issues=[], links=[], related=[]),
    "/lesson": dict(
        title="Математика для школьников",
        h1="Математика",
        description=DESC,
        issues=[],
        links=[],
        related=[],
    ),
}
TODAY = utcnow().date()


def update(data, user=42):
    return {
        "callback_query": {
            "data": data,
            "from": {"id": user},
            "message": {"chat": {"type": "private", "id": 42}},
        }
    }


async def warm(db):
    ctrl = await decisions.control(db, CFG)
    ctrl.value = {"since": (utcnow() - timedelta(days=15)).isoformat(), "paused": False}
    for age in range(14):
        db.add(
            Snapshot(
                feed="audit",
                day=TODAY - timedelta(days=age),
                host=CFG.host,
                data={"pages": PAGES, "issues": []},
            )
        )
    await db.flush()


@pytest.mark.asyncio
async def test_publication_gate_and_versioned_rollback(client):
    async with session_scope() as db:
        item = await decisions.propose(db, CFG, "/", PAGES, PROPOSAL, "CTR", True)
        assert item.status == "preview"
        assert await decisions.propose(db, CFG, "/", PAGES, PROPOSAL, "CTR", True) is None
    assert (await client.get("/api/v1/seo/page?path=/")).json() is None
    async with session_scope() as db:
        await warm(db)
        ctrl = await decisions.control(db, CFG)
        ctrl.value = {**ctrl.value, "paused": True}
        assert not await decisions.permitted(db, CFG, "/")
        ctrl.value = {**ctrl.value, "paused": False}
        live = await decisions.propose(db, CFG, "/", PAGES, PROPOSAL, "CTR", True)
        assert live.status == "live"
        assert not await decisions.permitted(db, CFG, "/")
        assert await decisions.permitted(db, CFG, "/other")
        for path in ["/one", "/two"]:
            db.add(
                Change(
                    host=CFG.host,
                    path=path,
                    kind="page",
                    status="live",
                    reason="CTR",
                    applied=utcnow(),
                    after=live.after,
                )
            )
        assert not await decisions.permitted(db, CFG, "/other")
    url = "/api/v1/seo/page?path=/"
    result = await client.get(url, headers={"host": CFG.host})
    assert result.json() == {
        "title": NEW,
        "description": DESC,
        "links": [{"path": "/lesson", "label": PAGES["/lesson"]["title"]}],
    }
    assert (await client.get(url)).json() is None
    assert (await client.get("/api/v1/seo/page?path=//example.org")).status_code == 422
    assert (await client.post(url)).status_code == 405
    async with session_scope() as db:
        assert not await handle(db, CFG, update(f"rollback:{live.id}", 43))
        assert "отменено" in (await handle(db, CFG, update(f"rollback:{live.id}")))[0][0]
        assert "устарело" in (await handle(db, CFG, update(f"rollback:{live.id}")))[0][0]
    assert (await client.get(url, headers={"host": CFG.host})).json() is None


@pytest.mark.asyncio
async def test_article_requires_owner_and_current_preview(client):
    draft = ai.Draft(
        slug="proverka-uravneniya",
        subject="matematika",
        exam="ОГЭ",
        title=TITLE,
        description=DESC,
        sections=[dict(heading=h, body=DESC) for h in ("Задача", "Решение", "Проверка")],
    )
    async with session_scope() as db:
        db.add(Subject(slug=draft.subject, label="Математика"))
        change = await decisions.new_article(db, CFG, draft, "Новый разбор")
        assert "Решение" in preview(change)[0]
    url = "/api/v1" + change.path
    assert (await client.get(url)).status_code == 404
    async with session_scope() as db:
        assert not await handle(db, CFG, update(f"approve:{change.id}", 5))
        assert "Опубликовано" in (await handle(db, CFG, update(f"approve:{change.id}")))[0][0]
        assert "устарело" in (await handle(db, CFG, update(f"approve:{change.id}")))[0][0]
    assert (await client.get(url)).status_code == 200
    async with session_scope() as db:
        await decisions.decide(db, CFG, change.id, "rollback")
        assert await decisions.new_article(db, CFG, draft, "Дубль") is None
    assert (await client.get(url)).status_code == 404


@pytest.mark.asyncio
async def test_fallback_after_failed_render(client):
    async with session_scope() as db:
        await warm(db)
        change = await decisions.propose(db, CFG, "/", PAGES, PROPOSAL, "CTR", True)
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda req: httpx.Response(502))
    ) as browser:
        assert not await verify(browser, CFG, change)
    async with session_scope() as db:
        assert (await db.get(Change, change.id)).status == "rolled_back"


def test_invalid_proposals_and_budget_settings():
    with pytest.raises(ValidationError):
        Config(host="test.ru", budget=16)
    with pytest.raises(ValidationError):
        ai.Proposal(title=NEW, description=DESC, paths=["//evil.org/"])
    for invalid in [
        dict(title="Математика для школьников за 10 рублей"),
        dict(paths=["/admin"]),
        dict(paths=["/lesson", "/lesson"]),
        dict(description=DESC + " скидка"),
    ]:
        with pytest.raises(ai.UnsafeOutput):
            decisions.validate_page("/", PAGES, PROPOSAL.model_copy(update=invalid))


def ai_response():
    return httpx.Response(
        200,
        json={
            "usage": {"prompt_tokens": 100, "completion_tokens": 100},
            "choices": [
                {"finish_reason": "stop", "message": {"content": PROPOSAL.model_dump_json()}}
            ],
        },
    )


@pytest.mark.asyncio
async def test_reserve_cache_and_cap(client):
    calls = []

    def mock(request):
        calls.append(request)
        return ai_response()

    async with httpx.AsyncClient(transport=httpx.MockTransport(mock)) as api:
        for _ in range(2):
            assert await ai.generate(api, CFG, "page", {"x": 1}) == PROPOSAL
        assert len(calls) == 1
        async with session_scope() as db:
            assert await ai.spent(db) == 150
            db.add(Usage(micro_usd=14999849, signature="spent"))
        with pytest.raises(ai.BudgetExceeded):
            await ai.generate(api, CFG, "page", {"x": 2})
        assert len(calls) == 1


@pytest.mark.asyncio
async def test_leads_and_end_to_end_with_private_data(client):
    lead = dict(
        contact="@example_name",
        name="Тестовый контакт",
        exam="other",
        consent=True,
        source="google",
        landing_path="/",
    )
    headers = {"host": CFG.host}
    url = "/api/v1/tutor-leads"
    assert (await client.post(url, json=lead, headers=headers)).json()["id"] > 0
    assert (await client.post(url, json={**lead, "website": "spam"}, headers=headers)).json()[
        "id"
    ] == 0
    assert (await client.post(url, json={**lead, "landing_path": "/?private=1"})).status_code == 422
    async with session_scope() as db:
        await warm(db)
        assert "за 28 дней: 1" in await report(db, CFG, "/leads")
        assert not await analytics.leads(db, utcnow() - timedelta(days=1), utcnow(), "old.ru")
        for feed in ("yandex", "google", "visits"):
            data = (
                {"/": 30}
                if feed == "visits"
                else {
                    "/": {"impressions": 200, "position": 6, "clicks": 2, "query": "private term"}
                }
            )
            db.add(Snapshot(host=CFG.host, feed=feed, day=TODAY - timedelta(days=2), data=data))
    sent = []

    def mock(request):
        if request.url.host == "api.deepseek.com":
            text = request.content.decode()
            assert (
                "private term" not in text
                and lead["contact"] not in text
                and lead["name"] not in text
            )
            return ai_response()
        if request.url.host == "api.telegram.org":
            sent.append(json.loads(request.content)["text"])
            return httpx.Response(200, json={"result": True})
        title = NEW if sent or mock.first else TITLE
        mock.first = True
        links = '<div data-seo-links><a href="/lesson">Урок</a></div>' if title == NEW else ""
        return httpx.Response(
            200,
            text=f'<title>{title}</title><meta name="description" content="{DESC}">'
            f'<link rel="canonical" href="{CFG.origin}/"><h1>Математика</h1>'
            f'<script type="application/ld+json">{{}}</script>{links}',
        )

    mock.first = False
    async with httpx.AsyncClient(transport=httpx.MockTransport(mock)) as api:
        # Cached feed rows alone cannot authorize an edit after credentials are removed.
        await Worker(api, CFG).optimize()
        async with session_scope() as db:
            assert (await db.scalar(select(Change))).status == "preview"
        assert len(sent) == 1
        sent.clear()
        mock.first = False
        connected = Config(
            **CFG.model_dump(exclude={"yandex_token", "google_file", "metrika_id"}),
            yandex_token="test",
            google_file="test.json",
            metrika_id=1,
        )
        worker = Worker(api, connected)
        await worker.optimize()
        await worker.optimize()
    assert len(sent) == 1
    async with session_scope() as db:
        item = await db.scalar(select(Change).where(Change.status == "live"))
        assert item.results["verified"] and item.status == "live"


@pytest.mark.asyncio
async def test_reports_import_idempotent(client, monkeypatch):
    cfg = CFG.model_copy(update={"metrika_id": 1, "google_file": "test.json"})
    monkeypatch.setattr(analytics, "google_token", lambda filename: "x")
    day = (TODAY - timedelta(days=3)).isoformat()

    def mock(request):
        if request.url.path.endswith("/user"):
            return httpx.Response(200, json={"user_id": 1})
        if request.url.path.endswith("/summary"):
            return httpx.Response(200, json={"searchable_pages_count": 80})
        if request.url.path.endswith("/list"):
            return httpx.Response(
                200,
                json={
                    "count": 1,
                    "text_indicator_to_statistics": [
                        {
                            "text_indicator": {"value": cfg.origin + "/"},
                            "statistics": [
                                {"field": k, "date": day, "value": v}
                                for k, v in (("IMPRESSIONS", 50), ("CLICKS", 2), ("POSITION", 10))
                            ],
                        }
                    ],
                },
            )
        if request.url.path.endswith("/data"):
            return httpx.Response(
                200,
                json={
                    "total_rows": 1,
                    "data": [
                        {
                            "dimensions": [{"name": day}, {"name": cfg.origin + "/?ref=x"}],
                            "metrics": [5],
                        }
                    ],
                },
            )
        keys = [day, cfg.origin + "/", "решение задач"][
            : len(json.loads(request.content)["dimensions"])
        ]
        return httpx.Response(
            200, json={"rows": [dict(keys=keys, clicks=1, impressions=50, position=6)]}
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(mock)) as api:
        for _ in range(2):
            await analytics.google(api, cfg, cfg.host)
            await analytics.yandex(api, cfg, cfg.host)
            await analytics.metrika(api, cfg)
    async with session_scope() as db:
        row = (await analytics.metrics(db, cfg.host, TODAY - timedelta(days=7), TODAY))["/"]
        assert row == dict(
            ctr=3,
            impressions=100,
            clicks=3,
            visits=5,
            position=8,
            leads=0,
            queries=["решение задач"],
        )


def test_sitemap_and_indexability():
    xml = "<urlset><url><loc>https://test.ru/lesson</loc></url></urlset>"
    assert audit.paths(xml, CFG.origin) == ["/lesson"]
    with pytest.raises(ValueError):
        audit.paths(xml.replace("test.ru", "third.party"), CFG.origin)
    response = httpx.Response(200, text='<meta name="robots" content="noindex">')
    assert "noindex" in audit.inspect_page(response, CFG.origin, "/")["issues"]


@pytest.mark.asyncio
async def test_failed_calls_keep_reserve_and_monitor_continues(client):
    def mock(request):
        if request.url.host == "api.deepseek.com":
            raise httpx.ReadTimeout("timeout")
        if request.url.path == "/api/health":
            return httpx.Response(200, json={"database": True})
        return httpx.Response(200, text="<h1>mimir</h1>")

    async with httpx.AsyncClient(transport=httpx.MockTransport(mock)) as api:
        worker = Worker(api, CFG)
        with pytest.raises(httpx.ReadTimeout):
            await ai.generate(api, CFG, "page", {})
        await worker.monitor()
        async with session_scope() as db:
            assert await ai.spent(db) > 0
            assert await db.get(Snapshot, ("health", CFG.host, TODAY))


@pytest.mark.asyncio
async def test_edited_article_cannot_be_approved_from_old_button(client):
    from app.domains.articles.models import Article

    draft = ai.Draft(
        slug="algebra-proverka",
        subject="matematika",
        exam="ОГЭ",
        title=TITLE,
        description=DESC,
        sections=[dict(heading=h, body=DESC) for h in ("Задача", "Решение", "Проверка")],
    )
    async with session_scope() as db:
        db.add(Subject(slug=draft.subject, label="Математика"))
        change = await decisions.new_article(db, CFG, draft, "Редакторская проверка")
        article = await db.get(Article, change.after["id"])
        article.title = "Изменённый вариант"
        assert "изменился" in await decisions.decide(db, CFG, change.id, "approve")
        assert not article.is_published
        assert "доработку" in await decisions.decide(db, CFG, change.id, "revise")
        assert "устарело" in await decisions.decide(db, CFG, change.id, "approve")


@pytest.mark.asyncio
async def test_comparison_windows_are_idempotent(client):
    async with session_scope() as db:
        item = Change(
            host=CFG.host,
            path="/",
            kind="page",
            status="live",
            reason="CTR",
            applied=utcnow() - timedelta(days=29),
            after={},
        )
        db.add(item)
        for day, clicks in [(30, 50), (20, 12)]:
            db.add(
                Snapshot(
                    day=TODAY - timedelta(days=day),
                    host=CFG.host,
                    feed="google",
                    data={"/": {"impressions": 200, "clicks": clicks}},
                )
            )
        assert await decisions.evaluate(db, CFG)
        assert not await decisions.evaluate(db, CFG)
        assert set(item.results) == {"7", "14", "28"}
        assert decisions.declined(item.results["28"])


@pytest.mark.asyncio
async def test_migration_flags_chains_and_lost_query(monkeypatch):
    from scripts import site_move

    async def successful(*args):
        return {"issues": [], "pages": {"/": {}, "/lesson": {}}}

    async def health(*args):
        return None

    monkeypatch.setattr(site_move, "health", health)
    monkeypatch.setattr(site_move, "crawl", successful)

    def mock(request):
        location = site_move.NEW + request.url.path
        return httpx.Response(
            302 if request.url.path == "/lesson" else 301, headers={"location": location}
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(mock)) as browser:
        result = await site_move.check(
            browser, {"origin": site_move.OLD, "paths": ["/", "/lesson"]}, True
        )
        assert result == ["Check 301 /lesson", "Check 301 /zadachi?page=2&utm_source=move"]


def test_related_pages_require_more_than_template_words_and_same_number():
    original = decisions.topic("ОГЭ по математике Задание 3 Вероятность полный разбор")
    assert decisions.relevant(original, decisions.topic("Математика ОГЭ"))
    for title in (
        "Задание 3 ОГЭ по информатике полный разбор",
        "ЕГЭ по математике Вероятность",
        "Задание 3 полный разбор",
    ):
        assert not decisions.relevant(original, decisions.topic(title))


@pytest.mark.asyncio
async def test_daily_redirect_check_includes_www_and_query_string():
    cfg = Config(host="new.test", previous_host="old.test")
    seen = []

    def mock(request):
        seen.append(str(request.url))
        redirect = str(request.url.copy_with(host=cfg.host))
        if request.url.host.startswith("www.") and request.url.query:
            redirect = redirect.split("?")[0]
        return httpx.Response(301, headers={"location": redirect})

    async with httpx.AsyncClient(transport=httpx.MockTransport(mock)) as browser:
        with pytest.raises(ValueError):
            await Worker(browser, cfg).redirects()
    assert len(seen) == 4


def test_bad_configuration_does_not_log_secrets():
    with pytest.raises(ValidationError) as error:
        Config(host="test.ru", bot_token="do-not-print")
    assert "do-not-print" not in str(error.value)
