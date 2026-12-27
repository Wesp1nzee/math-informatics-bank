import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.security import generate_token
from app.db.base import Base, TimestampMixin, UUIDType


class Lesson(TimestampMixin, Base):
    """A single guest slot. A pending request never grants access to the stream."""

    __tablename__ = "lessons"

    id: Mapped[uuid.UUID] = mapped_column(UUIDType, primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        UUIDType, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(120))
    invitation: Mapped[str | None] = mapped_column(String(64), default=generate_token)
    ended_at: Mapped[datetime | None]
    request_id: Mapped[uuid.UUID | None] = mapped_column(UUIDType)
    guest_name: Mapped[str | None] = mapped_column(String(64))
    guest_hash: Mapped[str | None] = mapped_column(String(64))
    admitted: Mapped[bool] = mapped_column(default=False)

    def clear_guest(self) -> None:
        self.guest_hash = self.guest_name = self.request_id = None
        self.admitted = False
