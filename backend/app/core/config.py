from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import urlparse

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Site Bank API"
    app_version: str = "0.1.0"
    env: Literal["dev", "test", "prod"] = "dev"
    debug: bool = False
    log_level: str = "INFO"
    log_json: bool = False
    allowed_hosts: Annotated[list[str], NoDecode] = Field(default_factory=lambda: ["*"])
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:3210",
            "http://127.0.0.1:3210",
        ]
    )
    api_prefix: str = "/api"

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/site_bank"
    database_echo: bool = False

    session_cookie_name: str = "site_bank_session"
    session_ttl_minutes: int = 60 * 24 * 14

    cookie_secure: bool | None = None
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    cookie_domain: str | None = None

    storage_backend: Literal["local", "s3"] = "s3"
    storage_local_dir: Path = Path("media")
    s3_endpoint_url: str | None = None
    s3_bucket: str | None = None
    s3_access_key_id: str | None = None
    s3_secret_access_key: str | None = None
    s3_region: str = "us-east-1"
    s3_force_path_style: bool = False
    s3_public_url: str | None = None
    s3_presign_ttl_seconds: int = Field(default=3600, ge=1)

    lead_rate_limit_per_hour: int = 5
    lead_rate_limit_per_ip_per_hour: int = 10
    registration_enabled: bool = False

    telegram_bot_token: str | None = None
    telegram_admin_chat_id: str | None = None

    ip_hash_salt: str = ""

    @field_validator("cookie_secure", mode="before")
    @classmethod
    def _empty_bool_as_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("s3_bucket", "s3_endpoint_url", mode="before")
    @classmethod
    def _empty_string_as_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("s3_region", mode="before")
    @classmethod
    def _default_region(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return "us-east-1"
        return value

    @field_validator("s3_public_url", mode="before")
    @classmethod
    def _validate_public_url(cls, value: object) -> object:
        if value is None:
            return None
        if not isinstance(value, str):
            return value

        text = value.strip()
        if not text:
            return None

        parsed = urlparse(text)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("S3_PUBLIC_URL must be an absolute http(s) URL")
        if parsed.username or parsed.password:
            raise ValueError("S3_PUBLIC_URL must not contain credentials")
        if parsed.query or parsed.fragment:
            raise ValueError("S3_PUBLIC_URL must not contain query or fragment")
        return text.rstrip("/")

    @field_validator("cors_origins", "allowed_hosts", mode="before")
    @classmethod
    def _split_csv(cls, value: object) -> object:
        if not isinstance(value, str):
            return value

        text = value.strip()
        if text.startswith("["):
            try:
                parsed = json.loads(text)
            except json.JSONDecodeError:
                pass
            else:
                if isinstance(parsed, list):
                    return [str(item).strip() for item in parsed if str(item).strip()]

        return [item.strip() for item in text.split(",") if item.strip()]

    @model_validator(mode="after")
    def _validate_production(self) -> Settings:
        if self.env != "prod":
            return self

        problems: list[str] = []
        if self.debug:
            problems.append("DEBUG must be false")
        if len(self.ip_hash_salt.strip()) < 16:
            problems.append("IP_HASH_SALT must contain at least 16 characters")
        if any(
            "localhost" in origin.lower() or "127.0.0.1" in origin for origin in self.cors_origins
        ):
            problems.append("CORS_ORIGINS must not contain localhost or 127.0.0.1")
        if "*" in self.allowed_hosts:
            problems.append("ALLOWED_HOSTS must not contain '*'")
        if "postgres:postgres" in self.database_url:
            problems.append("DATABASE_URL must not use the default postgres:postgres password")

        if problems:
            raise ValueError("Unsafe production configuration: " + "; ".join(problems) + ".")
        return self

    @model_validator(mode="after")
    def _validate_storage(self) -> Settings:
        if self.storage_backend != "s3":
            return self

        problems: list[str] = []
        if not self.s3_bucket:
            problems.append("S3_BUCKET must be set when STORAGE_BACKEND=s3")
        if not self.s3_public_url:
            problems.append("S3_PUBLIC_URL must be set when STORAGE_BACKEND=s3")
        elif self.is_prod:
            if not self.s3_public_url.startswith("https://"):
                problems.append("S3_PUBLIC_URL must use https in production")
            elif "localhost" in self.s3_public_url.lower() or "127.0.0.1" in self.s3_public_url:
                problems.append("S3_PUBLIC_URL must not point to a local host")

        if problems:
            raise ValueError("Unsafe S3 configuration: " + "; ".join(problems) + ".")
        return self

    @property
    def is_prod(self) -> bool:
        return self.env == "prod"

    @property
    def docs_enabled(self) -> bool:
        return self.env == "dev" and self.debug

    @property
    def cookie_secure_effective(self) -> bool:
        return self.is_prod if self.cookie_secure is None else self.cookie_secure


@lru_cache
def get_settings() -> Settings:
    return Settings()
