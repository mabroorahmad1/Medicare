from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field

from app.api.v1.dependencies import AdminUser, Database, StaffUser, find_provider_for_user
from app.api.v1.schemas import StrictModel
from app.core.config import settings
from app.core.rate_limit import limiter

router = APIRouter(tags=["Availability"])


class WeeklyRule(StrictModel):
    provider_id: str
    weekday: int = Field(ge=0, le=6)
    start_local: time
    end_local: time


class AvailabilityException(StrictModel):
    provider_id: str
    date: date
    start_local: time
    end_local: time
    kind: Literal["time_off", "extra_hours"]
    reason: str = Field(default="", max_length=300)


class AvailabilityExceptionPublic(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    provider_id: str
    date: date
    start_local: time
    end_local: time
    kind: str
    reason: str


def parse_object_id(value: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Practitioner not found")
    return ObjectId(value)


def localize(day: date, value: time, zone: ZoneInfo) -> datetime:
    return datetime.combine(day, value, tzinfo=zone).astimezone(timezone.utc)


def parse_local_time(value: str | time) -> time:
    return value if isinstance(value, time) else time.fromisoformat(value)


def subtract_window(
    windows: list[tuple[time, time]],
    sub_start: time,
    sub_end: time,
) -> list[tuple[time, time]]:
    """Subtracts a time range (sub_start to sub_end) from a list of (start, end) windows,
    splitting the window into two if the time off falls in the middle."""
    result: list[tuple[time, time]] = []
    for w_start, w_end in windows:
        if sub_end <= w_start or sub_start >= w_end:
            result.append((w_start, w_end))
        elif sub_start <= w_start and sub_end >= w_end:
            continue
        elif sub_start > w_start and sub_end < w_end:
            result.append((w_start, sub_start))
            result.append((sub_end, w_end))
        elif sub_start <= w_start and sub_end < w_end:
            result.append((sub_end, w_end))
        elif sub_start > w_start and sub_end >= w_end:
            result.append((w_start, sub_start))
    return result


@router.get("/availability")
@limiter.limit("60/minute")
async def available_slots(
    request: Request,
    db: Database,
    service_id: str,
    day: date,
    provider_id: str | None = None,
) -> list[dict[str, Any]]:
    try:
        zone = ZoneInfo(settings.business_timezone)
        service_object_id = ObjectId(service_id)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Invalid service or timezone") from None
    service = await db.services.find_one({"_id": service_object_id, "is_active": True})
    if service is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service not found")
    now = datetime.now(timezone.utc)
    if day < (now + timedelta(hours=settings.min_lead_hours)).astimezone(zone).date():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose a later date")
    if day > (now + timedelta(days=settings.max_horizon_days)).astimezone(zone).date():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Date is outside the booking window")
    provider_query: dict[str, Any] = {"is_active": True, "service_ids": service_id}
    if provider_id:
        provider_query["_id"] = parse_object_id(provider_id)
    providers = [provider async for provider in db.providers.find(provider_query)]
    slots: list[dict[str, Any]] = []
    for provider in providers:
        prov_id_match = {"$in": [provider["_id"], str(provider["_id"])]}
        rule = await db.availability_rules.find_one({"provider_id": prov_id_match, "weekday": day.weekday()})
        if rule is None:
            continue
        windows = [(parse_local_time(rule["start_local"]), parse_local_time(rule["end_local"]))]
        exceptions = [exception async for exception in db.availability_exceptions.find({"provider_id": prov_id_match, "date": day.isoformat()})]
        for exception in exceptions:
            if exception["kind"] == "time_off":
                ex_start = parse_local_time(exception["start_local"])
                ex_end = parse_local_time(exception["end_local"])
                windows = subtract_window(windows, ex_start, ex_end)
            elif exception["kind"] == "extra_hours":
                windows.append((parse_local_time(exception["start_local"]), parse_local_time(exception["end_local"])))
        step_minutes = provider.get("slot_minutes", settings.default_slot_minutes)
        duration = timedelta(minutes=service["duration_minutes"])
        for window_start, window_end in windows:
            cursor = localize(day, window_start, zone)
            stop = localize(day, window_end, zone)
            rem = cursor.minute % 30
            if rem != 0 or cursor.second or cursor.microsecond:
                cursor = cursor.replace(second=0, microsecond=0) + timedelta(minutes=(30 - rem if rem != 0 else 30))
            while cursor + duration <= stop:
                if cursor >= now + timedelta(hours=settings.min_lead_hours):
                    slot_cursor = int(cursor.timestamp() // 1800 * 1800)
                    slot_end = int((cursor + duration).timestamp())
                    free = True
                    while slot_cursor < slot_end:
                        if await db.slot_holds.find_one({"key": f"p:{provider['_id']}:{slot_cursor}"}):
                            free = False
                            break
                        slot_cursor += 1800
                    if free:
                        # Check overlapping active appointments directly
                        conflict = await db.appointments.find_one({
                            "provider_id": prov_id_match,
                            "status": {"$in": ["confirmed", "arrived", "in_consultation"]},
                            "start_utc": {"$lt": cursor + duration},
                            "end_utc": {"$gt": cursor},
                        })
                        if conflict is None:
                            slots.append({
                                "provider_id": str(provider["_id"]),
                                "start_utc": cursor,
                                "end_utc": cursor + duration,
                                "start_local": cursor.astimezone(zone).isoformat(),
                            })
                cursor += timedelta(minutes=step_minutes)
    return sorted(slots, key=lambda item: item["start_utc"])


@router.get("/admin/availability/rules")
@limiter.limit("60/minute")
async def list_rules(request: Request, db: Database, user: StaffUser) -> list[dict[str, Any]]:
    query: dict[str, Any] = {}
    if user.get("role") == "staff":
        provider = await find_provider_for_user(db, user)
        if provider:
            query["provider_id"] = {"$in": [provider["_id"], str(provider["_id"])]}
        else:
            query["provider_id"] = None
    results = []
    async for rule in db.availability_rules.find(query).sort([("provider_id", 1), ("weekday", 1)]):
        results.append({**{key: value for key, value in rule.items() if key != "_id"}, "id": str(rule["_id"]), "provider_id": str(rule["provider_id"])})
    return results


@router.put("/admin/availability/rules")
@limiter.limit("30/minute")
async def save_rule(request: Request, body: WeeklyRule, db: Database, user: StaffUser) -> dict[str, Any]:
    provider_id = parse_object_id(body.provider_id)
    if user.get("role") == "staff":
        provider = await find_provider_for_user(db, user)
        if not provider or str(provider["_id"]) != str(provider_id):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                detail={"message": "Staff members can only edit their own availability rules."},
            )
    if await db.providers.find_one({"_id": provider_id, "is_active": True}) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Practitioner not found")
    if body.end_local <= body.start_local:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "End time must be after start time")
    values = {
        **body.model_dump(exclude={"provider_id", "start_local", "end_local"}),
        "provider_id": provider_id,
        "start_local": body.start_local.isoformat(timespec="minutes"),
        "end_local": body.end_local.isoformat(timespec="minutes"),
        "updated_at": datetime.now(timezone.utc),
    }
    await db.availability_rules.update_one(
        {"provider_id": {"$in": [provider_id, str(provider_id)]}, "weekday": body.weekday},
        {"$set": values, "$setOnInsert": {"created_at": datetime.now(timezone.utc)}},
        upsert=True,
    )
    saved = await db.availability_rules.find_one({"provider_id": {"$in": [provider_id, str(provider_id)]}, "weekday": body.weekday})
    if not saved:
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Failed to retrieve saved availability rule")
    return {**{key: value for key, value in saved.items() if key != "_id"}, "id": str(saved["_id"]), "provider_id": str(provider_id)}


@router.delete("/admin/availability/rules", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("30/minute")
async def delete_rule(
    request: Request,
    provider_id: str,
    weekday: int,
    db: Database,
    user: StaffUser,
) -> None:
    prov_id = parse_object_id(provider_id)
    if user.get("role") == "staff":
        provider = await find_provider_for_user(db, user)
        if not provider or str(provider["_id"]) != str(prov_id):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                detail={"message": "Staff members can only edit their own availability rules."},
            )
    await db.availability_rules.delete_one({"provider_id": {"$in": [prov_id, str(prov_id)]}, "weekday": weekday})


@router.get("/admin/availability/exceptions")
@limiter.limit("60/minute")
async def list_exceptions(request: Request, db: Database, user: StaffUser, day: date | None = None) -> list[dict[str, Any]]:
    query: dict[str, Any] = {"date": day.isoformat()} if day else {}
    if user.get("role") == "staff":
        provider = await find_provider_for_user(db, user)
        if provider:
            query["provider_id"] = {"$in": [provider["_id"], str(provider["_id"])]}
        else:
            query["provider_id"] = None
    results = []
    async for exception in db.availability_exceptions.find(query).sort("date", 1):
        results.append({
            **{key: value for key, value in exception.items() if key != "_id"},
            "id": str(exception["_id"]),
            "provider_id": str(exception["provider_id"]),
            "date": str(exception.get("date", "")),
            "start_local": str(exception.get("start_local", "")),
            "end_local": str(exception.get("end_local", "")),
            "kind": str(exception.get("kind", "")),
            "reason": str(exception.get("reason", "")),
        })
    return results


@router.post("/admin/availability/exceptions", status_code=status.HTTP_201_CREATED)
@limiter.limit("20/minute")
async def add_exception(request: Request, body: AvailabilityException, db: Database, user: StaffUser) -> dict[str, Any]:
    provider_id = parse_object_id(body.provider_id)
    if user.get("role") == "staff":
        provider = await find_provider_for_user(db, user)
        if not provider or str(provider["_id"]) != str(provider_id):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                detail={"message": "Staff members can only manage exceptions for their own schedule."},
            )
    if body.end_local <= body.start_local:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "End time must be after start time")
    if await db.providers.find_one({"_id": provider_id}) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Practitioner not found")
    zone = ZoneInfo(settings.business_timezone)
    start = localize(body.date, body.start_local, zone)
    end = localize(body.date, body.end_local, zone)
    if body.kind == "time_off":
        conflicts = await db.appointments.find_one({
            "provider_id": {"$in": [provider_id, str(provider_id)]},
            "status": {"$in": ["confirmed", "arrived", "in_consultation"]},
            "start_utc": {"$lt": end},
            "end_utc": {"$gt": start},
        })
        if conflicts:
            raise HTTPException(status.HTTP_409_CONFLICT, "Time off overlaps a booked appointment")
    document = {
        **body.model_dump(exclude={"provider_id", "date", "start_local", "end_local"}),
        "provider_id": provider_id,
        "date": body.date.isoformat(),
        "start_local": body.start_local.isoformat(timespec="minutes"),
        "end_local": body.end_local.isoformat(timespec="minutes"),
        "start_utc": start,
        "end_utc": end,
        "created_at": datetime.now(timezone.utc),
    }
    result = await db.availability_exceptions.insert_one(document)
    return {
        "id": str(result.inserted_id),
        "provider_id": str(provider_id),
        "date": body.date.isoformat(),
        "start_local": body.start_local.isoformat(timespec="minutes"),
        "end_local": body.end_local.isoformat(timespec="minutes"),
        "kind": body.kind,
        "reason": body.reason,
    }


@router.delete("/admin/availability/exceptions/{exception_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("30/minute")
async def delete_exception(
    request: Request,
    exception_id: str,
    db: Database,
    user: StaffUser,
) -> None:
    object_id = parse_object_id(exception_id)
    exception = await db.availability_exceptions.find_one({"_id": object_id})
    if exception is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Availability exception not found")
    if user.get("role") == "staff":
        provider = await find_provider_for_user(db, user)
        if not provider or str(exception.get("provider_id")) != str(provider["_id"]):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                detail={"message": "Staff members can only delete exceptions for their own schedule."},
            )
    await db.availability_exceptions.delete_one({"_id": object_id})
