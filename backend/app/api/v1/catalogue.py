from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Request, status
from pymongo.errors import DuplicateKeyError

from app.api.v1.dependencies import AdminUser, CurrentUser, Database, StaffUser, find_provider_for_user
from app.api.v1.schemas import ProviderCreate, ProviderUpdate, ServiceCreate, ServiceUpdate
from app.core.rate_limit import limiter

router = APIRouter(tags=["Catalogue"])


def serialize(document: dict[str, Any]) -> dict[str, Any]:
    def clean(value: Any) -> Any:
        if isinstance(value, ObjectId):
            return str(value)
        if isinstance(value, dict):
            return {key: clean(item) for key, item in value.items()}
        if isinstance(value, list):
            return [clean(item) for item in value]
        return value

    result = clean({key: value for key, value in document.items() if key != "_id"})
    result["id"] = str(document["_id"])
    return result


def parse_id(value: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Resource not found")
    return ObjectId(value)


@router.get("/services")
@limiter.limit("60/minute")
async def list_services(request: Request, db: Database) -> list[dict[str, Any]]:
    cursor = db.services.find({"is_active": True}).sort("name", 1)
    return [serialize(row) async for row in cursor]


@router.post("/admin/services", status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
async def create_service(request: Request, body: ServiceCreate, db: Database, _: AdminUser) -> dict[str, Any]:
    document = {**body.model_dump(), "created_at": datetime.now(timezone.utc), "updated_at": datetime.now(timezone.utc)}
    result = await db.services.insert_one(document)
    document["_id"] = result.inserted_id
    return serialize(document)


@router.patch("/admin/services/{service_id}")
@limiter.limit("30/minute")
async def update_service(request: Request, service_id: str, body: ServiceUpdate, db: Database, _: AdminUser) -> dict[str, Any]:
    object_id = parse_id(service_id)
    update = body.model_dump(exclude_unset=True)
    if not update:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Provide at least one field to update")
    update["updated_at"] = datetime.now(timezone.utc)
    document = await db.services.find_one_and_update({"_id": object_id}, {"$set": update}, return_document=True)
    if document is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service not found")
    return serialize(document)


@router.delete("/admin/services/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("30/minute")
async def delete_service(request: Request, service_id: str, db: Database, _: AdminUser) -> None:
    object_id = parse_id(service_id)
    res = await db.services.delete_one({"_id": object_id})
    if res.deleted_count == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service not found")
    # Clean up service references in providers
    await db.providers.update_many({"service_ids": service_id}, {"$pull": {"service_ids": service_id}})


@router.get("/providers")
@limiter.limit("60/minute")
async def list_providers(request: Request, db: Database, service_id: str | None = None) -> list[dict[str, Any]]:
    query: dict[str, Any] = {"is_active": True}
    if service_id:
        query["service_ids"] = service_id
    else:
        query["service_ids"] = {"$exists": True, "$not": {"$size": 0}}
    cursor = db.providers.find(query).sort("display_name", 1)
    return [serialize(row) async for row in cursor]


@router.post("/admin/providers", status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
async def create_provider(request: Request, body: ProviderCreate, db: Database, _: AdminUser) -> dict[str, Any]:
    document = {**body.model_dump(), "created_at": datetime.now(timezone.utc), "updated_at": datetime.now(timezone.utc)}
    result = await db.providers.insert_one(document)
    document["_id"] = result.inserted_id
    return serialize(document)


@router.patch("/admin/providers/{provider_id}")
@limiter.limit("30/minute")
async def update_provider(request: Request, provider_id: str, body: ProviderUpdate, db: Database, _: AdminUser) -> dict[str, Any]:
    update = body.model_dump(exclude_unset=True)
    if not update:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Provide at least one field to update")
    update["updated_at"] = datetime.now(timezone.utc)
    document = await db.providers.find_one_and_update(
        {"_id": parse_id(provider_id)}, {"$set": update}, return_document=True
    )
    if document is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Practitioner not found")
    return serialize(document)


@router.delete("/admin/providers/{provider_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("30/minute")
async def delete_provider(request: Request, provider_id: str, db: Database, _: AdminUser) -> None:
    object_id = parse_id(provider_id)
    res = await db.providers.delete_one({"_id": object_id})
    if res.deleted_count == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Practitioner not found")
    # Clean up availability rules and exceptions for this provider
    await db.availability_rules.delete_many({"provider_id": object_id})
    await db.availability_exceptions.delete_many({"provider_id": object_id})


@router.get("/admin/services")
@limiter.limit("60/minute")
async def admin_list_services(request: Request, db: Database, _: AdminUser) -> list[dict[str, Any]]:
    return [serialize(row) async for row in db.services.find({}).sort("name", 1)]


@router.get("/admin/providers")
@limiter.limit("60/minute")
async def admin_list_providers(request: Request, db: Database, user: StaffUser) -> list[dict[str, Any]]:
    if user.get("role") == "staff":
        provider = await find_provider_for_user(db, user)
        return [serialize(provider)] if provider else []
    return [serialize(row) async for row in db.providers.find({}).sort("display_name", 1)]
