from datetime import date
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Config(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SEO_", env_ignore_empty=True, extra="ignore", hide_input_in_errors=True
    )
    host: str = Field(pattern=r"^[a-z0-9][a-z0-9.-]+\.[a-z]+$")
    previous_host: str | None = Field(default=None, pattern=r"^[a-z0-9][a-z0-9.-]+\.[a-z]+$")
    renewal: date | None = None
    bot_token: SecretStr = SecretStr("")
    owner_id: int = 0
    yandex_token: SecretStr = SecretStr("")
    metrika_id: int = 0
    google_file: str = ""
    google_domain: bool = True
    deepseek_key: SecretStr = SecretStr("")
    model: Literal["deepseek-flash", "deepseek-v4-pro"] = "deepseek-flash"
    budget: int = Field(default=15, ge=0, le=15)
    autopublish: bool = False

    @model_validator(mode="after")
    def check(self):
        if self.previous_host == self.host:
            raise ValueError("Current and previous domains must differ")
        if bool(self.bot_token) != (self.owner_id > 0):
            raise ValueError("Set both SEO_OWNER_ID and SEO_BOT_TOKEN")
        return self

    @property
    def hosts(self) -> list[str]:
        return [self.host] + ([self.previous_host] if self.previous_host else [])

    @property
    def origin(self) -> str:
        return "https://" + self.host
