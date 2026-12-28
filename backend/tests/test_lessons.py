import asyncio
import json
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from starlette.websockets import WebSocket

from app.core.config import get_settings
from app.db.session import session_scope
from app.domains.lessons import live
from app.domains.lessons.access import GUEST_COOKIE, ice_servers
from app.domains.lessons.models import Lesson
from app.domains.subjects.models import Subject
from app.domains.tasks.models import Task, TaskLevel
from app.main import app
from scripts.create_admin import create_admin

ROOT = "/api/v1/lessons"
PASSWORD = "example-test-password"


async def login(client, email="host@example.com"):
    await create_admin(email, PASSWORD, "Преподаватель")
    response = await client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200


async def room(client):
    await login(client)
    result = await client.post(ROOT, json={"title": "Алгебра"})
    assert result.status_code == 201
    lesson = result.json()
    return ROOT + "/" + lesson["id"], {"name": "Аня", "invitation": lesson["invitation"]}


async def test_protected_cabinet(client):
    assert (await client.get(ROOT)).status_code == 401
    await client.post(
        "/api/v1/auth/register", json={"email": "pupil@example.com", "password": PASSWORD}
    )
    assert (await client.post(ROOT, json={"title": "Мой урок"})).status_code == 403
    assert (await client.get(ROOT + "/tasks")).status_code == 403
    url, _ = await room(client)
    await login(client, "other@example.com")
    assert (await client.get(ROOT)).json() == []
    assert (await client.get(url)).json() == {"role": "visitor"}
    assert (await client.post(url + "/end")).status_code == 403


async def test_lesson_bank_excludes_hidden_tasks_and_answers(client):
    await login(client)
    async with session_scope() as session:
        subject = Subject(slug="matematika", label="Математика")
        for published in (True, False):
            session.add(
                Task(
                    subject=subject,
                    title="Square",
                    level=TaskLevel.EASY,
                    summary="Пример",
                    statement=[{"type": "formula", "tex": "2^2"}],
                    answer={"value": "4"},
                    steps=[{"tex": "2+2"}],
                    is_published=published,
                )
            )
    rows = (await client.get(ROOT + "/tasks?q=square&subject=matematika&level=easy")).json()
    assert len(rows) == 1
    assert rows[0].keys() == {"id", "title", "statement"}
    assert (
        await client.get(ROOT + "/tasks", params={"q": "№ " + str(rows[0]["id"])})
    ).json() == rows
    assert (await client.get(ROOT + "/tasks?level=hard")).json() == []


async def test_invitation_and_slot(client):
    url, data = await room(client)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as guest:
        assert (
            await guest.post(url + "/join", json={**data, "invitation": "wrong"})
        ).status_code == 404
        assert (await guest.post(url + "/join", json=data)).status_code == 200
        assert (await guest.get(url)).json()["role"] == "waiting"
        assert (await guest.post(url + "/end")).status_code == 401
        assert (
            await client.post(url + "/admit", json={"request": str(uuid4()), "allow": True})
        ).status_code == 409
        async with session_scope() as session:
            lesson = await session.get(Lesson, UUID(url.split("/")[-1]))
            request_id = str(lesson.request_id)
            assert lesson.guest_hash != guest.cookies[GUEST_COOKIE]
        for allow in (True, False):
            assert (
                await client.post(url + "/admit", json={"request": request_id, "allow": allow})
            ).status_code == 204
            if allow:
                assert (await guest.get(url)).json()["role"] == "student"
                assert (await client.post(url + "/join", json=data)).status_code == 409
        assert (await guest.get(url)).json() == {"role": "visitor"}
        assert (await client.post(url + "/end")).status_code == 204
        assert (await client.get(url)).json()["invitation"] is None
        assert (await guest.post(url + "/join", json=data)).status_code == 404


class Connection:
    """In-process ASGI socket running on the same event loop as the test database."""

    def __init__(self, client, origin="http://127.0.0.1:3210"):
        self.incoming = asyncio.Queue()
        self.outgoing = asyncio.Queue()
        self.incoming.put_nowait({"type": "websocket.connect"})
        cookie = "; ".join(f"{k}={v}" for k, v in client.cookies.items())
        self.socket = WebSocket(
            {
                "type": "websocket",
                "headers": [(b"origin", origin.encode()), (b"cookie", cookie.encode())],
            },
            self.incoming.get,
            self.outgoing.put,
        )

    async def read(self):
        message = await asyncio.wait_for(self.outgoing.get(), 5)
        return json.loads(message["text"]) if "text" in message else message

    def send(self, message):
        self.incoming.put_nowait({"type": "websocket.receive", "text": json.dumps(message)})


async def test_read_only_websocket_and_revocation(client):
    url, data = await room(client)
    lesson_id = UUID(url.split("/")[-1])
    invalid = Connection(client, "https://external.example")
    await live.stream(invalid.socket, lesson_id)
    assert (await invalid.read())["type"] == "websocket.close"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as guest:
        await guest.post(url + "/join", json=data)
        waiting = Connection(guest)
        await live.stream(waiting.socket, lesson_id)
        assert (await waiting.read())["type"] == "websocket.accept"
        assert (await waiting.read())["code"] == 4403
        host = Connection(client)
        pupil = Connection(guest)
        owner_task = asyncio.create_task(live.stream(host.socket, lesson_id))
        assert (await host.read())["type"] == "websocket.accept"
        assert (await host.read())["host"]
        pending = await host.read()
        await client.post(url + "/admit", json={"request": pending["request"], "allow": True})
        assert (await host.read())["admitted"]
        guest_task = asyncio.create_task(live.stream(pupil.socket, lesson_id))
        assert (await pupil.read())["type"] == "websocket.accept"
        assert not (await pupil.read())["host"]
        pair = (await pupil.read())["pair"]
        assert (await host.read())["pair"] == pair

        async def present(sender, active, expected):
            sender.send({"type": "present", "pair": pair, "data": {"active": active}})
            state = {"type": "presenter", "pair": pair, "host": expected}
            assert await host.read() == state
            assert await pupil.read() == state

        await present(pupil, True, False)
        await present(host, True, False)
        await present(host, False, None)
        await present(host, True, True)
        await present(pupil, False, True)
        await present(host, False, None)
        delta = {
            "type": "board",
            "data": {"lane": "scene", "text": "{}", "last": True},
            "pair": pair,
        }
        host.send(delta)
        assert await pupil.read() == delta
        pupil.send(delta)
        assert (await pupil.read())["code"] == 4403
        assert (await host.read())["type"] == "offline"
        await client.post(url + "/end")
        assert (await host.read())["code"] == 4410
        host.incoming.put_nowait({"type": "websocket.disconnect", "code": 1000})
        await asyncio.gather(owner_task, guest_task)


def test_turn_credentials(monkeypatch: pytest.MonkeyPatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "turn_host", "turn.example.com")
    monkeypatch.setattr(settings, "turn_secret", "test-only-secret")
    ice = ice_servers(uuid4())
    assert settings.turn_secret not in str(ice)
    assert len(ice[1]["urls"]) == 2 and ice[1]["credential"]
