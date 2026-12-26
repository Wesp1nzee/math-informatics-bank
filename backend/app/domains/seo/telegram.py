"""Private long polling, without a public webhook. Never log a bot URL or an update."""

import asyncio
import logging
import re
from datetime import timedelta

from sqlalchemy import select

from app.db.base import utcnow
from app.db.session import session_scope
from app.domains.seo.ai import spent
from app.domains.seo.analytics import leads, metrics
from app.domains.seo.decisions import control, decide
from app.domains.seo.models import Change, Snapshot, State

log = logging.getLogger(__name__)


def preview(change):
    buttons = []
    title = f"№{change.id} · {change.path}\n{change.reason}\n"
    if change.kind == "article":
        article = change.after["draft"]
        title += (
            f"{article['title']}\n{article['description']}\n"
            f"{article['subject']} · {article['exam']}\n"
        )
        for part in article["sections"]:
            title += "\n" + part["heading"] + "\n" + part["body"] + "\n"
        if change.status == "draft":
            title += "\nПроверьте условие, ход решения и ответ до публикации."
            buttons = [("Одобрить", "approve"), ("Отклонить", "reject"), ("Доработать", "revise")]
    else:
        title += ("Опубликовано" if change.status == "live" else "Предложение") + "\n"
        for key in ("title", "description"):
            title += f"{change.before[key]}\n→ {change.after[key]}\n"
        title += "Ссылки: " + ", ".join(link["path"] for link in change.after["links"])
    if change.status == "live":
        buttons = [("Откатить", "rollback")]
    return title, [
        {"text": label, "callback_data": f"{action}:{change.id}"} for label, action in buttons
    ]


async def latest(db, host, feed):
    return await db.scalar(
        select(Snapshot)
        .where(Snapshot.host == host, Snapshot.feed == feed)
        .order_by(Snapshot.day.desc())
        .limit(1)
    )


async def report(db, cfg, command="/report"):
    today = utcnow().date()
    if command == "/budget":
        return f"DeepSeek за месяц с резервами: ${await spent(db) / 1e6:.4f} из ${cfg.budget}."
    if command == "/leads":
        rows = await leads(db, utcnow() - timedelta(days=28), utcnow())
        lines = [f"{source} · {path or 'без пути'} — {count}" for path, source, count in rows]
        return (
            "Заявки из поиска за 28 дней: "
            + str(sum(r[2] for r in rows))
            + "\n"
            + "\n".join(lines[:40])
        )
    if command == "/status":
        ctrl = (await control(db, cfg)).value
        output = [
            cfg.host,
            "Пауза"
            if ctrl["paused"]
            else "Автопубликация разрешена после 14 дней"
            if cfg.autopublish
            else "Только рекомендации",
            "Старт " + ctrl["since"][:10],
        ]
        for feed in ("health", "audit", "yandex", "google", "visits", "index"):
            snap = await latest(db, cfg.host, feed)
            output.append(f"{feed}: " + (str(snap.day) if snap else "нет данных"))
        failures = await db.scalars(select(State).where(State.key.like("failure:%")))
        output.extend(f"{f.key}: {f.value['error']}" for f in failures if f.value)
        return "\n".join(output)
    if command == "/ideas":
        ideas = await latest(db, cfg.host, "ideas")
        return (
            "\n".join(ideas.data["lines"][:15])
            if ideas and ideas.data["lines"]
            else "Пока нет предложений с достаточными данными."
        )
    lines = []
    for host in cfg.hosts:
        stats = await metrics(db, host, today - timedelta(days=28), today)
        shown = sum(s["impressions"] for s in stats.values())
        clicks = sum(s["clicks"] for s in stats.values())
        visits = sum(s["visits"] for s in stats.values())
        lines.append(
            f"{host} · 28 дней\nПоказы {shown:g}, клики {clicks:g}, "
            f"CTR {100 * clicks / max(1, shown):.2f}%, визиты {visits}"
        )
        if not shown:
            lines.append("Данных о показах пока нет.")
        if command == "/positions":
            previous = await metrics(
                db, host, today - timedelta(days=28), today - timedelta(days=14)
            )
            recent = await metrics(db, host, today - timedelta(days=14), today)
            lines.append("Позиции за две последние полные двухнедельные выборки")
            for path, row in sorted(stats.items(), key=lambda i: -i[1]["impressions"])[:15]:
                if row["impressions"]:
                    old = previous.get(path, {}).get("position") or "—"
                    new = recent.get(path, {}).get("position") or "—"
                    lines.append(f"{path} · {old} → {new}, CTR за 28 дней {row['ctr']}%")
        elif index := await latest(db, host, "index"):
            lines.append(
                f"В поиске Яндекса: {index.data.get('searchable_pages_count')}, "
                f"исключено: {index.data.get('excluded_pages_count')}"
            )
    if command == "/report":
        if audit := await latest(db, cfg.host, "audit"):
            lines.append(
                f"Проверено URL: {len(audit.data['pages'])}. Замечаний: {len(audit.data['issues'])}"
            )
            lines += audit.data["issues"][:8]
        lines.extend([await report(db, cfg, "/leads"), await report(db, cfg, "/budget")])
    return "\n".join(lines)


async def handle(db, cfg, update):
    callback = update.get("callback_query", {})
    message = callback.get("message", {}) if callback else update.get("message", {})
    chat = message.get("chat", {})
    sender = (callback or message).get("from", {})
    if (
        not cfg.owner_id
        or sender.get("id") != cfg.owner_id
        or chat.get("id") != cfg.owner_id
        or chat.get("type") != "private"
    ):
        return []
    raw = message.get("text", "").strip()
    match = re.fullmatch(r"(approve|reject|revise|rollback):(\d{1,10})", callback.get("data", ""))
    if callback and not match:
        return []
    if match:
        action, num = match.groups()
        result = await decide(db, cfg, int(num), action)
        return [(result, [])]
    command = raw.split(maxsplit=1)[0].split("@")[0] if raw else ""
    if command in ("/pause", "/resume"):
        ctrl = await control(db, cfg, True)
        ctrl.value = {**ctrl.value, "paused": command == "/pause"}
        return [
            (
                "Публикации приостановлены."
                if command == "/pause"
                else "Пауза снята. Ограничения автопубликации сохранены.",
                [],
            )
        ]
    if command in ("/report", "/positions", "/leads", "/status", "/ideas", "/budget"):
        return [(await report(db, cfg, command), [])]
    if command in ("/changes", "/drafts", "/rollback"):
        query = select(Change).where(Change.host == cfg.host)
        if command == "/drafts":
            query = query.where(Change.status == "draft")
        if command == "/rollback":
            query = query.where(Change.status == "live")
        parts = raw.split()
        if len(parts) > 1 and parts[1].isdigit() and len(parts[1]) <= 10:
            query = query.where(Change.id == int(parts[1]))
        items = await db.scalars(query.order_by(Change.id.desc()).limit(10))
        result = []
        for item in items:
            if command == "/drafts":
                result.append(preview(item))
            elif command == "/rollback":
                result.append((f"Отменить №{item.id} · {item.path}?", preview(item)[1]))
            elif len(parts) > 1 and item.kind == "page":
                result.append(preview(item))
            else:
                result.append((f"№{item.id} {item.status} {item.path} — {item.reason}", []))
        return result or [("Список пуст.", [])]
    return [
        (
            "Управление mimir\n/status /report /positions /leads /ideas /drafts "
            "/changes /rollback /budget /pause /resume",
            [],
        )
    ]


class Bot:
    def __init__(self, client, cfg):
        self.client = client
        self.cfg = cfg

    async def api(self, method, **payload):
        url = f"https://api.telegram.org/bot{self.cfg.bot_token.get_secret_value()}/{method}"
        response = await self.client.post(url, json=payload, timeout=40)
        return response.raise_for_status().json()["result"]

    async def send(self, message, buttons=None):
        if not self.cfg.bot_token:
            return
        chunks = [message[i : i + 3500] for i in range(0, len(message), 3500)]
        for idx, chunk in enumerate(chunks):
            options = {}
            if buttons and idx == len(chunks) - 1:
                options["reply_markup"] = {"inline_keyboard": [buttons]}
            await self.api(
                "sendMessage",
                chat_id=self.cfg.owner_id,
                text=chunk,
                link_preview_options={"is_disabled": True},
                **options,
            )

    async def poll(self):
        if not self.cfg.bot_token:
            return
        while True:
            try:
                async with session_scope() as db:
                    state = await db.get(State, "offset")
                    offset = state.value["next"] if state else 0
                events = await self.api(
                    "getUpdates",
                    offset=offset,
                    timeout=25,
                    allowed_updates=["message", "callback_query"],
                )
                for update in events:
                    async with session_scope() as db:
                        replies = await handle(db, self.cfg, update)
                        await db.merge(State(key="offset", value={"next": update["update_id"] + 1}))
                    if replies and "callback_query" in update:
                        await self.api(
                            "answerCallbackQuery", callback_query_id=update["callback_query"]["id"]
                        )
                    for reply, buttons in replies:
                        await self.send(reply, buttons)
            except Exception as exc:
                log.warning("Telegram unavailable (%s)", type(exc).__name__)
                await asyncio.sleep(10)
