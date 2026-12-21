"""Explicitly provision the configured administrator; never run on API startup."""

import asyncio
from datetime import datetime, timezone
from typing import Any

from pymongo import AsyncMongoClient

from app.core.config import settings
from app.core.security import hash_password


async def provision() -> None:
    if not settings.admin_email or not settings.admin_password:
        raise RuntimeError("Set ADMIN_EMAIL and ADMIN_PASSWORD in the private backend environment")
    password = settings.admin_password.get_secret_value()
    if len(password) < 12:
        raise RuntimeError("ADMIN_PASSWORD must contain at least 12 characters")

    client: AsyncMongoClient[Any] = AsyncMongoClient(settings.mongo_uri.get_secret_value(), serverSelectionTimeoutMS=8000)
    try:
        await client.admin.command("ping")
        users = client[settings.mongo_db].users
        email = settings.admin_email.strip().lower()
        await users.update_one(
            {"email": email},
            {
                "$set": {"role": "admin", "is_active": True, "updated_at": datetime.now(timezone.utc)},
                "$setOnInsert": {
                    "email": email,
                    "full_name": "Practice Administrator",
                    "password_hash": hash_password(password),
                    "created_at": datetime.now(timezone.utc),
                },
            },
            upsert=True,
        )
    finally:
        await client.close()


if __name__ == "__main__":
    asyncio.run(provision())
