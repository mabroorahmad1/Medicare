from datetime import datetime, timezone, timedelta
from typing import Any

from secrets import token_urlsafe

from fastapi import APIRouter, HTTPException, Request, Response, status
from pymongo.errors import DuplicateKeyError

from app.api.v1.dependencies import CurrentUser, Database
from app.api.v1.schemas import LoginBody, RegisterBody, UserPublic
from app.core.config import settings
from app.core.rate_limit import limiter
from app.core.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["Authentication"])
_dummy_password_hash = hash_password("invalid-account-dummy-password")


def public_user(user: dict[str, Any]) -> UserPublic:
    return UserPublic(
        id=str(user["_id"]),
        email=user["email"],
        full_name=user["full_name"],
        role=user["role"],
        is_active=user["is_active"],
        created_at=user["created_at"],
    )


def set_session_cookies(response: Response, user_id: str) -> None:
    token = create_access_token(user_id)
    csrf_val = token_urlsafe(32)
    common: dict[str, Any] = {
        "secure": settings.effective_cookie_secure,
        "samesite": settings.effective_cookie_samesite,
    }
    response.set_cookie(
        "access_token",
        token,
        max_age=settings.jwt_expire_minutes * 60,
        httponly=True,
        path="/",
        **common,
    )
    response.set_cookie(
        "csrf_token",
        csrf_val,
        max_age=settings.jwt_expire_minutes * 60,
        httponly=False,
        path="/",
        **common,
    )
    response.headers["X-CSRF-Token"] = csrf_val
    response.headers["X-Access-Token"] = token


@router.post("/register", response_model=UserPublic, status_code=status.HTTP_201_CREATED)
@limiter.limit("3/minute")
async def register(request: Request, response: Response, body: RegisterBody, db: Database) -> UserPublic:
    user = {
        "email": str(body.email),
        "full_name": str(body.full_name),
        "password_hash": hash_password(body.password),
        "role": "customer",
        "is_active": True,
        "created_at": datetime.now(timezone.utc),
    }
    try:
        result = await db.users.insert_one(user)
    except DuplicateKeyError:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail={
                "message": "An account with this email already exists.",
                "quick_fix": "Sign in with your existing password, or use a different email address.",
            },
        ) from None
    user["_id"] = result.inserted_id
    set_session_cookies(response, str(result.inserted_id))
    return public_user(user)


@router.post("/login", response_model=UserPublic)
@limiter.limit("10/minute")
async def login(request: Request, response: Response, body: LoginBody, db: Database) -> UserPublic:
    client_ip = request.client.host if request.client else "unknown"
    attempt_key = f"login:{body.email}:{client_ip}"
    now = datetime.now(timezone.utc)

    # Brute-force & credential stuffing defense: lock out after 5 consecutive failures
    attempt_record = await db.login_attempts.find_one({"key": attempt_key})
    if attempt_record and attempt_record.get("count", 0) >= 5:
        locked_until = attempt_record.get("locked_until")
        if locked_until and locked_until > now:
            remaining_mins = max(1, int((locked_until - now).total_seconds() // 60))
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "message": f"Too many failed login attempts. Temporarily locked for {remaining_mins} more minute(s).",
                    "quick_fix": "Please wait a few minutes before trying to sign in again.",
                },
            )

    # Parameterized query with strict scalar string (prevents any operator/NoSQL injection)
    user = await db.users.find_one({"email": str(body.email)})
    password_hash = user.get("password_hash", _dummy_password_hash) if user else _dummy_password_hash
    valid = verify_password(body.password, password_hash)

    if not user or not valid or not user.get("is_active", False):
        await db.login_attempts.update_one(
            {"key": attempt_key},
            {
                "$inc": {"count": 1},
                "$set": {
                    "updated_at": now,
                    "locked_until": now + timedelta(minutes=5),
                },
            },
            upsert=True,
        )
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            detail={
                "message": "Email or password is incorrect.",
            },
        )

    # Reset failed attempts upon successful authentication
    await db.login_attempts.delete_many({"key": {"$in": [attempt_key, f"login:{body.email}:unknown"]}})

    set_session_cookies(response, str(user["_id"]))
    return public_user(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("30/minute")
async def logout(request: Request, response: Response, db: Database) -> None:
    # 1. Invalidate token in database so it cannot be reused
    token = request.cookies.get("access_token")
    if not token:
        credentials = request.headers.get("authorization", "")
        if credentials.lower().startswith("bearer "):
            token = credentials[7:].strip()
    if token:
        await db.revoked_tokens.update_one(
            {"token": token},
            {"$set": {"token": token, "revoked_at": datetime.now(timezone.utc)}},
            upsert=True,
        )

    # 2. Delete session cookies across both paths and samesite configs
    for path in ("/", "/api/v1"):
        response.delete_cookie(
            "access_token",
            path=path,
            secure=settings.effective_cookie_secure,
            httponly=True,
            samesite=settings.effective_cookie_samesite,
        )
        response.delete_cookie(
            "csrf_token",
            path=path,
            secure=settings.effective_cookie_secure,
            samesite=settings.effective_cookie_samesite,
        )



@router.get("/me", response_model=UserPublic)
@limiter.limit("60/minute")
async def me(request: Request, user: CurrentUser) -> UserPublic:
    return public_user(user)

