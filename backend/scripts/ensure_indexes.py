"""Apply the API's idempotent MongoDB indexes as a standalone operation."""

import asyncio
from typing import Any

from pymongo import AsyncMongoClient

from app.core.config import settings
from app.core.database import ensure_indexes


async def main() -> None:
    client: AsyncMongoClient[Any] = AsyncMongoClient(settings.mongo_uri.get_secret_value(), serverSelectionTimeoutMS=8000)
    try:
        await client.admin.command("ping")
        await ensure_indexes(client[settings.mongo_db])
    finally:
        await client.close()


if __name__ == "__main__":
    asyncio.run(main())
