"""One worker per deployment. Only connected sockets live here, never scene history."""

import asyncio
import json
import time
from contextlib import suppress
from dataclasses import dataclass, field
from uuid import UUID, uuid4

from fastapi import WebSocket, WebSocketDisconnect

from app.core.config import get_settings
from app.db.session import session_scope
from app.domains.lessons.access import GUEST_COOKIE, ice_servers, is_guest, owns
from app.domains.lessons.models import Lesson
from app.domains.sessions.service import resolve_session


@dataclass
class Peer:
    socket: WebSocket
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    pair: str | None = None
    ready: bool = False
    presenting: bool = False

    async def send(self, message: dict) -> None:
        async with self.lock:
            with suppress(WebSocketDisconnect, RuntimeError, OSError):
                await self.socket.send_json(message)

    async def close(self, code: int) -> None:
        async with self.lock:
            with suppress(WebSocketDisconnect, RuntimeError, OSError):
                await self.socket.close(code)


peers: dict[tuple[UUID, bool], Peer] = {}


def participant(lesson: Lesson) -> dict:
    return {
        "type": "participant",
        "name": lesson.guest_name,
        "request": str(lesson.request_id) if lesson.request_id else None,
        "admitted": lesson.admitted,
    }


async def notify(lesson: Lesson) -> None:
    owner = peers.get((lesson.id, True))
    if owner:
        await owner.send(participant(lesson))


async def disconnect(lesson_id: UUID, host: bool, code: int) -> None:
    peer = peers.pop((lesson_id, host), None)
    if peer:
        other = peers.get((lesson_id, not host))
        if other:
            other.pair = None
            other.presenting = False
            await other.send({"type": "offline"})
        await peer.close(code)


async def authenticate(socket: WebSocket, lesson_id: UUID) -> tuple[bool, Lesson] | None:
    async with session_scope() as session:
        lesson = await session.get(Lesson, lesson_id)
        if not lesson or lesson.ended_at:
            return None
        raw = socket.cookies.get(get_settings().session_cookie_name)
        user = await resolve_session(session, raw) if raw else None
        if owns(lesson, user):
            return True, lesson
        if lesson.admitted and is_guest(lesson, socket.cookies.get(GUEST_COOKIE)):
            return False, lesson
    return None


def permitted(message: dict, host: bool) -> bool:
    data = message.get("data")
    if not isinstance(data, dict):
        return False
    match message.get("type"):
        case "board":
            return (
                host
                and data.get("lane") in ("file", "scene")
                and isinstance(data.get("text"), str)
                and isinstance(data.get("last"), bool)
            )
        case "present":
            return isinstance(data.get("active"), bool)
        case "devices":
            return all(isinstance(data.get(key), bool) for key in ("audio", "video"))
        case "signal":
            return (
                isinstance(data.get("candidate"), dict)
                or (not host and data.get("restart") is True)
                or (
                    isinstance(data.get("description"), dict)
                    and data["description"].get("type") == ("offer" if host else "answer")
                )
            )
        case _:
            return False


async def stream(socket: WebSocket, lesson_id: UUID) -> None:
    if socket.headers.get("origin") not in get_settings().cors_origins:
        await socket.close()
        return
    await socket.accept()
    auth = await authenticate(socket, lesson_id)
    if not auth:
        await socket.close(4403)
        return
    host, lesson = auth
    key = (lesson_id, host)
    peer = Peer(socket)
    previous = peers.get(key)
    peers[key] = peer
    try:
        if previous:
            await previous.close(4409)
        # A concurrent end or removal may have committed while replacing a tab.
        current = await authenticate(socket, lesson_id)
        if not current or current[0] != host or peers.get(key) is not peer:
            await peer.close(4403)
            return
        lesson = current[1]
        await peer.send({"type": "hello", "host": host, "ice": ice_servers(lesson_id)})
        if host:
            await peer.send(participant(lesson))
        peer.ready = True
        other = peers.get((lesson_id, not host))
        if other and other.ready and peers.get(key) is peer and not peer.pair:
            pair = uuid4().hex
            peer.pair = other.pair = pair
            other.presenting = False
            await peer.send({"type": "online", "pair": pair})
            await other.send({"type": "online", "pair": pair})
        deadline = time.monotonic() + 30
        while peers.get(key) is peer:
            if time.monotonic() >= deadline:
                check = await authenticate(socket, lesson_id)
                if not check or check[0] != host:
                    await peer.close(4403)
                    break
                deadline = time.monotonic() + 30
            try:
                raw = await asyncio.wait_for(socket.receive_text(), 30)
            except TimeoutError:
                continue
            if len(raw) > 256_000:
                await peer.close(1009)
                break
            message = json.loads(raw)
            if not isinstance(message, dict):
                raise ValueError
            if not permitted(message, host):
                await peer.close(4403)
                break
            other = peers.get((lesson_id, not host))
            if (
                other
                and peer.pair
                and other.pair == peer.pair
                and peers.get(key) is peer
                and message.get("pair") == peer.pair
            ):
                if message["type"] == "present":
                    # The first presenter keeps the stage. Only the teacher can
                    # stop someone else's presentation. Never relay a claimed role.
                    if message["data"]["active"]:
                        if not other.presenting:
                            peer.presenting = True
                    else:
                        peer.presenting = False
                        if host:
                            other.presenting = False
                    presenter = host if peer.presenting else not host if other.presenting else None
                    state = {"type": "presenter", "pair": peer.pair, "host": presenter}
                    await asyncio.gather(peer.send(state), other.send(state))
                else:
                    await other.send(message)
    except ValueError, KeyError, RecursionError:
        await peer.close(1008)
    except WebSocketDisconnect, OSError:
        pass
    finally:
        if peers.get(key) is peer:
            await disconnect(lesson_id, host, 1000)
