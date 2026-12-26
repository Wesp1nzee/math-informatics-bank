"""Policy is local code. A model can propose a title or a path, never approve a change."""

import re
from collections import Counter
from datetime import timedelta

from sqlalchemy import func, select

from app.db.base import utcnow
from app.domains.articles.models import Article
from app.domains.articles.schemas import ArticleContent, ArticleCreate
from app.domains.articles.service import create_draft, publish_article, unpublish_article
from app.domains.seo.ai import UNSAFE, Draft, UnsafeOutput
from app.domains.seo.analytics import metrics
from app.domains.seo.models import Change, Snapshot, State
from app.domains.seo.router import Page, active


def words(s):
    return set(re.findall(r"[а-яёa-z0-9]+", s.lower()))


def topic(s):
    return {w for w in words(s) if len(w) > 3 or w.isdigit() or w in ("огэ", "егэ")}


def usable(page):
    return "title" in page and all(
        issue.startswith(("дубль", "нет входящих")) for issue in page["issues"]
    )


def subjects(terms):
    return {stem for stem in ("математик", "информатик") if any(t.startswith(stem) for t in terms)}


def relevant(left, right):
    # Shared template words or a matching task number are not evidence of relevance.
    for a, b in (
        (subjects(left), subjects(right)),
        (left & {"огэ", "егэ"}, right & {"огэ", "егэ"}),
    ):
        if a and b and a.isdisjoint(b):
            return False
    generic = words(
        "mimir задача задачи задач задание задания заданий разбор разборы разбором "
        "решения решение решениями ошибки примеры темы полный подготовка структура "
        "типичные статьи школьников классы класс баллы проверить"
    )
    return any(len(t) > 3 and not t.isdigit() for t in (left & right) - generic) or bool(
        subjects(left) & subjects(right)
    )


def candidates(path, pages):
    page = pages[path]
    original = topic(page["title"] + " " + page["h1"])
    scores = {}
    for target, other in pages.items():
        if target in (path, "/privacy", "/") or not usable(other):
            continue
        if UNSAFE.search(other["title"]):
            continue
        if target in page["links"] and target not in page["related"]:
            continue
        destination = topic(other["h1"] + " " + other["title"])
        if not relevant(original, destination):
            continue
        scores[target] = len(original & destination) + (not other.get("inbound")) * 2
    return {
        key: pages[key]["title"][:160] for key in sorted(scores, key=scores.get, reverse=True)[:8]
    }


def rank(pages, stats, month):
    demand = Counter(term for row in stats.values() for term in row["queries"])
    topics = set().union(*(topic(p.get("title", "")) for p in pages.values()))
    result = []
    for path, p in pages.items():
        if path == "/privacy" or not usable(p):
            continue
        signals = {}
        row = stats.get(path, {})
        n = row.get("impressions", 0)
        if n >= 30 and row["ctr"] < 3:
            signals["низкий CTR"] = 3
        if n >= 20 and 4 <= row["position"] <= 20:
            signals["позиции 4–20"] = 3
        if row.get("visits", 0) >= 20 and not row["leads"]:
            signals["посещения без заявок"] = 5
        if row.get("leads"):
            signals["есть заявки"] = 2
        if p["issues"]:
            signals["дубли или нет входящих ссылок"] = 3
        if any(demand[q] > 1 for q in row.get("queries", [])):
            signals["конкуренция страниц"] = 2
        if any(topic(q) - topics for q in row.get("queries", [])):
            signals["не раскрыта тема запроса"] = 2
        if not signals:
            continue
        if (month in range(2, 7) and re.search("огэ|егэ", p["title"], re.I)) or (
            month in (8, 9) and "класс" in p["title"]
        ):
            signals["сезонный спрос"] = 1
        result.append((sum(signals.values()), n, path, ", ".join(signals)))
    return sorted(result, reverse=True)


def validate_page(path, pages, proposal):
    source = pages[path]
    choices = candidates(path, pages)
    if len(set(proposal.paths)) != len(proposal.paths) or not set(proposal.paths) <= choices.keys():
        raise UnsafeOutput("Unknown link")
    basis = " ".join(source[k] for k in ("title", "description", "h1"))
    new = proposal.title + " " + proposal.description
    common = words(
        "и или на к по от с со для из за в во как что это о об у "
        "до примеры пример задачи решение разбор"
    )
    if (
        UNSAFE.search(new)
        or words(new) - words(basis) - common
        or not topic(proposal.title) & topic(source["title"])
        or subjects(words(source["title"])) != subjects(words(proposal.title))
        or {t for t in words(proposal.title) if t.isnumeric() or t in {"огэ", "егэ"}}
        != {t for t in words(source["title"]) if t.isnumeric() or t in {"огэ", "егэ"}}
        or any(path != url and proposal.title == other.get("title") for url, other in pages.items())
    ):
        raise UnsafeOutput("Unverified text")
    return Page(
        title=proposal.title,
        description=proposal.description,
        links=[{"path": p, "label": choices[p]} for p in proposal.paths],
    ).model_dump()


def gate_key(cfg):
    return "control:" + cfg.host


async def control(db, cfg, lock=False):
    key = gate_key(cfg)
    row = await db.get(State, key, with_for_update=lock, populate_existing=True)
    if not row:
        row = State(key=key, value={"since": utcnow().isoformat(), "paused": False})
        db.add(row)
        await db.flush()
    return row


async def permitted(db, cfg, path):
    ctrl = (await control(db, cfg, True)).value
    now = utcnow()
    if (
        not cfg.autopublish
        or not cfg.bot_token
        or ctrl["paused"]
        or ctrl["since"] > (now - timedelta(days=14)).isoformat()
    ):
        return False
    if (
        await db.scalar(
            select(func.count())
            .select_from(Snapshot)
            .where(
                Snapshot.host == cfg.host,
                Snapshot.feed == "audit",
                Snapshot.day >= now.date() - timedelta(days=15),
            )
        )
        < 14
    ):
        return False
    if await db.scalar(
        select(Change.id)
        .where(Change.path == path, Change.applied > now - timedelta(days=28))
        .limit(1)
    ):
        return False
    count = await db.scalar(
        select(func.count())
        .select_from(Change)
        .where(Change.kind == "page", Change.applied > now - timedelta(days=7))
    )
    return count < 3


def visible(page):
    return {k: page.get(k) for k in ("title", "description", "related", "h1")}


async def propose(db, cfg, path, pages, proposal, reason, can_publish):
    after = validate_page(path, pages, proposal)
    before = visible(pages[path])
    if (
        before["title"] == after["title"]
        and before["description"] == after["description"]
        and before["related"] == proposal.paths
    ):
        return
    live = can_publish and await permitted(db, cfg, path)
    pending = await db.scalar(
        select(Change).where(
            Change.kind == "page",
            Change.host == cfg.host,
            Change.path == path,
            Change.status == "preview",
        )
    )
    if pending:
        if not live and pending.after == after:
            return
        pending.status = "superseded"
    change = Change(
        host=cfg.host,
        path=path,
        kind="page",
        status="live" if live else "preview",
        before=before,
        after=after,
        reason=reason,
        applied=utcnow() if live else None,
    )
    if live and (last := await active(db, path, cfg.host)):
        last.status = "superseded"
        change.before = {**before, "previous": last.id}
    db.add(change)
    await db.flush()
    return change


def article_payload(draft):
    blocks = []
    for section in draft.sections:
        for kind, value in (("heading", section.heading), ("paragraph", section.body)):
            data = {"kind": kind, "children": [{"type": "text", "text": value}]}
            if kind == "heading":
                data["level"] = 2
            blocks.append({"id": f"part-{len(blocks)}", "type": "rich_text", "data": data})
    return ArticleCreate(
        **draft.model_dump(exclude={"sections"}), content=ArticleContent(version=2, blocks=blocks)
    )


async def new_article(db, cfg, draft: Draft, reason):
    payload = article_payload(draft)
    if await db.scalar(
        select(Article.id)
        .where((Article.slug == draft.slug) | (Article.title == draft.title))
        .limit(1)
    ):
        return
    article = await create_draft(db, payload)
    change = Change(
        host=cfg.host,
        path="/articles/" + draft.slug,
        kind="article",
        status="draft",
        after={"id": article.id, "draft": draft.model_dump()},
        reason=reason,
    )
    db.add(change)
    await db.flush()
    return change


async def decide(db, cfg, change_id, action):
    change = await db.get(Change, change_id, with_for_update=True, populate_existing=True)
    if not change or change.host != cfg.host:
        return "Изменение не найдено."
    if action == "rollback" and change.status == "live":
        if change.kind == "page":
            if previous := change.before.get("previous"):
                last = await db.get(Change, previous)
                last.status = "live"
        else:
            stored = await db.get(Article, change.after["id"], with_for_update=True)
            if (
                not stored
                or not stored.is_published
                or stored.slug != change.after["draft"]["slug"]
            ):
                return "Публикация уже снята или изменена."
            await unpublish_article(db, change.after["id"])
        change.status = "rolled_back"
        return f"Изменение №{change.id} отменено."
    if change.status != "draft" or change.kind != "article":
        return "Действие устарело."
    if action == "approve":
        if (await control(db, cfg, True)).value["paused"]:
            return "Публикации приостановлены."
        # A previous preview cannot approve an article subsequently edited by an admin.
        article = await db.get(Article, change.after["id"], with_for_update=True)
        payload = article_payload(Draft.model_validate(change.after["draft"]))
        if (
            not article
            or article.is_published
            or article.content != payload.content.model_dump(mode="json")
            or article.title != payload.title
            or article.slug != payload.slug
            or article.description != payload.description
            or article.exam != payload.exam
            or not article.subject
            or article.subject.slug != payload.subject
        ):
            return "Черновик изменился. Нужна повторная проверка."
        await publish_article(db, article.id)
        change.status = "live"
        change.applied = utcnow()
        return f"Опубликовано {cfg.origin}{change.path}"
    if action in ("reject", "revise"):
        change.status = "rejected" if action == "reject" else "revise"
        return "Отклонено." if action == "reject" else "Отправлено на доработку."
    return "Неизвестная команда."


def declined(period):
    if not period:
        return False
    before, after = period["before"], period["after"]
    if not before or not after:
        return False
    return (before["leads"] >= 3 and after["leads"] < before["leads"] * 0.7) or (
        before["clicks"] >= 30
        and after["clicks"] < before["clicks"] * 0.7
        and after["leads"] <= before["leads"]
    )


async def evaluate(db, cfg):
    today = utcnow().date()
    changes = await db.scalars(
        select(Change).where(Change.host == cfg.host, Change.status == "live")
    )
    messages = []
    for change in changes:
        start = change.applied.date()
        for days in (7, 14, 28):
            if (today - start).days < days or str(days) in change.results:
                continue
            delta = timedelta(days=days)
            before = (await metrics(db, cfg.host, start - delta, start)).get(change.path, {})
            after = (await metrics(db, cfg.host, start, start + delta)).get(change.path, {})
            change.results = {**change.results, str(days): {"before": before, "after": after}}
            status = f"№{change.id} за {days} дн. {change.path}"
            if days == 28 and declined(change.results[str(days)]):
                messages.append(
                    f"Проверить №{change.id}. Снижение показателей, автоправки отложены."
                )
            if not before or not after:
                messages.append(status + " — недостаточно данных")
            else:
                messages.append(
                    status + f" — заявки {before['leads']} → {after['leads']}, "
                    f"клики {before['clicks']} → {after['clicks']}"
                )
    return messages
