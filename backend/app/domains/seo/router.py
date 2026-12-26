from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.session import get_session
from app.domains.seo.models import Change

router = APIRouter(prefix="/seo", tags=["seo"])
PATH = r"^/(?:[a-z0-9_-]+(?:/[a-z0-9_-]+)*)?$"
PagePath = Annotated[str, Field(pattern=PATH, max_length=512)]


class Link(BaseModel):
    model_config = ConfigDict(extra="forbid")
    path: PagePath
    label: str = Field(min_length=2, max_length=160)


class Page(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=15, max_length=85)
    description: str = Field(min_length=45, max_length=220)
    links: list[Link] = Field(max_length=3)


async def active(session: AsyncSession, path: str, host: str) -> Change | None:
    return await session.scalar(
        select(Change)
        .where(
            Change.host == host, Change.path == path, Change.status == "live", Change.kind == "page"
        )
        .order_by(Change.id.desc())
        .limit(1)
    )


@router.get("/page")
async def page(
    request: Request,
    path: Annotated[str, Query(pattern=PATH, max_length=512)],
    session: AsyncSession = Depends(get_session),
) -> Page | None:
    change = await active(session, path, get_settings().seo_host or request.url.hostname)
    return Page.model_validate(change.after) if change else None
