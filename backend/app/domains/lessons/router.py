import hmac
from datetime import timedelta
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.core.security import generate_token, hash_session_token
from app.db.base import utcnow
from app.db.session import get_session
from app.domains.lessons import live
from app.domains.lessons.access import GUEST_COOKIE, GUEST_SECONDS, find, is_guest, owns, teacher
from app.domains.lessons.models import Lesson
from app.domains.tasks.models import Task, TaskLevel
from app.domains.tasks.schemas import StatementBlock
from app.domains.users.deps import get_optional_user
from app.domains.users.models import User

router = APIRouter(prefix="/lessons", tags=["lessons"])
router.add_api_websocket_route("/{lesson_id}/ws", live.stream)


class Create(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=120)


class Join(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=64)
    invitation: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")


class Decision(BaseModel):
    request: UUID
    allow: bool


class LessonTask(BaseModel):
    id: int
    title: str
    statement: list[StatementBlock]


def summary(lesson: Lesson) -> dict:
    return {
        "id": lesson.id,
        "title": lesson.title,
        "created": lesson.created_at.isoformat() + "Z",
        "ended": lesson.ended_at is not None,
        "invitation": lesson.invitation,
    }


async def owned(
    lesson_id: UUID, user: User = Depends(teacher), session: AsyncSession = Depends(get_session)
) -> Lesson:
    lesson = await find(session, lesson_id, lock=True)
    if not owns(lesson, user):
        raise ForbiddenError("Нет доступа к занятию.")
    return lesson


@router.post("", status_code=201)
async def create(
    data: Create, user: User = Depends(teacher), session: AsyncSession = Depends(get_session)
) -> dict:
    lesson = Lesson(title=data.title, owner_id=user.id)
    session.add(lesson)
    await session.flush()
    return summary(lesson)


@router.get("")
async def lessons(
    user: User = Depends(teacher), session: AsyncSession = Depends(get_session)
) -> list[dict]:
    query = select(Lesson).where(Lesson.owner_id == user.id).order_by(Lesson.created_at.desc())
    return [summary(lesson) for lesson in await session.scalars(query)]


@router.get("/tasks", dependencies=[Depends(teacher)])
async def tasks(
    q: str = Query("", max_length=120),
    subject: str | None = None,
    level: TaskLevel | None = None,
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
) -> list[LessonTask]:
    query = select(Task.id, Task.title, Task.statement).where(Task.is_published.is_(True))
    if q := q.strip().lstrip("№").strip():
        number = int(q) if len(q) < 10 and q.isdecimal() else -1
        query = query.where(or_(Task.id == number, Task.title.icontains(q, autoescape=True)))
    if subject:
        query = query.where(Task.subject.has(slug=subject))
    if level:
        query = query.where(Task.level == level)
    rows = await session.execute(query.order_by(Task.id).offset(offset).limit(20))
    return [LessonTask(id=r.id, title=r.title, statement=r.statement) for r in rows]


@router.get("/{lesson_id}")
async def status(
    lesson_id: UUID,
    request: Request,
    user: User | None = Depends(get_optional_user),
    session: AsyncSession = Depends(get_session),
) -> dict:
    lesson = await find(session, lesson_id)
    if owns(lesson, user):
        return {**summary(lesson), "role": "teacher", "owner": user.id}
    if lesson.ended_at:
        return {"role": "ended"}
    if is_guest(lesson, request.cookies.get(GUEST_COOKIE)):
        return {
            "role": "student" if lesson.admitted else "waiting",
            "title": lesson.title,
            "name": lesson.guest_name,
        }
    return {"role": "visitor"}


@router.post("/{lesson_id}/join")
async def join(
    lesson_id: UUID, data: Join, response: Response, session: AsyncSession = Depends(get_session)
) -> dict:
    lesson = await find(session, lesson_id, lock=True)
    if not lesson.invitation or not hmac.compare_digest(lesson.invitation, data.invitation):
        raise NotFoundError("Приглашение недействительно.")
    valid_for = timedelta(seconds=GUEST_SECONDS if lesson.admitted else 300)
    if lesson.request_id and lesson.updated_at > utcnow() - valid_for:
        raise ConflictError("Место уже занято. Попросите преподавателя проверить заявку.")
    lesson.clear_guest()
    token = generate_token()
    lesson.request_id = uuid4()
    lesson.guest_name = data.name
    lesson.guest_hash = hash_session_token(token)
    await session.commit()
    await live.disconnect(lesson.id, False, 4403)
    settings = get_settings()
    response.set_cookie(
        GUEST_COOKIE,
        token,
        httponly=True,
        secure=settings.cookie_secure_effective,
        samesite="strict",
        max_age=GUEST_SECONDS,
        path=f"{settings.api_prefix}/v1/lessons/{lesson_id}",
    )
    await live.notify(lesson)
    return {"role": "waiting", "title": lesson.title, "name": data.name}


@router.post("/{lesson_id}/admit", status_code=204)
async def admit(
    data: Decision, lesson: Lesson = Depends(owned), session: AsyncSession = Depends(get_session)
) -> None:
    if lesson.ended_at or data.request != lesson.request_id:
        raise ConflictError("Заявка больше не актуальна.")
    if data.allow:
        lesson.admitted = True
    else:
        lesson.clear_guest()
    await session.commit()
    if not data.allow:
        await live.disconnect(lesson.id, False, 4403)
    await live.notify(lesson)


@router.post("/{lesson_id}/end", status_code=204)
async def end(
    lesson: Lesson = Depends(owned), session: AsyncSession = Depends(get_session)
) -> None:
    lesson.ended_at = lesson.ended_at or utcnow()
    lesson.invitation = None
    lesson.clear_guest()
    await session.commit()
    await live.disconnect(lesson.id, False, 4410)
    await live.disconnect(lesson.id, True, 4410)
