import re
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


_EMAIL_PATTERN = re.compile(r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$")
_FORBIDDEN_OPERATORS = ("$", "{", "}", "\x00", "\r", "\n")


class RegisterBody(StrictModel):
    email: str = Field(min_length=5, max_length=254)
    full_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def sanitize_full_name(cls, value: str) -> str:
        clean = value.strip()
        if any(char in clean for char in ("\x00", "<", ">", "$", "{", "}")):
            raise ValueError("Full name contains invalid characters.")
        return clean

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if any(char in normalized for char in _FORBIDDEN_OPERATORS):
            raise ValueError("Email contains invalid characters.")
        if not _EMAIL_PATTERN.fullmatch(normalized):
            raise ValueError("Enter a valid email address.")
        return normalized

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if "\x00" in value:
            raise ValueError("Password contains invalid null bytes.")
        return value


class LoginBody(StrictModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if any(char in normalized for char in _FORBIDDEN_OPERATORS):
            raise ValueError("Email contains invalid characters.")
        if not _EMAIL_PATTERN.fullmatch(normalized):
            raise ValueError("Enter a valid email address.")
        return normalized

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if "\x00" in value:
            raise ValueError("Password contains invalid null bytes.")
        return value



class UserPublic(BaseModel):
    id: str
    email: str
    full_name: str
    role: Literal["customer", "admin", "staff", "patient"]
    is_active: bool
    created_at: datetime


class StaffCreate(StrictModel):
    email: str = Field(min_length=5, max_length=254)
    full_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=8, max_length=128)
    role: Literal["staff", "admin"] = "staff"
    is_active: bool = True

    @field_validator("full_name")
    @classmethod
    def sanitize_full_name(cls, value: str) -> str:
        clean = value.strip()
        if any(char in clean for char in ("\x00", "<", ">", "$", "{", "}")):
            raise ValueError("Full name contains invalid characters.")
        return clean

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if any(char in normalized for char in _FORBIDDEN_OPERATORS):
            raise ValueError("Email contains invalid characters.")
        if not _EMAIL_PATTERN.fullmatch(normalized):
            raise ValueError("Enter a valid email address.")
        return normalized

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if "\x00" in value:
            raise ValueError("Password contains invalid null bytes.")
        return value


def _reject_dangerous_chars(value: str, field_label: str) -> str:
    clean = value.strip()
    if any(char in clean for char in ("\x00", "<", ">", "$", "{", "}")):
        raise ValueError(f"{field_label} contains invalid characters.")
    return clean


class StaffUpdate(StrictModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=100)
    role: Literal["staff", "admin", "patient", "customer"] | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return _reject_dangerous_chars(value, "Full name") if value is not None else None


class ServiceCreate(StrictModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=1000)
    duration_minutes: int = Field(ge=5, le=240)
    is_active: bool = True

    @field_validator("name", "description")
    @classmethod
    def validate_text(cls, value: str) -> str:
        return _reject_dangerous_chars(value, "Service field")


class ServiceUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    duration_minutes: int | None = Field(default=None, ge=5, le=240)
    is_active: bool | None = None

    @field_validator("name", "description")
    @classmethod
    def validate_text(cls, value: str | None) -> str | None:
        return _reject_dangerous_chars(value, "Service field") if value is not None else None


class ProviderCreate(StrictModel):
    display_name: str = Field(min_length=2, max_length=120)
    specialty: str = Field(default="", max_length=120)
    service_ids: list[str] = Field(default_factory=list, max_length=50)
    slot_minutes: int = Field(default=30, ge=5, le=120)
    is_active: bool = True
    user_id: str | None = Field(default=None, max_length=64)
    email: str | None = Field(default=None, max_length=254)

    @field_validator("display_name", "specialty")
    @classmethod
    def validate_text(cls, value: str) -> str:
        return _reject_dangerous_chars(value, "Practitioner field")


class ProviderUpdate(StrictModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=120)
    specialty: str | None = Field(default=None, max_length=120)
    service_ids: list[str] | None = Field(default=None, max_length=50)
    slot_minutes: int | None = Field(default=None, ge=5, le=120)
    is_active: bool | None = None
    user_id: str | None = Field(default=None, max_length=64)
    email: str | None = Field(default=None, max_length=254)

    @field_validator("display_name", "specialty")
    @classmethod
    def validate_text(cls, value: str | None) -> str | None:
        return _reject_dangerous_chars(value, "Practitioner field") if value is not None else None


class AppointmentCreate(StrictModel):
    service_id: str
    provider_id: str
    start_utc: datetime

    @field_validator("start_utc")
    @classmethod
    def require_aware_utc(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("start_utc must include a timezone")
        return value.astimezone(timezone.utc)


class AppointmentCancel(StrictModel):
    reason: str = Field(default="", max_length=500)


class AppointmentStatusUpdate(StrictModel):
    status: Literal["arrived", "in_consultation", "completed", "no_show", "cancelled_by_admin"]
    reason: str = Field(default="", max_length=500)
    expected_version: int = Field(ge=1)
