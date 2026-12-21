import json
import logging
import os
from functools import lru_cache
from typing import Annotated, Any, Literal

from pydantic import AliasChoices, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

logger = logging.getLogger("medicare.config")

DEFAULT_CORS_ORIGIN_REGEX = ""
DEFAULT_CORS_ORIGINS: list[str] = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://testserver",
]
DEFAULT_ALLOWED_HOSTS: list[str] = [
    "*",
    "localhost",
    "127.0.0.1",
    "testserver",
    "test",
    "api",
    "web",
]


def _clean_env_string(value: str) -> str:
    cleaned = value.strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ("'", '"'):
        cleaned = cleaned[1:-1].strip()
    return cleaned


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "backend/.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: Literal["development", "test", "production"] = Field(
        default="development",
        validation_alias=AliasChoices("app_env", "environment"),
    )
    port: int = Field(default=8000)
    mongo_uri: SecretStr = Field(
        default=SecretStr("mongodb://localhost:27017"),
        validation_alias=AliasChoices("mongo_uri", "mongodb_uri", "mongodb_url", "mongo_url", "database_url"),
    )
    mongo_db: str = Field(
        default="appointment_booking",
        validation_alias=AliasChoices("mongo_db", "mongodb_db_name", "database_name", "db_name"),
    )
    jwt_secret: SecretStr = Field(
        default=SecretStr(""),
        validation_alias=AliasChoices("jwt_secret", "secret", "jwt_secret_key"),
    )
    jwt_algorithm: Literal["HS256"] = "HS256"
    jwt_expire_minutes: int = Field(default=30, ge=5, le=1440)
    cors_origins: Annotated[list[str] | str, NoDecode] = Field(
        default_factory=lambda: list(DEFAULT_CORS_ORIGINS)
    )
    cors_origin_regex: str = Field(
        default=DEFAULT_CORS_ORIGIN_REGEX,
        validation_alias=AliasChoices("cors_origin_regex", "cors_origins_regex"),
    )
    allowed_hosts: Annotated[list[str] | str, NoDecode] = Field(
        default_factory=lambda: list(DEFAULT_ALLOWED_HOSTS)
    )
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    cookie_secure: bool | None = None
    redis_url: SecretStr = SecretStr("redis://localhost:6379/0")
    business_timezone: str = "Asia/Karachi"
    default_slot_minutes: int = Field(default=30, ge=5, le=120)
    min_lead_hours: int = Field(default=2, ge=0, le=168)
    max_horizon_days: int = Field(default=60, ge=1, le=365)
    cancel_cutoff_hours: int = Field(default=24, ge=0, le=720)
    max_active_per_customer: int = Field(default=5, ge=1, le=100)
    admin_email: str | None = Field(
        default=None,
        validation_alias=AliasChoices("admin_email", "initial_admin_email"),
    )
    admin_password: SecretStr | None = Field(
        default=None,
        validation_alias=AliasChoices("admin_password", "initial_admin_password"),
    )

    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: SecretStr | None = None
    smtp_from_email: str | None = None
    smtp_from_name: str = "Medicare Appointments"

    @model_validator(mode="before")
    @classmethod
    def sanitize_raw_env_values(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        sanitized: dict[str, Any] = {}
        for key, raw_val in data.items():
            lower_key = str(key).lower()
            if isinstance(raw_val, str):
                cleaned = _clean_env_string(raw_val)
                if cleaned == "":
                    continue
                if lower_key in ("app_env", "environment"):
                    cleaned = cleaned.lower()
                    if cleaned in ("prod", "vercel", "render"):
                        cleaned = "production"
                    elif cleaned in ("dev", "local"):
                        cleaned = "development"
                elif lower_key == "cookie_samesite":
                    cleaned = cleaned.lower()
                sanitized[key] = cleaned
            else:
                sanitized[key] = raw_val
        return sanitized

    @field_validator("mongo_uri", "jwt_secret", mode="before")
    @classmethod
    def strip_quotes(cls, value: Any) -> Any:
        if isinstance(value, str):
            return _clean_env_string(value)
        return value

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: Any) -> list[str]:
        parsed_origins: list[str] = []
        if isinstance(value, str):
            clean = _clean_env_string(value)
            if clean.startswith("[") and clean.endswith("]"):
                try:
                    loaded = json.loads(clean)
                    if isinstance(loaded, list):
                        parsed_origins = [
                            _clean_env_string(str(item)).rstrip("/")
                            for item in loaded
                            if item and _clean_env_string(str(item)) != "*"
                        ]
                except (json.JSONDecodeError, TypeError, ValueError):
                    parsed_origins = []
            if not parsed_origins and clean:
                parsed_origins = [
                    _clean_env_string(part).rstrip("/")
                    for part in clean.split(",")
                    if _clean_env_string(part) and _clean_env_string(part) != "*"
                ]
        elif isinstance(value, list):
            parsed_origins = [
                _clean_env_string(str(item)).rstrip("/")
                for item in value
                if item and _clean_env_string(str(item)) != "*"
            ]

        merged = list(DEFAULT_CORS_ORIGINS)
        for origin in parsed_origins:
            if origin and origin not in merged:
                merged.append(origin)
        return merged

    @field_validator("allowed_hosts", mode="before")
    @classmethod
    def parse_allowed_hosts(cls, value: Any) -> list[str]:
        parsed_hosts: list[str] = []
        if isinstance(value, str):
            clean = _clean_env_string(value)
            if clean.startswith("[") and clean.endswith("]"):
                try:
                    loaded = json.loads(clean)
                    if isinstance(loaded, list):
                        parsed_hosts = [
                            _clean_env_string(str(item))
                            for item in loaded
                            if _clean_env_string(str(item))
                        ]
                except (json.JSONDecodeError, TypeError, ValueError):
                    parsed_hosts = []
            if not parsed_hosts and clean:
                parsed_hosts = [
                    _clean_env_string(part)
                    for part in clean.split(",")
                    if _clean_env_string(part)
                ]
        elif isinstance(value, list):
            parsed_hosts = [
                _clean_env_string(str(item))
                for item in value
                if _clean_env_string(str(item))
            ]

        merged = list(DEFAULT_ALLOWED_HOSTS)
        for host in parsed_hosts:
            if host and host not in merged:
                merged.append(host)
        return merged

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def is_cloud_deployment(self) -> bool:
        return (
            self.is_production
            or bool(os.environ.get("VERCEL"))
            or bool(os.environ.get("RENDER"))
        )

    @property
    def effective_cookie_samesite(self) -> Literal["lax", "strict", "none"]:
        # If in production or cloud deployment (Vercel/Render) and not explicitly configured, use "none" for cross-domain requests
        if self.is_cloud_deployment and self.cookie_samesite == "lax":
            return "none"
        return self.cookie_samesite

    @property
    def effective_cookie_secure(self) -> bool:
        if self.cookie_secure is not None:
            return self.cookie_secure
        # Browsers require Secure=True if SameSite=None
        return self.is_cloud_deployment or self.effective_cookie_samesite == "none"


def _load_runtime_settings() -> Settings:
    loaded = Settings()  # type: ignore[call-arg]
    secret_value = loaded.jwt_secret.get_secret_value()
    if loaded.is_cloud_deployment:
        if len(secret_value) < 32 or secret_value.startswith("change-me"):
            raise ValueError(
                "JWT_SECRET must be set to a random value of at least 32 characters in production."
            )
    elif not secret_value:
        # Local development/test only: generate a random ephemeral secret per process
        import secrets

        logger.warning(
            "JWT_SECRET is not set; using an ephemeral random secret for this local process only."
        )
        loaded.jwt_secret = SecretStr(secrets.token_urlsafe(32))
    return loaded


@lru_cache
def get_settings() -> Settings:
    return _load_runtime_settings()


settings = get_settings()
