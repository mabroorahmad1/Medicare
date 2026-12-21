from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Request, status
from pymongo.errors import BulkWriteError, DuplicateKeyError

from app.api.v1.dependencies import AdminUser, CurrentUser, Database, StaffUser, find_provider_for_user
from app.api.v1.schemas import AppointmentCancel, AppointmentCreate, AppointmentStatusUpdate
from app.core.config import settings
from app.core.rate_limit import limiter

router = APIRouter(tags=["Appointments"])
SLOT = timedelta(minutes=30)


def serialize(document: dict[str, Any]) -> dict[str, Any]:
    def clean(value: Any) -> Any:
        if isinstance(value, ObjectId):
            return str(value)
        if isinstance(value, datetime):
            if value.tzinfo is None:
                value = value.replace(tzinfo=timezone.utc)
            return value.isoformat()
        if isinstance(value, dict):
            return {key: clean(item) for key, item in value.items()}
        if isinstance(value, list):
            return [clean(item) for item in value]
        return value

    return {**clean({key: value for key, value in document.items() if key != "_id"}), "id": str(document["_id"])}


def parse_id(value: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Appointment not found")
    return ObjectId(value)


@router.get("/appointments")
@limiter.limit("60/minute")
async def list_my_appointments(request: Request, db: Database, user: CurrentUser) -> list[dict[str, Any]]:
    cursor = db.appointments.find({"customer_id": user["_id"]}).sort("start_utc", -1)
    return [serialize(row) async for row in cursor]


@router.post("/appointments", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
async def create_appointment(
    request: Request,
    body: AppointmentCreate,
    db: Database,
    user: CurrentUser,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    if body.start_utc < now + timedelta(hours=settings.min_lead_hours):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose a time with more booking notice")
    if body.start_utc > now + timedelta(days=settings.max_horizon_days):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That date is outside the booking window")
    if body.start_utc.minute not in (0, 30) or body.start_utc.second or body.start_utc.microsecond:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Appointment start must align to a 30-minute slot")
    try:
        service_id, provider_id = ObjectId(body.service_id), ObjectId(body.provider_id)
    except Exception:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service or practitioner not found") from None

    # Idempotency check: if client sent an Idempotency-Key, return previous result if already booked
    idempotency_key = request.headers.get("Idempotency-Key") or request.headers.get("X-Idempotency-Key")
    if idempotency_key:
        cached = await db.idempotency_keys.find_one({"user_id": user["_id"], "key": idempotency_key})
        if cached and "response" in cached:
            return cached["response"]

    # Layer 1: Distributed Redis Lock on provider + slot to serialize concurrent attempts
    redis = getattr(request.app.state, "redis", None)
    slot_ts = int(body.start_utc.timestamp() // SLOT.total_seconds() * SLOT.total_seconds())
    lock_key = f"lock:slot:{provider_id}:{slot_ts}"
    lock_token = str(uuid4())
    lock_acquired = False

    if redis is not None:
        try:
            lock_acquired = bool(await redis.set(lock_key, lock_token, nx=True, ex=15))
            if not lock_acquired:
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    "That appointment time is currently being reserved by another user. Please choose another slot.",
                )
        except HTTPException:
            raise
        except Exception:
            # Fall back to database transactions if Redis is temporarily unreachable
            pass

    try:
        async with request.app.state.mongo.start_session() as session:
            try:
                async with await session.start_transaction():
                    service = await db.services.find_one({"_id": service_id, "is_active": True}, session=session)
                    provider = await db.providers.find_one({"_id": provider_id, "is_active": True}, session=session)
                    if service is None or provider is None:
                        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service or practitioner not found")
                    if provider_id and provider.get("service_ids") and body.service_id not in provider["service_ids"]:
                        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Practitioner does not offer this service")
                    active_count = await db.appointments.count_documents(
                        {"customer_id": user["_id"], "status": {"$in": ["confirmed", "arrived", "in_consultation"]}},
                        session=session,
                    )
                    if active_count >= settings.max_active_per_customer:
                        raise HTTPException(status.HTTP_409_CONFLICT, "Active appointment limit reached")

                    end_utc = body.start_utc + timedelta(minutes=service["duration_minutes"])

                    # Layer 2: Check for direct overlapping active appointments for this provider
                    provider_overlap = await db.appointments.find_one(
                        {
                            "provider_id": provider_id,
                            "status": {"$in": ["confirmed", "arrived", "in_consultation"]},
                            "start_utc": {"$lt": end_utc},
                            "end_utc": {"$gt": body.start_utc},
                        },
                        session=session,
                    )
                    if provider_overlap is not None:
                        raise HTTPException(status.HTTP_409_CONFLICT, "That appointment time is no longer available")

                    # Check for patient conflict: cannot book simultaneous appointments with different clinicians
                    customer_overlap = await db.appointments.find_one(
                        {
                            "customer_id": user["_id"],
                            "status": {"$in": ["confirmed", "arrived", "in_consultation"]},
                            "start_utc": {"$lt": end_utc},
                            "end_utc": {"$gt": body.start_utc},
                        },
                        session=session,
                    )
                    if customer_overlap is not None:
                        raise HTTPException(
                            status.HTTP_409_CONFLICT,
                            "You already have another appointment scheduled at this time.",
                        )

                    appointment_id = ObjectId()
                    appointment = {
                        "customer_id": user["_id"],
                        "provider_id": provider_id,
                        "service_id": service_id,
                        "start_utc": body.start_utc,
                        "end_utc": end_utc,
                        "status": "confirmed",
                        "customer_snapshot": {"name": user["full_name"], "email": user["email"]},
                        "provider_snapshot": {"name": provider["display_name"]},
                        "service_snapshot": {"name": service["name"], "duration_minutes": service["duration_minutes"]},
                        "version": 1,
                        "created_at": now,
                        "updated_at": now,
                    }
                    await db.appointments.insert_one({"_id": appointment_id, **appointment}, session=session)

                    # Layer 3: Discrete 30-minute slot holds with database-level UNIQUE constraint
                    slot_start = int(body.start_utc.timestamp() // SLOT.total_seconds() * SLOT.total_seconds())
                    slot_end = int(end_utc.timestamp())
                    holds = []
                    while slot_start < slot_end:
                        slot_time = datetime.fromtimestamp(slot_start, timezone.utc)
                        holds.extend([
                            {"key": f"p:{provider_id}:{slot_start}", "appointment_id": appointment_id, "provider_id": provider_id, "slot_start_utc": slot_time},
                            {"key": f"c:{user['_id']}:{slot_start}", "appointment_id": appointment_id, "customer_id": user["_id"], "slot_start_utc": slot_time},
                        ])
                        slot_start += int(SLOT.total_seconds())
                    await db.slot_holds.insert_many(holds, session=session, ordered=True)
                    await db.audit_log.insert_one(
                        {"entity_id": appointment_id, "actor_id": user["_id"], "action": "booked", "to": "confirmed", "at": now},
                        session=session,
                    )
                    start_display = body.start_utc.strftime("%A, %B %d, %Y at %I:%M %p UTC")
                    outbox_items = [
                        {
                            "to": user["email"],
                            "subject": f"Appointment Confirmed: {service['name']} with {provider['display_name']}",
                            "template": "booking_confirmed_patient",
                            "payload": {
                                "patient_name": user["full_name"],
                                "provider_name": provider["display_name"],
                                "service_name": service["name"],
                                "duration_minutes": service["duration_minutes"],
                                "start_display": start_display,
                                "appointment_id": str(appointment_id),
                            },
                            "status": "pending",
                            "attempts": 0,
                            "created_at": now,
                        }
                    ]
                    provider_email = provider.get("email")
                    if provider_email:
                        outbox_items.append({
                            "to": provider_email,
                            "subject": f"New Consultation: {service['name']} with {user['full_name']}",
                            "template": "booking_confirmed_provider",
                            "payload": {
                                "patient_name": user["full_name"],
                                "patient_email": user["email"],
                                "provider_name": provider["display_name"],
                                "service_name": service["name"],
                                "duration_minutes": service["duration_minutes"],
                                "start_display": start_display,
                                "appointment_id": str(appointment_id),
                            },
                            "status": "pending",
                            "attempts": 0,
                            "created_at": now,
                        })
                    await db.email_outbox.insert_many(outbox_items, session=session)
            except (DuplicateKeyError, BulkWriteError):
                raise HTTPException(status.HTTP_409_CONFLICT, "That appointment time is no longer available") from None
    finally:
        if lock_acquired and redis is not None:
            try:
                val = await redis.get(lock_key)
                if val == lock_token or (isinstance(val, bytes) and val.decode() == lock_token):
                    await redis.delete(lock_key)
            except Exception:
                pass

    response_data = serialize({"_id": appointment_id, **appointment})
    if idempotency_key:
        try:
            await db.idempotency_keys.update_one(
                {"user_id": user["_id"], "key": idempotency_key},
                {"$set": {"response": response_data, "created_at": now}},
                upsert=True,
            )
        except Exception:
            pass
    return response_data


@router.post("/appointments/{appointment_id}/cancel")
@limiter.limit("10/minute")
async def cancel_appointment(
    request: Request,
    appointment_id: str,
    body: AppointmentCancel,
    db: Database,
    user: CurrentUser,
) -> dict[str, Any]:
    query = {"_id": parse_id(appointment_id), "customer_id": user["_id"], "status": "confirmed"}
    appointment = await db.appointments.find_one(query)
    if appointment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Appointment not found or cannot be cancelled")
    start_utc = appointment["start_utc"]
    if start_utc.tzinfo is None:
        start_utc = start_utc.replace(tzinfo=timezone.utc)
    if start_utc - datetime.now(timezone.utc) < timedelta(hours=settings.cancel_cutoff_hours):
        raise HTTPException(status.HTTP_409_CONFLICT, "This appointment is inside the cancellation cutoff")
    now = datetime.now(timezone.utc)
    async with request.app.state.mongo.start_session() as session:
        async with await session.start_transaction():
            changed = await db.appointments.update_one(
                {**query, "version": appointment["version"]},
                {"$set": {"status": "cancelled_by_customer", "cancel_reason": body.reason, "updated_at": now}, "$inc": {"version": 1}},
                session=session,
            )
            if changed.modified_count != 1:
                raise HTTPException(status.HTTP_409_CONFLICT, "Appointment changed; refresh and try again")
            await db.slot_holds.delete_many({"appointment_id": appointment["_id"]}, session=session)
            await db.audit_log.insert_one({"entity_id": appointment["_id"], "actor_id": user["_id"], "action": "status_changed", "from": "confirmed", "to": "cancelled_by_customer", "reason": body.reason, "at": now}, session=session)
            await db.email_outbox.insert_one(
                {
                    "to": user["email"],
                    "subject": f"Appointment Cancelled: {appointment['service_snapshot']['name']}",
                    "template": "booking_cancelled",
                    "payload": {
                        "patient_name": user["full_name"],
                        "service_name": appointment["service_snapshot"]["name"],
                        "provider_name": appointment["provider_snapshot"]["name"],
                        "reason": body.reason,
                        "appointment_id": str(appointment["_id"]),
                    },
                    "status": "pending",
                    "attempts": 0,
                    "created_at": now,
                },
                session=session,
            )
    appointment.update(status="cancelled_by_customer", cancel_reason=body.reason, version=appointment["version"] + 1)
    return serialize(appointment)


@router.get("/admin/appointments")
@limiter.limit("60/minute")
async def list_all_appointments(request: Request, db: Database, user: StaffUser) -> list[dict[str, Any]]:
    query: dict[str, Any] = {}
    if user.get("role") == "staff":
        provider = await find_provider_for_user(db, user)
        if provider:
            query["provider_id"] = {"$in": [provider["_id"], str(provider["_id"])]}
        else:
            query["provider_id"] = None
    cursor = db.appointments.find(query).sort("start_utc", 1)
    return [serialize(row) async for row in cursor]


@router.patch("/admin/appointments/{appointment_id}/status")
@limiter.limit("30/minute")
async def update_appointment_status(
    request: Request,
    appointment_id: str,
    body: AppointmentStatusUpdate,
    db: Database,
    user: StaffUser,
) -> dict[str, Any]:
    object_id = parse_id(appointment_id)
    appointment = await db.appointments.find_one({"_id": object_id})
    if appointment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Appointment not found")
    if user.get("role") == "staff":
        provider = await find_provider_for_user(db, user)
        if not provider or str(appointment.get("provider_id")) != str(provider["_id"]):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                detail={"message": "Staff members can only manage status for their own appointments."},
            )
    if appointment["version"] != body.expected_version:
        raise HTTPException(status.HTTP_409_CONFLICT, "Appointment changed; refresh and try again")
    allowed = {
        "confirmed": {"arrived", "in_consultation", "completed", "no_show", "cancelled_by_admin"},
        "arrived": {"in_consultation", "completed", "no_show", "cancelled_by_admin"},
        "in_consultation": {"completed", "cancelled_by_admin"},
    }
    if body.status not in allowed.get(appointment["status"], set()):
        raise HTTPException(status.HTTP_409_CONFLICT, "This status transition is not allowed")
    now = datetime.now(timezone.utc)
    async with request.app.state.mongo.start_session() as session:
        async with await session.start_transaction():
            result = await db.appointments.update_one(
                {"_id": object_id, "version": body.expected_version},
                {"$set": {"status": body.status, "updated_at": now, **({"cancel_reason": body.reason} if body.status == "cancelled_by_admin" else {})}, "$inc": {"version": 1}},
                session=session,
            )
            if result.modified_count != 1:
                raise HTTPException(status.HTTP_409_CONFLICT, "Appointment changed; refresh and try again")
            if body.status in ("cancelled_by_admin", "no_show"):
                await db.slot_holds.delete_many({"appointment_id": object_id}, session=session)
                if body.status == "cancelled_by_admin":
                    patient_email = appointment.get("customer_snapshot", {}).get("email")
                    if patient_email:
                        await db.email_outbox.insert_one(
                            {
                                "to": patient_email,
                                "subject": f"Appointment Cancelled: {appointment['service_snapshot']['name']}",
                                "template": "booking_cancelled",
                                "payload": {
                                    "patient_name": appointment.get("customer_snapshot", {}).get("name", "Patient"),
                                    "service_name": appointment["service_snapshot"]["name"],
                                    "provider_name": appointment["provider_snapshot"]["name"],
                                    "reason": body.reason or "Cancelled by clinic administration",
                                    "appointment_id": str(object_id),
                                },
                                "status": "pending",
                                "attempts": 0,
                                "created_at": now,
                            },
                            session=session,
                        )
            await db.audit_log.insert_one({"entity_id": object_id, "actor_id": user["_id"], "action": "status_changed", "from": appointment["status"], "to": body.status, "reason": body.reason, "at": now}, session=session)
    appointment.update(status=body.status, version=body.expected_version + 1, updated_at=now)
    return serialize(appointment)


@router.get("/admin/users")
@limiter.limit("30/minute")
async def list_users(request: Request, db: Database, _: AdminUser) -> list[dict[str, Any]]:
    projection = {"password_hash": 0, "reset_token_hash": 0}
    return [serialize(row) async for row in db.users.find({}, projection).sort("created_at", -1).limit(500)]


@router.get("/admin/audit/{appointment_id}")
@limiter.limit("60/minute")
async def appointment_audit(request: Request, appointment_id: str, db: Database, user: StaffUser) -> list[dict[str, Any]]:
    object_id = parse_id(appointment_id)
    if user.get("role") == "staff":
        appointment = await db.appointments.find_one({"_id": object_id})
        provider = await find_provider_for_user(db, user)
        if not appointment or not provider or appointment.get("provider_id") != provider["_id"]:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                detail={"message": "Staff members can only view audit logs for their own appointments."},
            )
    rows = db.audit_log.find({"entity_id": object_id}).sort("at", -1).limit(200)
    return [serialize(row) async for row in rows]
