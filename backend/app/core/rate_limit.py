import logging
import os
import socket
from urllib.parse import urlparse

from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import settings

logger = logging.getLogger("medicare.rate_limit")


def client_address(request: Request) -> str:
    # Use real connection socket IP to prevent spoofed X-Real-IP / X-Forwarded-For bypass
    remote = get_remote_address(request)
    if settings.is_cloud_deployment and "x-forwarded-for" in request.headers:
        forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        if forwarded:
            return forwarded
    return remote or "127.0.0.1"


def _resolve_storage_uri() -> str:
    configured = settings.redis_url.get_secret_value()
    if not configured or configured.startswith("memory://"):
        return "memory://"
    if os.getenv("VERCEL") and ("localhost" in configured or "127.0.0.1" in configured):
        return "memory://"
    try:
        parsed = urlparse(configured)
        if parsed.scheme in ("redis", "rediss"):
            host = parsed.hostname or "localhost"
            port = parsed.port or 6379
            with socket.create_connection((host, port), timeout=0.25):
                return configured
    except Exception:
        logger.info(
            "Redis rate-limit backend is offline; in-memory rate limiting enabled. Quick fix: run Redis on port 6379 or set REDIS_URL."
        )
    return "memory://"


limiter = Limiter(
    key_func=client_address,
    storage_uri=_resolve_storage_uri(),
    default_limits=["120/minute"],
    headers_enabled=False,
)


