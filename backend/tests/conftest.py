from __future__ import annotations

import os
from collections.abc import AsyncIterator, Iterator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

os.environ.setdefault("LEAD_RATE_LIMIT_PER_HOUR", "100")
os.environ.setdefault("LEAD_RATE_LIMIT_PER_IP_PER_HOUR", "1000")
os.environ.setdefault("REGISTRATION_ENABLED", "true")
os.environ.setdefault("STORAGE_BACKEND", "local")
os.environ.setdefault("STORAGE_LOCAL_DIR", ".pytest_media")

test_database_url = os.environ.get("TEST_DATABASE_URL")
if test_database_url:
    os.environ["DATABASE_URL"] = test_database_url
else:
    os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./.pytest_backend.db")


os.environ["TELEGRAM_BOT_TOKEN"] = ""
os.environ["TELEGRAM_ADMIN_CHAT_ID"] = ""


@pytest.fixture(autouse=True)
def reset_storage_cache() -> Iterator[None]:
    from app.core.storage import reset_storage

    reset_storage()
    yield
    reset_storage()


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    from app.db.base import Base
    from app.db.session import dispose_engine, get_engine
    from app.main import app

    engine = get_engine()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)

    transport = ASGITransport(app=app)
    try:
        async with AsyncClient(transport=transport, base_url="http://test") as http_client:
            yield http_client
    finally:
        # asyncpg connections are bound to the event loop that opened them.
        await dispose_engine()
        get_engine.cache_clear()
