import hmac
import re
from datetime import datetime, timezone
from typing import Annotated, Any, cast, TypeAlias

import jwt
from bson import ObjectId
from fastapi import Depends, HTTPException, Request, status
from pymongo.asynchronous.database import AsyncDatabase

from app.core.database import get_database
from app.core.security import decode_access_token

Database: TypeAlias = Annotated[AsyncDatabase[Any], Depends(get_database)]


async def get_current_user(request: Request, db: Database) -> dict[str, Any]:
    token = request.cookies.get("access_token")
    if not token:
        credentials = request.headers.get("authorization", "")
        if credentials.lower().startswith("bearer "):
            token = credentials[7:].strip()
    if not token:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            detail={
                "message": "Authentication required to access this resource.",
                "quick_fix": "Please sign in with your email and password.",
            },
        )
    try:
        payload = decode_access_token(token)
        subject = payload.get("sub")
        user_id = ObjectId(str(subject))
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            detail={
                "message": "Your session token is expired or invalid.",
                "quick_fix": "Please sign in again to refresh your session.",
            },
        ) from None
    # Verify token has not been revoked on logout
    if await db["revoked_tokens"].find_one({"token": token}):
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            detail={
                "message": "Your session has been logged out.",
                "quick_fix": "Please log in again to continue.",
            },
        )
    user = await db["users"].find_one({"_id": user_id, "is_active": True})
    if user is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            detail={
                "message": "User account was not found or has been deactivated.",
                "quick_fix": "Sign in with an active account or contact practice support.",
            },
        )
    user_data = dict(user)
    # Reject tokens issued prior to a security-sensitive account update (password/role change)
    security_updated_at = user_data.get("security_updated_at")
    token_iat = payload.get("iat")
    if isinstance(security_updated_at, datetime) and isinstance(token_iat, (int, float)):
        if security_updated_at.tzinfo is None:
            security_updated_at = security_updated_at.replace(tzinfo=timezone.utc)
        if token_iat + 1 < security_updated_at.timestamp():
            raise HTTPException(
                status.HTTP_401_UNAUTHORIZED,
                detail={
                    "message": "Your account permissions or credentials were updated. Please sign in again.",
                    "quick_fix": "Sign in again with your current credentials.",
                },
            )
    # Treat every other person as patient unless explicitly staff or admin
    if user_data.get("role") not in {"admin", "staff"}:
        user_data["role"] = "patient"
    return cast(dict[str, Any], user_data)


async def require_csrf(request: Request) -> None:
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    if request.headers.get("authorization", "").lower().startswith("bearer "):
        return
    cookie_value = request.cookies.get("csrf_token", "")
    header_value = request.headers.get("x-csrf-token", "")
    if not cookie_value or not header_value or not hmac.compare_digest(cookie_value, header_value):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            detail={
                "message": "Session security validation failed (CSRF token missing or expired).",
                "quick_fix": "Please refresh the page or log in again.",
            },
        )


async def get_authenticated_user(
    request: Request,
    user: Annotated[dict[str, Any], Depends(get_current_user)],
) -> dict[str, Any]:
    await require_csrf(request)
    return user


async def require_staff(user: Annotated[dict[str, Any], Depends(get_authenticated_user)]) -> dict[str, Any]:
    if user.get("role") not in {"admin", "staff"}:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            detail={
                "message": "Staff privileges required to perform this action.",
                "quick_fix": "Sign in with an authorized staff or administrator account.",
            },
        )
    return user


async def require_admin(user: Annotated[dict[str, Any], Depends(get_authenticated_user)]) -> dict[str, Any]:
    if user.get("role") != "admin":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            detail={
                "message": "Administrator privileges required to perform this action.",
                "quick_fix": "Sign in with an authorized administrator account.",
            },
        )
    return user


CurrentUser: TypeAlias = Annotated[dict[str, Any], Depends(get_authenticated_user)]
StaffUser: TypeAlias = Annotated[dict[str, Any], Depends(require_staff)]
AdminUser: TypeAlias = Annotated[dict[str, Any], Depends(require_admin)]


async def find_provider_for_user(db: AsyncDatabase[Any], user: dict[str, Any]) -> dict[str, Any] | None:
    user_id = user["_id"]
    # 1. Match by user_id
    provider = await db["providers"].find_one({"$or": [{"user_id": str(user_id)}, {"user_id": user_id}]})
    if provider:
        return cast(dict[str, Any], provider)
    # 2. Match by email
    email = user.get("email")
    if email:
        provider = await db["providers"].find_one({"email": email})
        if provider:
            await db["providers"].update_one({"_id": provider["_id"]}, {"$set": {"user_id": str(user_id)}})
            return cast(dict[str, Any], provider)
    # 3. Match by name
    name = (user.get("full_name") or "").strip()
    if name:
        clean_name = re.sub(r"^dr\.?\s+", "", name, flags=re.IGNORECASE).strip()
        provider = await db["providers"].find_one({
            "$or": [
                {"display_name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}},
                {"display_name": {"$regex": f"^{re.escape(clean_name)}$", "$options": "i"}},
                {"display_name": {"$regex": re.escape(clean_name), "$options": "i"}},
            ]
        })
        if provider:
            await db["providers"].update_one(
                {"_id": provider["_id"]},
                {"$set": {"user_id": str(user_id), "email": email or provider.get("email")}},
            )
            return cast(dict[str, Any], provider)
    # 4. If staff user and still not found, auto-create a provider record for them
    if user.get("role") == "staff":
        now = datetime.now(timezone.utc)
        services_cursor = db["services"].find({"is_active": True})
        service_ids = [str(s["_id"]) async for s in services_cursor]
        doc = {
            "display_name": name or "Clinic Practitioner",
            "specialty": "Clinic Staff",
            "service_ids": service_ids,
            "slot_minutes": 30,
            "is_active": True,
            "user_id": str(user_id),
            "email": email,
            "created_at": now,
            "updated_at": now,
        }
        res = await db["providers"].insert_one(doc)
        doc["_id"] = res.inserted_id
        rules = [
            {
                "provider_id": doc["_id"],
                "weekday": day,
                "start_local": "09:00",
                "end_local": "17:00",
                "created_at": now,
            }
            for day in range(5)
        ]
        await db["availability_rules"].insert_many(rules)
        return cast(dict[str, Any], doc)
    return None