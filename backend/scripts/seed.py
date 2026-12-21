"""Synthetic seed script for Medicare appointment booking system."""
import asyncio
import logging
import os
from datetime import datetime, timezone

import certifi
from pymongo import AsyncMongoClient

from app.core.config import settings
from app.core.security import hash_password

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("seed")


def _require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if len(value) < 8:
        raise RuntimeError(f"Set {name} (at least 8 characters) in your environment before running seed.py")
    return value


async def seed_data() -> None:
    admin_password = _require_env("SEED_ADMIN_PASSWORD")
    staff_password = _require_env("SEED_STAFF_PASSWORD")
    patient_password = _require_env("SEED_PATIENT_PASSWORD")

    uri = settings.mongo_uri.get_secret_value()
    client = AsyncMongoClient(uri, tlsCAFile=certifi.where())
    db = client[settings.mongo_db]
    now = datetime.now(timezone.utc)

    logger.info("Checking existing seed data...")

    users_to_seed = [
        ("admin@example.test", "Practice Administrator", admin_password, "admin"),
        ("staff@example.test", "Clinic Staff Member", staff_password, "staff"),
        ("patient@example.test", "Sarah Jenkins", patient_password, "patient"),
    ]
    for email, full_name, password, role in users_to_seed:
        existing = await db.users.find_one({"email": email})
        if not existing:
            await db.users.insert_one(
                {
                    "email": email,
                    "full_name": full_name,
                    "password_hash": hash_password(password),
                    "role": role,
                    "is_active": True,
                    "created_at": now,
                }
            )
            logger.info("Created seed %s user: %s", role, email)

    svc_count = await db.services.count_documents({})
    service_ids: dict[str, str] = {}
    if svc_count == 0:
        services_data = [
            {"name": "General Consultation", "description": "Routine health checkup and consultation", "duration_minutes": 30, "is_active": True},
            {"name": "Follow-up Visit", "description": "Review of progress, medication, and test results", "duration_minutes": 20, "is_active": True},
            {"name": "Skin Assessment", "description": "Comprehensive dermatological exam", "duration_minutes": 45, "is_active": True},
        ]
        for s in services_data:
            s["created_at"] = now
            s["updated_at"] = now
            res = await db.services.insert_one(s)
            service_ids[str(s["name"])] = str(res.inserted_id)
        logger.info("Seeded 3 standard services.")
    else:
        async for s in db.services.find({}):
            service_ids[s["name"]] = str(s["_id"])

    prov_count = await db.providers.count_documents({})
    if prov_count == 0:
        providers_data = [
            {
                "display_name": "Dr. Maya Chen",
                "specialty": "Family medicine",
                "service_ids": list(service_ids.values()),
                "slot_minutes": 30,
                "is_active": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "display_name": "Dr. Bilal Ahmed",
                "specialty": "Internal medicine",
                "service_ids": [v for k, v in service_ids.items() if "General" in k or "Follow-up" in k],
                "slot_minutes": 30,
                "is_active": True,
                "created_at": now,
                "updated_at": now,
            },
            {
                "display_name": "Dr. Leena Shah",
                "specialty": "Dermatology",
                "service_ids": [v for k, v in service_ids.items() if "Skin" in k],
                "slot_minutes": 30,
                "is_active": True,
                "created_at": now,
                "updated_at": now,
            },
        ]
        for p in providers_data:
            res = await db.providers.insert_one(p)
            provider_id = res.inserted_id
            rules = [
                {
                    "provider_id": provider_id,
                    "weekday": day,
                    "start_local": "09:00",
                    "end_local": "17:00",
                }
                for day in range(5)
            ]
            await db.availability_rules.insert_many(rules)
        logger.info("Seeded 3 practitioners with weekly 09:00-17:00 weekday schedules.")

    await client.close()
    logger.info("Seed operation finished successfully.")


if __name__ == "__main__":
    asyncio.run(seed_data())
