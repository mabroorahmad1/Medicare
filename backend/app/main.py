import asyncio
import logging
import os
import re
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from uuid import uuid4

from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from starlette.middleware.base import RequestResponseEndpoint
from pymongo import AsyncMongoClient
from redis.asyncio import Redis
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.database import ensure_indexes
from typing import Any, Awaitable, cast
from app.core.rate_limit import limiter
from app.workers.outbox_worker import run_outbox_loop

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("medicare")
_request_id_pattern = re.compile(r"^[A-Za-z0-9._-]{1,80}$")

QUICK_FIX_HINTS: dict[int, str] = {
    400: "Check your request parameters and make sure all inputs are valid.",
    401: "Verify your email and password, or create a new account.",
    403: "You do not have administrative access. Sign in with an authorized account.",
    404: "The requested item was not found. Please refresh or verify the ID.",
    409: "A record with these details already exists. Try signing in or choosing another slot.",
    422: "Please review the highlighted fields to ensure they match required formats and length.",
    429: "You are making requests too quickly. Please pause for a few seconds before trying again.",
    500: "A temporary issue occurred. Please check your connection and retry.",
    503: "Service is temporarily unavailable. Please check your connection and retry.",
}


async def init_services(app: FastAPI) -> None:
    try:
        current_loop_id: int | None = id(asyncio.get_running_loop())
    except RuntimeError:
        current_loop_id = None

    existing_db = getattr(app.state, "db", None)
    existing_mongo = getattr(app.state, "mongo", None)
    existing_loop_id = getattr(app.state, "loop_id", None)

    if existing_db is not None:
        if existing_mongo is None:
            return
        if existing_loop_id is not None and existing_loop_id == current_loop_id:
            return

    uri = settings.mongo_uri.get_secret_value()
    if not uri or "<database-user>" in uri or "<username>" in uri:
        raise ValueError("MONGO_URI is not configured")
    client_kwargs: dict[str, Any] = {
        "serverSelectionTimeoutMS": 5000,
        "connectTimeoutMS": 5000,
        "appname": "medicare-api",
    }
    if "mongodb+srv" in uri or "ssl=true" in uri.lower() or "tls=true" in uri.lower():
        try:
            import certifi

            client_kwargs["tlsCAFile"] = certifi.where()
        except ImportError:
            logger.info("certifi not installed; using system CA certificates for MongoDB TLS.")

    mongo = AsyncMongoClient(uri, **client_kwargs)
    db = mongo[settings.mongo_db]

    # Verify MongoDB Atlas connection
    try:
        await mongo.admin.command("ping")
        logger.info("MongoDB Atlas connected successfully. Database: '%s'", settings.mongo_db)
        if not getattr(app.state, "db_initialized", False):
            await ensure_indexes(db)
            app.state.db_initialized = True
    except Exception as exc:
        logger.error(
            "MongoDB Atlas connection failed: %s. Quick fix: Verify MONGO_URI in backend/.env, check DB user credentials, or add 0.0.0.0/0 to MongoDB Atlas Network Access.",
            exc,
        )
        try:
            await mongo.close()
        except Exception:
            pass
        app.state.mongo = None
        app.state.db = None
        app.state.loop_id = None
        raise

    app.state.mongo = mongo
    app.state.db = db
    app.state.loop_id = current_loop_id

    # Verify Redis connection with safe in-memory fallback
    is_serverless = bool(os.getenv("VERCEL") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"))
    redis_uri = settings.redis_url.get_secret_value()
    candidate_redis: Redis | None = None
    redis_online = False
    if not (is_serverless and ("localhost" in redis_uri or "127.0.0.1" in redis_uri)):
        try:
            candidate_redis = Redis.from_url(
                redis_uri,
                decode_responses=True,
                socket_connect_timeout=0.5,
            )
            ping_coro = candidate_redis.ping()
            await asyncio.wait_for(cast(Awaitable[Any], ping_coro), timeout=0.5)
            redis_online = True
            logger.info("Redis connected at %s", redis_uri)
        except Exception:
            if candidate_redis is not None:
                try:
                    await candidate_redis.aclose()
                except Exception:
                    pass
            candidate_redis = None

    app.state.redis = candidate_redis
    app.state.redis_online = redis_online


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    is_serverless = bool(os.getenv("VERCEL") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"))
    outbox_task = None
    if not is_serverless:
        try:
            await init_services(app)
        except Exception as exc:
            logger.error("Initial database connection deferred: %s", exc)
        if getattr(app.state, "db", None) is not None:
            outbox_task = asyncio.create_task(run_outbox_loop(app.state.db))

    try:
        yield
    finally:
        if outbox_task is not None:
            outbox_task.cancel()
            try:
                await outbox_task
            except (asyncio.CancelledError, Exception):
                pass
        candidate_redis = getattr(app.state, "redis", None)
        if candidate_redis is not None:
            try:
                await candidate_redis.aclose()
            except Exception:
                pass
        app.state.redis = None
        app.state.redis_online = False
        mongo = getattr(app.state, "mongo", None)
        if mongo is not None:
            try:
                await mongo.close()
            except Exception:
                pass
            app.state.mongo = None
            app.state.db = None
            app.state.loop_id = None


app = FastAPI(
    title="Medicare API",
    version="1.0.0",
    description="Authenticated Medicare appointment booking API",
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
)
app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts)


@app.middleware("http")
async def security_headers(request: Request, call_next: RequestResponseEndpoint) -> Response:
    incoming = request.headers.get("x-request-id", "")
    request_id = incoming if _request_id_pattern.fullmatch(incoming) else uuid4().hex
    request.state.request_id = request_id
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    if request.url.path.startswith("/api/v1/auth"):
        response.headers["Cache-Control"] = "no-store"
    if settings.is_cloud_deployment:
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-CSRF-Token", "X-Access-Token", "X-Request-ID"],
)


@app.exception_handler(HTTPException)
async def http_error_handler(request: Request, exc: HTTPException) -> JSONResponse:
    request_id = getattr(request.state, "request_id", None)
    reason: str | None = None
    if isinstance(exc.detail, dict):
        message = exc.detail.get("message", "Request could not be completed.")
        quick_fix = exc.detail.get("quick_fix")
        reason = exc.detail.get("reason")
        if not quick_fix and "email or password" not in message.lower():
            quick_fix = QUICK_FIX_HINTS.get(exc.status_code)
    elif isinstance(exc.detail, str):
        message = exc.detail
        lower = message.lower()
        if "email or password" in lower:
            quick_fix = None
        elif "already exists" in lower:
            quick_fix = "Sign in with your existing password, or use a different email address."
        elif "not authenticated" in lower or "missing token" in lower:
            quick_fix = "Sign in to access your clinic appointments."
        else:
            quick_fix = QUICK_FIX_HINTS.get(exc.status_code, "Check your inputs and try again.")
    else:
        message = "Request could not be completed."
        quick_fix = QUICK_FIX_HINTS.get(exc.status_code, "Check your inputs and try again.")

    error_payload: dict[str, Any] = {
        "code": f"HTTP_{exc.status_code}",
        "message": message,
        "quick_fix": quick_fix,
        "request_id": request_id,
    }
    if reason:
        error_payload["reason"] = reason

    return JSONResponse(
        status_code=exc.status_code,
        content={"error": error_payload},
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    details = [
        {"field": ".".join(str(part) for part in error["loc"] if part != "body"), "message": error["msg"]}
        for error in exc.errors()
    ]
    problem_fields = [d["field"] for d in details if d["field"]]
    field_summary = f" in {', '.join(problem_fields)}" if problem_fields else ""
    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": f"Please check the submitted information{field_summary}.",
                "quick_fix": "Ensure all required fields are filled and meet the length requirements (email and minimum 8-character password).",
                "details": details,
                "request_id": getattr(request.state, "request_id", None),
            }
        },
    )


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, _: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={
            "error": {
                "code": "RATE_LIMITED",
                "message": "Too many requests sent in a short time.",
                "quick_fix": "Please pause for a few seconds before trying again.",
                "request_id": getattr(request.state, "request_id", None),
            }
        },
        headers={"Retry-After": "60"},
    )


@app.exception_handler(Exception)
async def unexpected_error_handler(request: Request, exc: Exception) -> JSONResponse:
    request_id = getattr(request.state, "request_id", None)
    logger.error("Unhandled request failure request_id=%s: %s", request_id, exc)
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "A temporary issue occurred while processing your request.",
                "quick_fix": "Please check your connection and retry.",
                "request_id": request_id,
            }
        },
    )


app.include_router(api_router, prefix="/api/v1")
app.include_router(api_router, prefix="/v1", include_in_schema=False)


@app.get("/health", tags=["System Probes"])
async def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "medicare-api"}


@app.get("/ready", tags=["System Probes"])
async def ready_check(request: Request) -> dict[str, Any]:
    mongo = getattr(request.app.state, "mongo", None)
    if mongo is None and getattr(request.app.state, "db", None) is None and settings.is_cloud_deployment:
        try:
            await init_services(request.app)
            mongo = getattr(request.app.state, "mongo", None)
        except Exception as exc:
            logger.error("Ready check lazy init failed: %s", exc)
            mongo_uri_configured = not settings.mongo_uri.get_secret_value().startswith("mongodb://localhost")
            raise HTTPException(
                status_code=503,
                detail={
                    "message": "Service is temporarily unavailable.",
                    "quick_fix": "Verify MONGO_URI in backend environment variables and allow 0.0.0.0/0 in MongoDB Atlas Network Access.",
                    "reason": f"{type(exc).__name__} (mongo_uri_configured={mongo_uri_configured})",
                },
            ) from exc

    if mongo is not None:
        try:
            await mongo.admin.command("ping")
            db_status = "connected"
        except Exception as exc:
            logger.error("Ready check MongoDB ping failed: %s", exc)
            mongo_uri_configured = not settings.mongo_uri.get_secret_value().startswith("mongodb://localhost")
            raise HTTPException(
                status_code=503,
                detail={
                    "message": "Service is temporarily unavailable.",
                    "quick_fix": "Please check your connection and retry.",
                    "reason": f"{type(exc).__name__} (mongo_uri_configured={mongo_uri_configured})",
                },
            ) from exc
    else:
        db_status = "mocked"

    redis_status = "in-memory-fallback"
    redis = getattr(request.app.state, "redis", None)
    if redis is not None:
        try:
            await redis.ping()
            redis_status = "connected"
        except Exception:
            redis_status = "offline-fallback"

    return {
        "status": "ready",
        "database": db_status,
        "redis": redis_status,
    }


@app.get("/api", tags=["Root"])
async def api_root() -> dict[str, str]:
    return {"service": "medicare-api", "status": "ok"}


# Candidate locations where built frontend assets might reside
_static_candidates = [
    Path(__file__).resolve().parent.parent.parent / "frontend" / "dist",
    Path("dist"),
    Path("frontend/dist"),
    Path("../frontend/dist"),
]
_dist_dir = next((p for p in _static_candidates if (p / "index.html").is_file()), None)

if _dist_dir is not None:
    spa_dir: Path = _dist_dir
    _assets_dir = spa_dir / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="static_assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str) -> Response:
        # Don't intercept API endpoints, health checks, or docs
        if full_path.startswith("api/") or full_path in {"health", "ready", "docs", "redoc", "openapi.json"}:
            raise HTTPException(404, detail="Not Found")
        target_file = spa_dir / full_path
        if target_file.is_file():
            return FileResponse(str(target_file))
        return FileResponse(str(spa_dir / "index.html"))
else:
    @app.get("/", tags=["Root"])
    async def root() -> dict[str, str]:
        return {"service": "medicare-api", "status": "ok"}

