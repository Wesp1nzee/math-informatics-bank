"""Append-only publications, daily observations and durable worker checkpoints."""

from datetime import date, datetime

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, JSONType, TimestampMixin, utcnow


class Snapshot(Base):
    __tablename__ = "seo_snapshots"
    feed: Mapped[str] = mapped_column(String(32), primary_key=True)
    host: Mapped[str] = mapped_column(String(253), primary_key=True)
    day: Mapped[date] = mapped_column(primary_key=True)
    data: Mapped[dict] = mapped_column(JSONType)


class Change(TimestampMixin, Base):
    __tablename__ = "seo_changes"
    id: Mapped[int] = mapped_column(primary_key=True)
    host: Mapped[str] = mapped_column(String(253))
    path: Mapped[str] = mapped_column(String(512), index=True)
    kind: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(24), index=True)
    reason: Mapped[str]
    before: Mapped[dict] = mapped_column(JSONType, default=dict)
    after: Mapped[dict] = mapped_column(JSONType)
    applied: Mapped[datetime | None]
    results: Mapped[dict] = mapped_column(JSONType, default=dict)


class Usage(Base):
    __tablename__ = "seo_usage"
    id: Mapped[int] = mapped_column(primary_key=True)
    created: Mapped[datetime] = mapped_column(default=utcnow, index=True)
    signature: Mapped[str] = mapped_column(String(64), index=True)
    micro_usd: Mapped[int]
    tokens: Mapped[int | None]
    response: Mapped[dict | None] = mapped_column(JSONType, nullable=True)


class State(Base):
    __tablename__ = "seo_state"
    key: Mapped[str] = mapped_column(String(320), primary_key=True)
    value: Mapped[dict] = mapped_column(JSONType)
