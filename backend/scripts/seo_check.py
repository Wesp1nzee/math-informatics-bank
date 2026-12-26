"""Non-publishing integration checks. No chat completions or Telegram messages."""

import asyncio

import httpx
from sqlalchemy import text

from app.db.session import session_scope
from app.domains.seo.analytics import WEBMASTER, google_token
from app.domains.seo.audit import health, paths
from app.domains.seo.config import Config
from app.domains.seo.telegram import Bot


async def check(client, cfg, name):
    if name == "PostgreSQL":
        async with session_scope() as db:
            result = await db.scalar(
                text("""
                SELECT current_user = 'seo_agent'
                  AND has_table_privilege('seo_changes', 'INSERT')
                  AND has_column_privilege('tutor_leads', 'landing_host', 'SELECT')
                  AND NOT has_column_privilege('tutor_leads','contact','SELECT')
                  AND NOT has_column_privilege('tutor_leads','name','SELECT')
            """)
            )
            if not result:
                raise PermissionError
    elif name == "Site":
        await health(client, cfg.origin)
        result = await client.get(cfg.origin + "/sitemap.xml")
        if result.headers.get("x-sitemap-stale"):
            raise ValueError("Stale")
        paths(result.raise_for_status().text, cfg.origin)
    elif name == "Telegram":
        bot = Bot(client, cfg)
        if not cfg.bot_token or (await bot.api("getWebhookInfo"))["url"]:
            raise ValueError("Missing credentials or existing webhook")
        if (await bot.api("getChat", chat_id=cfg.owner_id))["type"] != "private":
            raise ValueError("Private chat required")
    elif name == "DeepSeek":
        if not cfg.deepseek_key:
            raise ValueError("Missing key")
        result = await client.get(
            "https://api.deepseek.com/models",
            headers={"Authorization": "Bearer " + cfg.deepseek_key.get_secret_value()},
        )
        if cfg.model not in {model["id"] for model in result.raise_for_status().json()["data"]}:
            raise ValueError("Unknown model")
    elif name == "Google":
        token = await asyncio.to_thread(google_token, cfg.google_file)
        result = await client.get(
            "https://www.googleapis.com/webmasters/v3/sites",
            headers={"Authorization": "Bearer " + token},
        )
        entries = result.raise_for_status().json().get("siteEntry", [])
        for host in cfg.hosts:
            prop = f"sc-domain:{host}" if cfg.google_domain else f"https://{host}/"
            if not any(
                item["siteUrl"] == prop and item["permissionLevel"] != "siteUnverifiedUser"
                for item in entries
            ):
                raise PermissionError
    else:
        if not cfg.yandex_token:
            raise ValueError("Missing token")
        headers = {"Authorization": "OAuth " + cfg.yandex_token.get_secret_value()}
        if name == "Metrika":
            result = await client.get(
                "https://api-metrika.yandex.net/stat/v1/data",
                params={"ids": cfg.metrika_id, "metrics": "ym:s:visits", "limit": 1},
                headers=headers,
            )
            result.raise_for_status()
        else:
            user = (
                (await client.get(WEBMASTER, headers=headers)).raise_for_status().json()["user_id"]
            )
            for host in cfg.hosts:
                url = f"{WEBMASTER}/{int(user)}/hosts/https:{host}:443"
                result = await client.get(url, headers=headers)
                if not result.raise_for_status().json().get("verified"):
                    raise PermissionError


async def main():
    cfg = Config()
    failures = []
    async with httpx.AsyncClient(timeout=15) as client:
        for name in (
            "PostgreSQL",
            "Site",
            "Telegram",
            "DeepSeek",
            "Google",
            "Metrika",
            "Webmaster",
        ):
            try:
                await check(client, cfg, name)
                print(name, "OK")
            except Exception as exc:
                failures.append(name)
                code = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else ""
                print(name, "ERROR", type(exc).__name__, code)
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(main())
