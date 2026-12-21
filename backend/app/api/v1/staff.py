from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Request, status
from pymongo.errors import DuplicateKeyError

from app.api.v1.dependencies import AdminUser, Database
from app.api.v1.schemas import StaffCreate, StaffUpdate, UserPublic
from app.core.rate_limit import limiter
from app.core.security import hash_password

router = APIRouter(prefix="/admin/staff", tags=["Staff Management"])


def serialize_user(doc: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(doc["_id"]),
        "email": doc["email"],
        "full_name": doc["full_name"],
        "role": doc.get("role", "staff"),
        "is_active": doc.get("is_active", True),
        "created_at": doc.get("created_at", datetime.now(timezone.utc)),
    }


def parse_id(value: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Staff member not found")
    return ObjectId(value)


@router.get("", response_model=list[UserPublic])
@limiter.limit("60/minute")
async def list_staff(request: Request, db: Database, _: AdminUser) -> list[dict[str, Any]]:
    cursor = db.users.find({"role": {"$in": ["staff", "admin"]}}).sort("full_name", 1)
    return [serialize_user(row) async for row in cursor]


@router.post("", response_model=UserPublic, status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
async def create_staff(request: Request, body: StaffCreate, db: Database, _: AdminUser) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    document = {
        "email": body.email,
        "full_name": body.full_name,
        "password_hash": hash_password(body.password),
        "role": body.role,
        "is_active": body.is_active,
        "created_at": now,
        "updated_at": now,
    }
    try:
        result = await db.users.insert_one(document)
    except DuplicateKeyError:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail={
                "message": "A user with this email address already exists.",
                "quick_fix": "Use a different email address for the new staff member.",
            },
        ) from None
    document["_id"] = result.inserted_id
    return serialize_user(document)


@router.patch("/{user_id}", response_model=UserPublic)
@limiter.limit("30/minute")
async def update_staff(
    request: Request,
    user_id: str,
    body: StaffUpdate,
    db: Database,
    admin: AdminUser,
) -> dict[str, Any]:
    object_id = parse_id(user_id)
    update_data = body.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Provide at least one field to update")

    # If updating role or deactivating, prevent self-lockout
    if str(admin["_id"]) == str(object_id):
        if update_data.get("role") and update_data["role"] != "admin":
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Cannot change role of your own active administrator account.",
            )
        if update_data.get("is_active") is False:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Cannot deactivate your own active administrator account.",
            )

    set_fields: dict[str, Any] = {
        key: value for key, value in update_data.items() if key != "password"
    }
    now = datetime.now(timezone.utc)
    if body.password:
        set_fields["password_hash"] = hash_password(body.password)
        set_fields["security_updated_at"] = now
    if "role" in update_data or "is_active" in update_data:
        set_fields["security_updated_at"] = now
    set_fields["updated_at"] = now

    user = await db.users.find_one_and_update(
        {"_id": object_id},
        {"$set": set_fields},
        return_document=True,
    )
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Staff member not found")
    return serialize_user(user)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("20/minute")
async def delete_staff(
    request: Request,
    user_id: str,
    db: Database,
    admin: AdminUser,
) -> None:
    object_id = parse_id(user_id)
    if str(admin["_id"]) == str(object_id):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Cannot delete your own active administrator account.",
        )
    result = await db.users.delete_one({"_id": object_id})
    if result.deleted_count != 1:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Staff member not found")
