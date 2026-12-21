import asyncio
import logging
from typing import Any, cast

from fastapi import HTTPException, Request
from pymongo import ASCENDING, DESCENDING
from pymongo.asynchronous.database import AsyncDatabase

logger = logging.getLogger("medicare.database")


def _get_current_loop_id() -> int | None:
    try:
        return id(asyncio.get_running_loop())
    except RuntimeError:
        return None


async def ensure_indexes(db: AsyncDatabase[Any]) -> None:
    try:
        await db.users.create_index([("email", ASCENDING)], unique=True, name="users_email_unique")
        await db.services.create_index([("is_active", ASCENDING), ("name", ASCENDING)])
        await db.providers.create_index([("is_active", ASCENDING), ("display_name", ASCENDING)])
        await db.availability_rules.create_index(
            [("provider_id", ASCENDING), ("weekday", ASCENDING)], unique=True
        )
        await db.appointments.create_index([("customer_id", ASCENDING), ("start_utc", DESCENDING)])
        await db.appointments.create_index([("provider_id", ASCENDING), ("start_utc", ASCENDING)])
        await db.appointments.create_index([("status", ASCENDING), ("start_utc", ASCENDING)])
        await db.slot_holds.create_index([("key", ASCENDING)], unique=True, name="slot_hold_unique")
        await db.slot_holds.create_index([("appointment_id", ASCENDING)])
        await db.idempotency_keys.create_index(
            [("user_id", ASCENDING), ("key", ASCENDING)], unique=True, name="idempotency_user_key_unique"
        )
        await db.audit_log.create_index([("entity_id", ASCENDING), ("at", DESCENDING)])
        await db.revoked_tokens.create_index([("token", ASCENDING)], unique=True, name="revoked_tokens_unique")
        await db.revoked_tokens.create_index([("revoked_at", ASCENDING)], expireAfterSeconds=86400, name="revoked_tokens_ttl")
        await db.login_attempts.create_index([("key", ASCENDING)], unique=True, name="login_attempts_key_unique")
        await db.login_attempts.create_index([("updated_at", ASCENDING)], expireAfterSeconds=900, name="login_attempts_ttl")
        await db.email_outbox.create_index([("status", ASCENDING), ("created_at", ASCENDING)], name="email_outbox_status_created")
    except Exception as exc:
        logger.warning("Index initialization notice: %s", exc)


async def get_database(request: Request) -> AsyncDatabase[Any]:
    db = getattr(request.app.state, "db", None)
    mongo = getattr(request.app.state, "mongo", None)
    current_loop_id = _get_current_loop_id()
    saved_loop_id = getattr(request.app.state, "loop_id", None)

    needs_reconnect = db is None or (
        mongo is not None
        and saved_loop_id is not None
        and current_loop_id is not None
        and saved_loop_id != current_loop_id
    )

    if needs_reconnect:
        try:
            from app.main import init_services
            await init_services(request.app)
            db = getattr(request.app.state, "db", None)
        except Exception as exc:
            from app.core.config import settings

            logger.error("Database connection unavailable during request: %s", exc)
            mongo_uri_configured = not settings.mongo_uri.get_secret_value().startswith("mongodb://localhost")
            raise HTTPException(
                status_code=503,
                detail={
                    "message": "Database service is not ready.",
                    "quick_fix": "Verify MONGO_URI in backend environment variables and ensure MongoDB Atlas Network Access allows 0.0.0.0/0.",
                    "reason": f"{type(exc).__name__} (mongo_uri_configured={mongo_uri_configured})",
                },
            ) from exc

    if db is None:
        raise HTTPException(
            status_code=503,
            detail={
                "message": "Database service is not ready.",
                "quick_fix": "Verify MONGO_URI in backend environment variables and ensure MongoDB Atlas Network Access allows 0.0.0.0/0.",
            },
        )
    return cast(AsyncDatabase[Any], db)
