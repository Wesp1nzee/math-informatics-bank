import base64
import hashlib
import hmac
import time
from datetime import timedelta
from uuid import UUID

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security import hash_session_token
from app.db.base import utcnow
from app.domains.lessons.models import Lesson
from app.domains.users.deps import get_current_user
from app.domains.users.models import User, UserRole

GUEST_COOKIE = "lesson_guest"
GUEST_SECONDS = 6 * 3600


def teacher(user: User = Depends(get_current_user)) -> User:
    if user.role not in (UserRole.TEACHER, UserRole.ADMIN):
        raise ForbiddenError("Нужен аккаунт преподавателя.")
    return user


def owns(lesson: Lesson, user: User | None) -> bool:
    return bool(
        user
        and user.is_active
        and user.id == lesson.owner_id
        and user.role in (UserRole.TEACHER, UserRole.ADMIN)
    )


async def find(session: AsyncSession, lesson_id: UUID, *, lock: bool = False) -> Lesson:
    lesson = await session.get(Lesson, lesson_id, with_for_update=lock)
    if not lesson:
        raise NotFoundError("Занятие не найдено.")
    return lesson


def is_guest(lesson: Lesson, token: str | None) -> bool:
    return bool(
        token
        and lesson.guest_hash
        and lesson.updated_at > utcnow() - timedelta(seconds=GUEST_SECONDS)
        and hmac.compare_digest(hash_session_token(token), lesson.guest_hash)
    )


def ice_servers(lesson_id: UUID) -> list[dict]:
    """coturn REST credentials, scoped in time. Never expose the shared secret."""
    settings = get_settings()
    host = settings.turn_host
    if not host or not settings.turn_secret:
        return []
    username = f"{int(time.time()) + GUEST_SECONDS}:{lesson_id}"
    mac = hmac.new(settings.turn_secret.encode(), username.encode(), hashlib.sha1)
    return [
        {"urls": f"stun:{host}:3478"},
        {
            "urls": [f"turn:{host}:3478?transport=udp", f"turn:{host}:3478?transport=tcp"],
            "username": username,
            "credential": base64.b64encode(mac.digest()).decode(),
        },
    ]
